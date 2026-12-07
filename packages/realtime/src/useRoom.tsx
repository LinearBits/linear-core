import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { gameServerWsUrl, makePlayerId, normalizeRoomCode } from './server';
import { isPlayerRole, parseServerMessage, type Peer, type Role } from './protocol';
import { createServerClock } from './serverClock';

export type RoomStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error' | 'full';

type RelayHandler = (data: unknown, fromId: string) => void;
type StateHandler = (state: unknown) => void;
type SeatRequest = 'player' | 'spectator';
type ConnectTarget = Readonly<{
  room: string;
  name: string;
  pid: string;
  asSpectator: boolean;
  capacity?: number;
  membersOnly?: boolean;
}>;

export interface RelayOptions {
  /** Deliver to the room's host only. */
  to?: 'host' | undefined;
}

const MAX_PENDING_RELAY = 50;
const MAX_PENDING_RELAY_BYTES = 4 * 1024 * 1024;
const MAX_ROOM_FRAME_BYTES = 1024 * 1024;
const MAX_SOCKET_BUFFER_BYTES = 4 * 1024 * 1024;
const JOIN_TIMEOUT_MS = 20_000;
const textEncoder = new TextEncoder();

function roomFrame(type: 'relay' | 'state', data: unknown, to?: 'host'): string | null {
  let frame: string;
  try {
    frame = JSON.stringify(to ? { t: type, to, d: data } : { t: type, d: data });
  } catch {
    return null;
  }
  if (typeof frame !== 'string' || frame.length > MAX_ROOM_FRAME_BYTES) return null;
  if (
    frame.length * 3 > MAX_ROOM_FRAME_BYTES &&
    textEncoder.encode(frame).byteLength > MAX_ROOM_FRAME_BYTES
  )
    return null;
  return frame;
}

function sendBounded(ws: WebSocket, frame: string): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  const remaining = MAX_SOCKET_BUFFER_BYTES - ws.bufferedAmount;
  if (
    remaining <= 0 ||
    (frame.length * 3 > remaining && textEncoder.encode(frame).byteLength > remaining)
  ) {
    ws.close();
    return false;
  }
  ws.send(frame);
  return true;
}

function detachAndCloseSocket(ws: WebSocket): void {
  ws.onclose = null;
  ws.onmessage = null;
  ws.onopen = null;
  ws.onerror = null;
  ws.close();
}

function enqueueRelay(queue: string[], frame: string): void {
  queue.push(frame);
  if (queue.length > MAX_PENDING_RELAY) {
    queue.splice(0, queue.length - MAX_PENDING_RELAY);
  }
  let retainedBytes = 0;
  for (let i = queue.length - 1; i >= 0; i--) {
    retainedBytes += queue[i]!.length * 2;
    if (retainedBytes > MAX_PENDING_RELAY_BYTES) {
      queue.splice(0, i + 1);
      break;
    }
  }
}

/** How to join a room: watch instead of play, and how large a new room should be. */
export interface ConnectOptions {
  asSpectator?: boolean | undefined;
  capacity?: number | undefined;
  /** A collaboration board, which the server opens to signed-in accounts only. */
  membersOnly?: boolean | undefined;
}

/** What `error` says when the server refuses a members-only room to a joiner without an account. */
export const SIGN_IN_REQUIRED_ERROR = 'Sign in to join this room.';
export const KICKED_ERROR = 'The host removed you from this room.';
export const ROOM_CLOSED_ERROR = 'The owner closed this board.';
export const THROTTLED_ERROR = 'Some changes were sent too fast and did not reach the room.';
/**
 * What `error` says once the automatic reconnects are spent. The room was not
 * left: `room` and the target stay, and `retry` dials it again.
 */
export const CONNECTION_LOST_ERROR = 'Lost connection to the game server.';

export interface GameRoomApi {
  status: RoomStatus;
  room: string | null;
  self: Peer | null;
  /** Everyone holding an active player seat, in seat order (includes you if you play). */
  players: Peer[];
  /** Everyone watching without a seat (includes you if you spectate). */
  spectators: Peer[];
  role: Role | null;
  /** You are watching rather than occupying a player seat. */
  isSpectator: boolean;
  capacity: number;
  playerCount: number;
  spectatorCount: number;
  /** WebSocket is open (joined the room relay). */
  connected: boolean;
  /** Socket open but you are the only player so far. */
  waiting: boolean;
  /** Retrying after a transient drop while we still hold our prior identity — the game view stays up. */
  reconnecting: boolean;
  error: string | null;
  /** Host-authoritative shared state (which game is selected, room mode, etc.). */
  sharedState: unknown;
  /**
   * The room server's clock minus this device's, in ms, from the `now` the
   * server stamps on welcome and state frames; null until one arrives (or
   * from a server that predates it). Add it to `Date.now()` to read the
   * server's time, so an instant one client publishes (a shared timer's end)
   * means the same moment on every device. Stable identity; reads the latest
   * measurement.
   */
  serverClockOffset: () => number | null;

  connect: (room: string, name: string, opts?: ConnectOptions) => void;
  disconnect: () => void;
  /**
   * Send a game move to the room (relayed to every other member). `to: 'host'`
   * delivers it to the host alone (a ballot the room must not see); a server
   * that predates targeted relays ignores it and relays to everyone.
   */
  send: (data: unknown, options?: RelayOptions) => void;
  /**
   * Publish shared room state (survives late joins); updates locally too. Host only server-side.
   * Returns true when the frame was handed to the open socket in this call — a
   * caller about to `disconnect` can rely on it being sent first — and false
   * when it was refused, dropped, or only queued for a reconnect.
   */
  publishState: (state: unknown) => boolean;
  /** Ask to switch between playing and spectating. */
  requestSeat: (want: SeatRequest) => void;
  /** Subscribe to peer relay messages. Returns an unsubscribe fn. */
  subscribe: (fn: RelayHandler) => () => void;
  /** Subscribe to shared-state changes. Returns an unsubscribe fn. */
  subscribeState: (fn: StateHandler) => () => void;
  /** Restart reconnection after the automatic attempts gave up. No-op with no room. */
  retry: () => void;
}

/**
 * Automatic reconnects before the room is declared lost. Five attempts spent the
 * whole budget in ~12s, which a phone changing networks or a relay restart
 * routinely outlasts — and the only recovery left was a full page reload. Only
 * failures seen by a VISIBLE tab spend this budget; a backgrounded tab pauses
 * instead (see retryPausedForHiddenTab), so the ceiling no longer has to also
 * stand in for "stop burning retries nobody is watching".
 */
export const MAX_RECONNECT_ATTEMPTS = 10;

/**
 * How long a welcomed socket must stay up before its reconnect budget resets.
 * Resetting on the welcome itself let two tabs of the same account replace
 * each other forever: each join was counted as a fresh success, so the
 * attempt cap never arrived.
 */
export const RECONNECT_STABLE_MS = 3_000;

export const HIDDEN_RETRY_GRACE_MS = 30_000;

export function retryPausedForHiddenTab(
  hidden: boolean,
  hiddenSince: number | null,
  now = Date.now(),
): boolean {
  return hidden && hiddenSince != null && now - hiddenSince >= HIDDEN_RETRY_GRACE_MS;
}

/** Ceiling on a single wait; past this a slow recovery is indistinguishable from a hang. */
const MAX_RECONNECT_DELAY_MS = 15_000;

/**
 * Exponential backoff with full jitter. Without jitter every peer of a dropped
 * relay retried on the same tick, so the server came back to a stampede that
 * knocked it over again.
 */
export function reconnectDelayMs(attempt: number): number {
  const base = Math.min(500 * 2 ** Math.max(0, attempt - 1), MAX_RECONNECT_DELAY_MS);
  return Math.round(base / 2 + Math.random() * (base / 2));
}

/**
 * One stable pid per room per tab, so a reload of this tab reclaims its seat.
 * Guests are seated by this id. A signed-in account is seated by its profile
 * instead, so two tabs of that account share one seat: the newer connection
 * replaces the older, and the older must not connect again.
 */
const memoryPidCache = new Map<string, string>();

export function clearCachedRoomPids(): void {
  memoryPidCache.clear();
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith('linear-pad:room-pid:')) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // ignore restricted storage
  }
}

function reclaimablePid(room: string): string {
  const key = `linear-pad:room-pid:${room}`;
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) {
      memoryPidCache.set(room, existing);
      return existing;
    }
    const pid = makePlayerId();
    sessionStorage.setItem(key, pid);
    memoryPidCache.set(room, pid);
    return pid;
  } catch {
    const cached = memoryPidCache.get(room);
    if (cached) return cached;
    const pid = makePlayerId();
    memoryPidCache.set(room, pid);
    return pid;
  }
}

const GameRoomContext = createContext<GameRoomApi | null>(null);

/**
 * The list without the peer — the same array when the peer was never in it, so a
 * roster event that leaves a list untouched does not give it a new identity.
 */
function withoutPeer(list: Peer[], id: string): Peer[] {
  return list.some((p) => p.id === id) ? list.filter((p) => p.id !== id) : list;
}

/** Add or replace a peer in the roster, moving it to the list its role implies. */
function bucketPeer(players: Peer[], spectators: Peer[], peer: Peer): [Peer[], Peer[]] {
  if (isPlayerRole(peer.role)) {
    const nextSpectators = withoutPeer(spectators, peer.id);
    if (players.some((p) => p.id === peer.id)) {
      if (peer.role === 'host' && players[0]?.id !== peer.id) {
        return [[peer, ...withoutPeer(players, peer.id)], nextSpectators];
      }
      return [players.map((p) => (p.id === peer.id ? peer : p)), nextSpectators];
    }
    return [peer.role === 'host' ? [peer, ...players] : [...players, peer], nextSpectators];
  }
  const nextPlayers = withoutPeer(players, peer.id);
  if (spectators.some((p) => p.id === peer.id)) {
    return [nextPlayers, spectators.map((p) => (p.id === peer.id ? peer : p))];
  }
  return [nextPlayers, [...spectators, peer]];
}

export function GameRoomProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<RoomStatus>('idle');
  const [room, setRoom] = useState<string | null>(null);
  const [self, setSelf] = useState<Peer | null>(null);
  const [players, setPlayers] = useState<Peer[]>([]);
  const [spectators, setSpectators] = useState<Peer[]>([]);
  const [capacity, setCapacity] = useState<number>(2);
  const [sharedState, setSharedState] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const welcomedSocket = useRef<WebSocket | null>(null);
  const relayListeners = useRef(new Set<RelayHandler>());
  const stateListeners = useRef(new Set<StateHandler>());
  const targetRef = useRef<ConnectTarget | null>(null);
  const shouldReconnect = useRef(false);
  const retriesRef = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stableResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiddenPauseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiddenSince = useRef<number | null>(
    typeof document !== 'undefined' && document.hidden ? Date.now() : null,
  );
  const retriesPausedForVisibility = useRef(false);
  const visibleFailures = useRef(0);
  const pendingRelay = useRef<string[]>([]);
  const pendingState = useRef<{ state: unknown; frame: string } | null>(null);
  const pendingSeat = useRef<SeatRequest | null>(null);
  const selfRef = useRef<Peer | null>(null);
  const [serverClock] = useState(createServerClock);

  const flushOutbound = useCallback((ws: WebSocket) => {
    const queued = pendingRelay.current;
    pendingRelay.current = [];
    for (let index = 0; index < queued.length; index += 1) {
      if (!sendBounded(ws, queued[index]!)) {
        pendingRelay.current = queued.slice(index);
        return;
      }
    }
    // Note: pendingState is NOT flushed here. It must wait for the 'welcome' message
    // to know our role (host vs guest) before publishing, avoiding clobbering.
    if (pendingSeat.current !== null) {
      if (sendBounded(ws, JSON.stringify({ t: 'seat', d: { want: pendingSeat.current } }))) {
        pendingSeat.current = null;
      }
    }
  }, []);

  const clearRoster = useCallback(() => {
    selfRef.current = null;
    setSelf(null);
    setPlayers([]);
    setSpectators([]);
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (!retryTimer.current) return;
    clearTimeout(retryTimer.current);
    retryTimer.current = null;
  }, []);

  const clearJoinTimer = useCallback(() => {
    if (joinTimer.current === null) return;
    clearTimeout(joinTimer.current);
    joinTimer.current = null;
  }, []);

  const clearStableReset = useCallback(() => {
    if (!stableResetTimer.current) return;
    clearTimeout(stableResetTimer.current);
    stableResetTimer.current = null;
  }, []);

  /** Forgive earlier drops only after the welcome has actually held. */
  const armReconnectBudgetReset = useCallback(() => {
    clearStableReset();
    stableResetTimer.current = setTimeout(() => {
      stableResetTimer.current = null;
      retriesRef.current = 0;
      visibleFailures.current = 0;
    }, RECONNECT_STABLE_MS);
  }, [clearStableReset]);

  // Refs mirror the roster so the socket's message handler can re-bucket peers
  // without re-subscribing every render.
  const playersRef = useRef<Peer[]>([]);
  const spectatorsRef = useRef<Peer[]>([]);
  playersRef.current = players;
  spectatorsRef.current = spectators;

  const handleServerError = useCallback((reason: string) => {
    switch (reason) {
      case 'room-full':
        shouldReconnect.current = false;
        setStatus('full');
        setError('That room is full — even the spectator seats are taken.');
        break;
      case 'server-full':
        shouldReconnect.current = false;
        setStatus('error');
        setError('The game server is at capacity. Try again in a moment.');
        break;
      case 'replaced-by-reconnect':
        shouldReconnect.current = false;
        setStatus('closed');
        setError('You joined this room from another device or tab.');
        break;
      case 'kicked':
        // The hub sends this as it closes a seat the host removed (or an
        // interview admission that was revoked). Reconnecting only met the
        // admission check's "sign in" refusal, which told a signed-in guest
        // the wrong thing, and the raw reason showed in the meantime.
        shouldReconnect.current = false;
        setStatus('closed');
        setError(KICKED_ERROR);
        break;
      case 'sign-in-required':
        // Retrying cannot help until the person signs in.
        shouldReconnect.current = false;
        setStatus('error');
        setError(SIGN_IN_REQUIRED_ERROR);
        break;
      case 'seats-full':
        // A soft failure (a seat claim was rejected) — keep the session alive.
        setError('All player seats are taken right now.');
        break;
      case 'room-closed':
        // The board's owner closed it to everyone else; only they reopen it.
        shouldReconnect.current = false;
        setStatus('closed');
        setError(ROOM_CLOSED_ERROR);
        break;
      case 'too-many-rooms':
        shouldReconnect.current = false;
        setStatus('error');
        setError('Too many rooms are open from here. Close one and try again.');
        break;
      // Soft: the server dropped one of this tab's frames and said so.
      case 'throttled':
      case 'frame-too-large':
        setError(THROTTLED_ERROR);
        break;
      case 'state-too-large':
      case 'server-busy':
        setError('The room could not keep its latest state. Try again in a moment.');
        break;
      default:
        setError(reason);
    }
  }, []);

  const openSocket = useCallback(
    (target: {
      room: string;
      name: string;
      pid: string;
      asSpectator: boolean;
      capacity?: number;
      membersOnly?: boolean;
    }) => {
      // Tear down any previous socket without triggering its reconnect path.
      // Every handler is detached, not just `onclose`: `close()` is asynchronous,
      // so frames already in the receive queue would otherwise still run
      // `onmessage` and rewrite the roster of the socket replacing it.
      const previous = wsRef.current;
      clearJoinTimer();
      welcomedSocket.current = null;
      if (previous) {
        wsRef.current = null;
        detachAndCloseSocket(previous);
      }
      setStatus('connecting');
      setError(null);

      let ws: WebSocket;
      try {
        ws = new WebSocket(
          gameServerWsUrl(target.room, target.name, {
            pid: target.pid,
            asSpectator: target.asSpectator,
            capacity: target.capacity,
            membersOnly: target.membersOnly,
          }),
        );
      } catch {
        setStatus('error');
        setError('Could not reach the game server.');
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        retriesPausedForVisibility.current = false;
        setStatus('open');
        flushOutbound(ws);
      };

      ws.onmessage = (event) => {
        const msg = parseServerMessage(typeof event.data === 'string' ? event.data : '');
        if (!msg) return;
        switch (msg.t) {
          case 'welcome': {
            clearJoinTimer();
            // A bare open does not count: a relay that accepts and then drops
            // the socket before welcome would be redialled every half-second.
            // The welcome itself does not count either — two tabs replacing
            // each other are welcomed on every swap, and resetting there made
            // the attempt cap unreachable.
            armReconnectBudgetReset();
            // A new connection measures the clock afresh, before any state
            // listener below reads it.
            serverClock.reset();
            serverClock.sample(msg.now);
            // Mirror the role synchronously: a host publishing between this frame
            // and the next render otherwise still saw `selfRef === null`, parked
            // its state in pendingState after the welcome had already drained it,
            // and the opening state never reached the room.
            selfRef.current = msg.self;
            welcomedSocket.current = ws;
            setSelf(msg.self);
            const nextPlayers = msg.players ?? [];
            const nextSpectators = msg.spectators ?? [];
            playersRef.current = nextPlayers;
            spectatorsRef.current = nextSpectators;
            setPlayers(nextPlayers);
            setSpectators(nextSpectators);
            setCapacity(msg.capacity ?? 2);
            // A socket accepting a frame does not mean the room has it. Keep the
            // host's unconfirmed state across a reconnect and replay it if needed.
            const parked = pendingState.current;
            const publishParked = parked !== null && msg.self.role === 'host';
            const serverState = msg.state ?? null;
            if (publishParked && (serverState === null || roomFrame('state', serverState) !== parked.frame)) {
              sendBounded(ws, parked.frame);
            } else {
              pendingState.current = null;
            }
            const nextState = publishParked ? parked.state : serverState;
            setSharedState(nextState);
            stateListeners.current.forEach((fn) => fn(nextState));
            break;
          }
          case 'peer-join': {
            const [nextPlayers, nextSpectators] = bucketPeer(
              playersRef.current,
              spectatorsRef.current,
              msg.peer,
            );
            playersRef.current = nextPlayers;
            spectatorsRef.current = nextSpectators;
            setPlayers(nextPlayers);
            setSpectators(nextSpectators);
            break;
          }
          case 'peer-leave': {
            const nextPlayers = withoutPeer(playersRef.current, msg.peer.id);
            const nextSpectators = withoutPeer(spectatorsRef.current, msg.peer.id);
            playersRef.current = nextPlayers;
            spectatorsRef.current = nextSpectators;
            setPlayers(nextPlayers);
            setSpectators(nextSpectators);
            break;
          }
          case 'role-change': {
            const [nextPlayers, nextSpectators] = bucketPeer(
              playersRef.current,
              spectatorsRef.current,
              msg.peer,
            );
            playersRef.current = nextPlayers;
            spectatorsRef.current = nextSpectators;
            setPlayers(nextPlayers);
            setSpectators(nextSpectators);
            if (selfRef.current?.id === msg.peer.id) {
              selfRef.current = { ...selfRef.current, role: msg.peer.role };
              if (msg.peer.role !== 'host') pendingState.current = null;
            }
            setSelf((cur) =>
              cur && cur.id === msg.peer.id ? { ...cur, role: msg.peer.role } : cur,
            );
            break;
          }
          case 'relay':
            relayListeners.current.forEach((fn) => fn(msg.d, msg.from));
            break;
          case 'state': {
            serverClock.sample(msg.now);
            const state = msg.d ?? null;
            const pending = pendingState.current;
            if (pending && selfRef.current?.role === 'host') {
              if (roomFrame('state', state) !== pending.frame) break;
              pendingState.current = null;
            }
            setSharedState(state);
            stateListeners.current.forEach((fn) => fn(state));
            break;
          }
          case 'error':
            handleServerError(msg.msg);
            break;
        }
      };

      const onClosed = () => {
        if (wsRef.current !== ws) return; // superseded by a newer socket
        wsRef.current = null;
        welcomedSocket.current = null;
        clearJoinTimer();
        // A welcome that did not stick must not forgive the failures that led
        // here. The reset timer only counts a connection that stays up.
        clearStableReset();
        const hidden = typeof document !== 'undefined' && document.hidden;
        const hiddenLongEnough = retryPausedForHiddenTab(hidden, hiddenSince.current);
        if (shouldReconnect.current && hiddenLongEnough) {
          retriesPausedForVisibility.current = true;
          setStatus('connecting');
          return;
        }
        if (shouldReconnect.current && !hidden) {
          visibleFailures.current += 1;
        }
        if (shouldReconnect.current && visibleFailures.current < MAX_RECONNECT_ATTEMPTS) {
          // Keep self/roster so the in-progress game stays mounted across a
          // transient blip; a fresh 'welcome' refreshes them on reconnect.
          retriesRef.current += 1;
          setStatus('connecting');
          const delay = reconnectDelayMs(retriesRef.current);
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            const t = targetRef.current;
            const pauseForHidden = retryPausedForHiddenTab(
              typeof document !== 'undefined' && document.hidden,
              hiddenSince.current,
            );
            if (pauseForHidden) {
              retriesPausedForVisibility.current = true;
              return;
            }
            if (t && shouldReconnect.current) openSocket(t);
          }, delay);
        } else if (shouldReconnect.current) {
          clearRoster();
          setStatus('error');
          setError(CONNECTION_LOST_ERROR);
        } else {
          clearRoster();
          // The server closes the socket right after refusing a join. Keep the
          // refusal on screen instead of replacing it with a plain "closed".
          setStatus((current) => (current === 'full' || current === 'error' ? current : 'closed'));
        }
      };
      ws.onclose = onClosed;

      ws.onerror = () => {
        // onclose runs right after and drives status; just surface a hint.
        setError((e) => e ?? 'Game server connection problem.');
      };
      joinTimer.current = setTimeout(() => {
        if (wsRef.current !== ws || welcomedSocket.current === ws) return;
        setError((current) => current ?? 'The room did not answer in time.');
        detachAndCloseSocket(ws);
        onClosed();
      }, JOIN_TIMEOUT_MS);
    },
    [
      flushOutbound,
      clearRoster,
      handleServerError,
      clearJoinTimer,
      clearStableReset,
      armReconnectBudgetReset,
      serverClock,
    ],
  );

  const connect = useCallback(
    (roomCode: string, name: string, opts: ConnectOptions = {}) => {
      clearRetryTimer();
      clearStableReset();
      // Same normalization as gameServerWsUrl so UI room and WS ?room= match.
      const code = normalizeRoomCode(roomCode);
      if (!code) {
        setStatus('error');
        setError('Enter a room code to join.');
        return;
      }
      // Stable per-room pid (see reclaimablePid): reconnects AND reloads
      // reclaim the same seat/role from the server.
      const pid = reclaimablePid(code);
      // Switching rooms must not carry the old room's roster, role or shared
      // state into the new one: until its `welcome` lands, publishState would
      // treat us as the previous room's host and paint its board locally.
      if (targetRef.current?.room !== code) {
        clearRoster();
        setCapacity(2);
        setSharedState(null);
      }
      const target = {
        room: code,
        name: name.trim() || 'Player',
        pid,
        asSpectator: opts.asSpectator ?? false,
        ...(opts.capacity ? { capacity: opts.capacity } : {}),
        ...(opts.membersOnly ? { membersOnly: true } : {}),
      } satisfies ConnectTarget;
      targetRef.current = target;
      shouldReconnect.current = true;
      retriesRef.current = 0;
      visibleFailures.current = 0;
      retriesPausedForVisibility.current = false;
      pendingRelay.current = [];
      pendingState.current = null;
      pendingSeat.current = null;
      setRoom(code);
      openSocket(target);
    },
    [clearRetryTimer, clearStableReset, clearRoster, openSocket],
  );

  /**
   * Manual escape hatch once the automatic attempts are spent. Without it the
   * only way back into a room whose relay outlasted the backoff budget was a
   * full page reload, which also throws away the local board.
   */
  const retry = useCallback(() => {
    const target = targetRef.current;
    if (!target) return;
    clearRetryTimer();
    clearStableReset();
    shouldReconnect.current = true;
    retriesRef.current = 0;
    visibleFailures.current = 0;
    retriesPausedForVisibility.current = false;
    openSocket(target);
  }, [clearRetryTimer, clearStableReset, openSocket]);

  const disconnect = useCallback(() => {
    shouldReconnect.current = false;
    targetRef.current = null;
    pendingRelay.current = [];
    pendingState.current = null;
    pendingSeat.current = null;
    clearRetryTimer();
    clearJoinTimer();
    clearStableReset();
    if (hiddenPauseTimer.current) clearTimeout(hiddenPauseTimer.current);
    hiddenPauseTimer.current = null;
    retriesPausedForVisibility.current = false;
    const socket = wsRef.current;
    wsRef.current = null;
    welcomedSocket.current = null;
    if (socket) detachAndCloseSocket(socket);
    setStatus('idle');
    setRoom(null);
    clearRoster();
    setCapacity(2);
    setSharedState(null);
    setError(null);
  }, [clearRetryTimer, clearJoinTimer, clearStableReset, clearRoster]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenSince.current = Date.now();
        if (hiddenPauseTimer.current) clearTimeout(hiddenPauseTimer.current);
        hiddenPauseTimer.current = setTimeout(() => {
          hiddenPauseTimer.current = null;
          if (!document.hidden || !shouldReconnect.current) return;
          clearRetryTimer();
          const socket = wsRef.current;
          if (socket && socket.readyState !== WebSocket.OPEN) {
            retriesPausedForVisibility.current = true;
            socket.close();
          } else if (!socket) {
            retriesPausedForVisibility.current = true;
          }
        }, HIDDEN_RETRY_GRACE_MS);
        return;
      }

      hiddenSince.current = null;
      if (hiddenPauseTimer.current) clearTimeout(hiddenPauseTimer.current);
      hiddenPauseTimer.current = null;
      if (!retriesPausedForVisibility.current) return;
      retriesPausedForVisibility.current = false;
      const target = targetRef.current;
      if (target && shouldReconnect.current) openSocket(target);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (hiddenPauseTimer.current) clearTimeout(hiddenPauseTimer.current);
      hiddenPauseTimer.current = null;
    };
  }, [clearRetryTimer, openSocket]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      if (!shouldReconnect.current) return;
      const target = targetRef.current;
      if (!target) return;
      const socket = wsRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        if (
          retryPausedForHiddenTab(
            typeof document !== 'undefined' && document.hidden,
            hiddenSince.current,
          )
        ) {
          clearRetryTimer();
          retriesPausedForVisibility.current = true;
          return;
        }
        clearRetryTimer();
        retriesRef.current = 0;
        visibleFailures.current = 0;
        retriesPausedForVisibility.current = false;
        openSocket(target);
      }
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
    };
  }, [clearRetryTimer, openSocket]);

  const send = useCallback((data: unknown, options?: RelayOptions) => {
    const ws = wsRef.current;
    const open = ws?.readyState === WebSocket.OPEN;
    if (!open && !(shouldReconnect.current && targetRef.current)) return;
    const frame = roomFrame('relay', data, options?.to);
    if (frame === null) return;
    if (open) {
      if (!sendBounded(ws, frame)) enqueueRelay(pendingRelay.current, frame);
      return;
    }
    enqueueRelay(pendingRelay.current, frame);
  }, []);

  const publishState = useCallback((state: unknown): boolean => {
    const ws = wsRef.current;
    const roleKnown = selfRef.current !== null;
    const isHost = selfRef.current?.role === 'host';
    if (roleKnown && !isHost) return false;
    if (!isHost && (!shouldReconnect.current || !targetRef.current)) return false;
    const frame = roomFrame('state', state);
    if (frame === null) {
      setError('Room state is too large to send.');
      return false;
    }
    // Reconnect retains the old roster for display. Only this socket's welcome
    // can confirm whether the caller may send a state on the new connection.
    const pending = { state, frame };
    pendingState.current = pending;
    const delivered = Boolean(
      ws && welcomedSocket.current === ws && isHost && sendBounded(ws, frame),
    );
    if (isHost) {
      setSharedState(state);
      stateListeners.current.forEach((fn) => fn(state));
    }
    return delivered;
  }, []);

  const requestSeat = useCallback((want: SeatRequest) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (!sendBounded(ws, JSON.stringify({ t: 'seat', d: { want } }))) {
        pendingSeat.current = want;
      }
    } else if (shouldReconnect.current && targetRef.current) {
      pendingSeat.current = want;
    }
  }, []);

  const subscribe = useCallback((fn: RelayHandler) => {
    relayListeners.current.add(fn);
    return () => {
      relayListeners.current.delete(fn);
    };
  }, []);

  const serverClockOffset = useCallback(() => serverClock.offset(), [serverClock]);

  const subscribeState = useCallback((fn: StateHandler) => {
    stateListeners.current.add(fn);
    return () => {
      stateListeners.current.delete(fn);
    };
  }, []);

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      shouldReconnect.current = false;
      clearRetryTimer();
      clearJoinTimer();
      clearStableReset();
      if (hiddenPauseTimer.current) clearTimeout(hiddenPauseTimer.current);
      hiddenPauseTimer.current = null;
      const socket = wsRef.current;
      wsRef.current = null;
      welcomedSocket.current = null;
      if (socket) detachAndCloseSocket(socket);
    };
  }, [clearRetryTimer, clearJoinTimer, clearStableReset]);

  const role = self?.role ?? null;
  const otherPlayers = useMemo(() => players.filter((p) => p.id !== self?.id), [players, self?.id]);

  const value = useMemo<GameRoomApi>(
    () => ({
      status,
      room,
      self,
      players,
      spectators,
      role,
      isSpectator: role === 'spectator',
      capacity,
      playerCount: players.length,
      spectatorCount: spectators.length,
      connected: status === 'open',
      waiting: status === 'open' && otherPlayers.length === 0,
      reconnecting: status === 'connecting' && self !== null,
      error,
      sharedState,
      connect,
      disconnect,
      retry,
      send,
      publishState,
      requestSeat,
      subscribe,
      subscribeState,
      serverClockOffset,
    }),
    [
      status,
      room,
      self,
      players,
      spectators,
      role,
      otherPlayers.length,
      capacity,
      error,
      sharedState,
      connect,
      disconnect,
      retry,
      send,
      publishState,
      requestSeat,
      subscribe,
      subscribeState,
      serverClockOffset,
    ],
  );

  return <GameRoomContext.Provider value={value}>{children}</GameRoomContext.Provider>;
}

export function useGameRoomOptional(): GameRoomApi | null {
  return useContext(GameRoomContext);
}

export function useGameRoom(): GameRoomApi {
  const ctx = useContext(GameRoomContext);
  if (!ctx) throw new Error('useGameRoom must be used within a GameRoomProvider');
  return ctx;
}

/** Alias for {@link useGameRoom} — preferred in new canvas/collab code. */
export const useRoom = useGameRoom;

export type RoomApi = GameRoomApi;
