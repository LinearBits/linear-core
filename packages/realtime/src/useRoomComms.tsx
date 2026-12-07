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
import { useGameRoom } from './useRoom';
import type { Peer } from './protocol';

export interface ChatMessage {
  id: string;
  /** The sender's connection id when it was sent. */
  fromId: string;
  /**
   * Who sent it across reconnects: the sender's stable id (`Peer.pid`) when the
   * room knows one, else its connection id. A connection id is new on every
   * reconnect and restarts at c1 with the relay, so a log compared on it showed
   * your own earlier messages as someone else's after a blip — and could show
   * a stranger's as yours. Compare it with {@link chatAuthorKey} of `self`.
   */
  authorKey: string;
  name: string;
  text: string;
  at: number;
}

/** The stable identity a chat message is stamped with (see ChatMessage.authorKey). */
export function chatAuthorKey(peer: Pick<Peer, 'id' | 'pid'>): string {
  return peer.pid || peer.id;
}

export interface Reaction {
  id: string;
  fromId: string;
  emoji: string;
  at: number;
}

export interface Identity {
  profileId: string | null;
  name: string;
}

type PresenceMsg = Readonly<{ __arcade: 'presence'; ready: boolean; profileId: string | null }>;
type ArcadeMsg =
  | Readonly<{ __arcade: 'chat'; text: string; name: string }>
  | Readonly<{ __arcade: 'reaction'; emoji: string }>
  | PresenceMsg
  | Readonly<{ __arcade: 'presence-request' }>
  | Readonly<{ __arcade: 'result'; winners: string[] }>;

const MAX_MESSAGES = 60;
const MAX_REACTIONS = 64;
const REACTION_TTL = 2600;
const MASKED = /\b(fuck|shit|bitch|asshole|cunt)\b/gi;
const CONTROL_CHARS = /[\x00-\x1F\x7F]/g;

function cleanChat(raw: string): string {
  const trimmed = raw.replace(CONTROL_CHARS, '').trim().slice(0, 240);
  return trimmed.replace(MASKED, (m) => m[0] + '*'.repeat(Math.max(1, m.length - 1)));
}

function cleanReaction(raw: string): string {
  return raw.replace(CONTROL_CHARS, '').trim().slice(0, 16);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

function isPresenceMsg(value: Record<string, unknown>): value is PresenceMsg {
  return (
    value.__arcade === 'presence' &&
    typeof value.ready === 'boolean' &&
    (value.profileId === null || typeof value.profileId === 'string')
  );
}

function isResultMsg(
  value: Record<string, unknown>,
): value is Extract<ArcadeMsg, { __arcade: 'result' }> {
  return value.__arcade === 'result' && Array.isArray(value.winners);
}

export function acceptedResultWinners(
  fromId: string,
  winners: readonly string[],
  players: readonly { id: string; role: string }[],
): string[] | null {
  if (!players.some((player) => player.id === fromId && player.role === 'host')) return null;
  const playerIds = new Set(players.map((player) => player.id));
  return [...new Set(winners.filter((id) => playerIds.has(id)))];
}

let seq = 0;
const uid = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface RoomComms {
  messages: ChatMessage[];
  reactions: Reaction[];
  readyIds: Set<string>;
  ready: boolean;
  identities: Record<string, Identity>;
  standings: Record<string, number>;
  sendChat: (text: string) => void;
  sendReaction: (emoji: string) => void;
  setReady: (ready: boolean) => void;
  reportResult: (winnerPeerIds: string[]) => void;
}

export interface RealtimeProfile {
  userId: string | null;
}

export const RealtimeProfileContext = createContext<RealtimeProfile>({ userId: null });

export function useRealtimeProfile(): RealtimeProfile {
  return useContext(RealtimeProfileContext);
}

function useRoomCommsState(): RoomComms {
  const { self, players, spectators, send, subscribe, role, room } = useGameRoom();
  const { userId } = useRealtimeProfile();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [readyMap, setReadyMap] = useState<Record<string, boolean>>({});
  const [identities, setIdentities] = useState<Record<string, Identity>>({});
  const [standingsByParticipant, setStandings] = useState<
    Record<string, { lastId: string; wins: number }>
  >({});

  const selfReady = useRef(false);
  const selfProfile = useRef<string | null>(userId);
  selfProfile.current = userId;

  const reactionTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // The provider outlives a single room, so without this the next room opened
  // (or a disconnect) inherited the previous room's transcript, ready flags and
  // standings — including chat from people who were never in it.
  useEffect(() => {
    reactionTimers.current.forEach(clearTimeout);
    reactionTimers.current.clear();
    setMessages([]);
    setReactions([]);
    setReadyMap({});
    setIdentities({});
    setStandings({});
    selfReady.current = false;
  }, [room]);

  useEffect(() => {
    const timers = reactionTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  const playersRef = useRef(players);
  playersRef.current = players;
  const spectatorsRef = useRef(spectators);
  spectatorsRef.current = spectators;
  const selfRef = useRef(self);
  selfRef.current = self;

  const expireReaction = useCallback((id: string) => {
    const timers = reactionTimers.current;
    const existing = timers.get(id);
    if (existing) clearTimeout(existing);

    if (timers.size >= MAX_REACTIONS) {
      const oldest = timers.entries().next().value;
      if (oldest) {
        clearTimeout(oldest[1]);
        timers.delete(oldest[0]);
        setReactions((cur) => cur.filter((r) => r.id !== oldest[0]));
      }
    }
    const t = setTimeout(() => {
      setReactions((cur) => cur.filter((r) => r.id !== id));
      reactionTimers.current.delete(id);
    }, REACTION_TTL);
    timers.set(id, t);
  }, []);

  const applyWinners = useCallback((winners: string[]) => {
    const participants = winners.map((id) => ({
      id,
      participant: playersRef.current.find((player) => player.id === id)?.pid || id,
    }));
    setStandings((cur) => {
      const next = { ...cur };
      for (const { id, participant } of participants) {
        next[participant] = { lastId: id, wins: (next[participant]?.wins ?? 0) + 1 };
      }
      return next;
    });
  }, []);

  // Spectators chat and announce presence too; resolving names from `players`
  // alone labelled every watcher "Player".
  const nameFor = useCallback(
    (id: string) =>
      playersRef.current.find((p) => p.id === id)?.name ??
      spectatorsRef.current.find((p) => p.id === id)?.name ??
      (selfRef.current?.id === id ? selfRef.current.name : 'Player'),
    [],
  );

  useEffect(() => {
    return subscribe((data, fromId) => {
      if (!isObject(data) || !('__arcade' in data)) return;
      const msg = data;
      switch (msg.__arcade) {
        case 'chat': {
          if (typeof msg.text !== 'string' || typeof msg.name !== 'string') return;
          const text = cleanChat(msg.text);
          if (!text) return;
          const sender =
            playersRef.current.find((p) => p.id === fromId) ??
            spectatorsRef.current.find((p) => p.id === fromId) ??
            (selfRef.current?.id === fromId ? selfRef.current : undefined);
          const name = cleanChat(sender?.name || msg.name).slice(0, 32) || 'Player';
          setMessages((cur) =>
            [
              ...cur,
              {
                id: uid(),
                fromId,
                authorKey: sender ? chatAuthorKey(sender) : fromId,
                name,
                text,
                at: Date.now(),
              },
            ].slice(-MAX_MESSAGES),
          );
          break;
        }
        case 'reaction': {
          if (typeof msg.emoji !== 'string') return;
          const emoji = cleanReaction(msg.emoji);
          if (!emoji) return;
          const id = uid();
          setReactions((cur) =>
            [...cur, { id, fromId, emoji, at: Date.now() }].slice(-MAX_REACTIONS),
          );
          expireReaction(id);
          break;
        }
        case 'result':
          if (!isResultMsg(msg)) return;
          {
            const winners = acceptedResultWinners(
              fromId,
              msg.winners.filter((id): id is string => typeof id === 'string'),
              playersRef.current,
            );
            if (winners?.length) applyWinners(winners);
          }
          break;
        case 'presence':
          if (!isPresenceMsg(msg)) return;
          setReadyMap((cur) => ({ ...cur, [fromId]: msg.ready }));
          setIdentities((cur) => ({
            ...cur,
            [fromId]: { profileId: msg.profileId, name: nameFor(fromId) },
          }));
          break;
        case 'presence-request':
          send({
            __arcade: 'presence',
            ready: selfReady.current,
            profileId: selfProfile.current,
          } satisfies ArcadeMsg);
          break;
      }
    });
  }, [subscribe, send, nameFor, expireReaction, applyWinners]);

  const lastPresenceReqIdRef = useRef<string | null>(null);
  const selfId = self?.id;
  const selfName = self?.name ?? null;
  useEffect(() => {
    if (!selfId || selfName === null) {
      lastPresenceReqIdRef.current = null;
      return;
    }
    setIdentities((cur) => ({ ...cur, [selfId]: { profileId: userId, name: selfName } }));
    setReadyMap((cur) => cur[selfId] === selfReady.current
      ? cur
      : { ...cur, [selfId]: selfReady.current },
    );
    if (lastPresenceReqIdRef.current !== selfId) {
      lastPresenceReqIdRef.current = selfId;
      send({ __arcade: 'presence-request' } satisfies ArcadeMsg);
    }
    send({ __arcade: 'presence', ready: selfReady.current, profileId: userId } satisfies ArcadeMsg);
    // Keyed on `selfId` and `selfName` so seat/role updates on `self` do not
    // re-broadcast presence-request or trigger an O(N^2) presence storm.
  }, [selfId, selfName, userId, send]);

  // Drop ready/identity entries for peers who left the roster.
  useEffect(() => {
    const alive = new Set(players.map((p) => p.id));
    // Watchers publish presence too; pruning them dropped their identity on
    // every join or leave.
    for (const spectator of spectators) alive.add(spectator.id);
    if (self) alive.add(self.id);
    setReadyMap((cur) => {
      let changed = false;
      const next: Record<string, boolean> = {};
      for (const [id, ready] of Object.entries(cur)) {
        if (alive.has(id)) next[id] = ready;
        else changed = true;
      }
      return changed ? next : cur;
    });
    const rosterNames = new Map<string, string>();
    for (const peer of [...players, ...spectators]) rosterNames.set(peer.id, peer.name);
    if (self) rosterNames.set(self.id, self.name);
    setIdentities((cur) => {
      let changed = false;
      const next: Record<string, Identity> = {};
      for (const [id, ident] of Object.entries(cur)) {
        if (!alive.has(id)) {
          changed = true;
          continue;
        }
        // A presence frame can beat the peer-join that names its sender, which
        // pinned the identity to the "Player" fallback until the next presence.
        const name = rosterNames.get(id);
        if (name !== undefined && name !== ident.name) {
          next[id] = { ...ident, name };
          changed = true;
        } else {
          next[id] = ident;
        }
      }
      return changed ? next : cur;
    });
    // Depends on the roster itself rather than a joined-id string: the string
    // hid `players` and `self` from the dependency check, and both are read
    // here. Both are room state, so this runs on a real roster change; when
    // nothing is dropped each updater returns `cur` and React bails out.
    // `spectators` is a trigger only: a watcher's presence lands in these maps
    // too, and its leaving does not give `players` a new identity.
  }, [players, spectators, self]);

  const sendChat = useCallback(
    (raw: string) => {
      const selfUser = selfRef.current;
      if (!selfUser) return;
      const text = cleanChat(raw);
      if (!text) return;
      setMessages((cur) =>
        [
          ...cur,
          {
            id: uid(),
            fromId: selfUser.id,
            authorKey: chatAuthorKey(selfUser),
            name: selfUser.name,
            text,
            at: Date.now(),
          },
        ].slice(-MAX_MESSAGES),
      );
      send({ __arcade: 'chat', text, name: selfUser.name } satisfies ArcadeMsg);
    },
    [send],
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      const selfUser = selfRef.current;
      if (!selfUser) return;
      const cleaned = cleanReaction(emoji);
      if (!cleaned) return;
      const id = uid();
      setReactions((cur) =>
        [...cur, { id, fromId: selfUser.id, emoji: cleaned, at: Date.now() }].slice(-MAX_REACTIONS),
      );
      expireReaction(id);
      send({ __arcade: 'reaction', emoji: cleaned } satisfies ArcadeMsg);
    },
    [send, expireReaction],
  );

  /** Host-only: records session standings. Non-hosts are ignored to avoid double-counting. */
  const reportResult = useCallback(
    (winnerPeerIds: string[]) => {
      if (role !== 'host' || !self || !winnerPeerIds.length) return;
      const winners = acceptedResultWinners(self.id, winnerPeerIds, players);
      if (!winners?.length) return;
      applyWinners(winners);
      send({ __arcade: 'result', winners } satisfies ArcadeMsg);
    },
    [role, self, players, send, applyWinners],
  );

  const setReady = useCallback(
    (ready: boolean) => {
      if (!self) return;
      selfReady.current = ready;
      setReadyMap((cur) => ({ ...cur, [self.id]: ready }));
      send({ __arcade: 'presence', ready, profileId: selfProfile.current } satisfies ArcadeMsg);
    },
    [self, send],
  );

  const readyIds = useMemo(
    () =>
      new Set(
        Object.entries(readyMap)
          .filter(([, v]) => v)
          .map(([k]) => k),
      ),
    [readyMap],
  );
  const standings = useMemo(() => {
    const currentIds = new Map(players.map((peer) => [peer.pid || peer.id, peer.id]));
    const activeConnections = new Set(currentIds.values());
    const scores: Record<string, number> = {};
    for (const [participant, { lastId, wins }] of Object.entries(standingsByParticipant)) {
      const currentId = currentIds.get(participant);
      if (currentId) scores[currentId] = wins;
      else if (!activeConnections.has(lastId)) scores[lastId] = wins;
    }
    return scores;
  }, [players, standingsByParticipant]);

  // Memoized like GameRoomProvider's value: a fresh object here re-rendered every
  // useRoomComms() consumer on each chat message, reaction, presence frame and
  // reaction-expiry timer, including consumers that read only `standings`.
  return useMemo(
    () => ({
      messages,
      reactions,
      readyIds,
      ready: selfId ? readyIds.has(selfId) : false,
      identities,
      standings,
      sendChat,
      sendReaction,
      setReady,
      reportResult,
    }),
    [
      messages,
      reactions,
      readyIds,
      selfId,
      identities,
      standings,
      sendChat,
      sendReaction,
      setReady,
      reportResult,
    ],
  );
}

const RoomCommsContext = createContext<RoomComms | null>(null);

export function RoomCommsProvider({ children }: { children: ReactNode }) {
  const value = useRoomCommsState();
  return <RoomCommsContext.Provider value={value}>{children}</RoomCommsContext.Provider>;
}

export function useRoomCommsOptional(): RoomComms | null {
  return useContext(RoomCommsContext);
}

export function useRoomComms(): RoomComms {
  const ctx = useContext(RoomCommsContext);
  if (!ctx) throw new Error('useRoomComms must be used within a RoomCommsProvider');
  return ctx;
}
