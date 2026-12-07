export interface RealtimeServerConfig {
  httpBase?: () => string;
  hasConfiguredServer?: () => boolean;
  timeoutSignal?: (timeoutMs: number) => AbortSignal;
}

let customConfig: RealtimeServerConfig = {};

/**
 * Inject host-specific API origin resolution and abort timeout behavior so the
 * realtime transport stays decoupled from any specific deployment topology.
 */
export function configureRealtimeServer(config: RealtimeServerConfig): void {
  customConfig = { ...config };
}

/** Reset any injected server resolvers back to the built-in defaults (tests). */
export function resetRealtimeServerConfig(): void {
  customConfig = {};
}

function defaultTimeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Signal timed out')), timeoutMs);
  (timer as unknown as { unref?: () => void }).unref?.();
  return controller.signal;
}

function defaultConfiguredBase(): string | null {
  const raw = (import.meta.env?.VITE_API_SERVER_URL ?? '').trim();
  return raw ? raw.replace(/\/+$/, '') : null;
}

export function hasConfiguredApiServer(): boolean {
  if (customConfig.hasConfiguredServer) return customConfig.hasConfiguredServer();
  return defaultConfiguredBase() !== null;
}

export function apiServerHttpBase(): string {
  if (customConfig.httpBase) return customConfig.httpBase();
  const configured = defaultConfiguredBase();
  if (configured) return configured;
  if (typeof location !== 'undefined') {
    const prod: unknown = import.meta.env?.PROD;
    const isProd = prod === true || prod === 'true';
    const proto = location.protocol === 'https:' ? 'https:' : 'http:';
    if (!isProd && location.hostname) {
      return `${proto}//${location.hostname}:8070`;
    }
    if (location.origin) return location.origin.replace(/\/+$/, '');
  }
  return 'http://localhost:8070';
}

export const hasConfiguredServer = hasConfiguredApiServer;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_ROOM_CODE_LENGTH = 4;

export interface JoinOpts {
  pid?: string | undefined;
  asSpectator?: boolean | undefined;
  capacity?: number | undefined;
  /** A collaboration board: the server lets only signed-in accounts into the room. */
  membersOnly?: boolean | undefined;
}

export function gameServerWsUrl(room: string, name: string, opts: JoinOpts = {}): string {
  const ws = apiServerHttpBase().replace(/^http/, 'ws');
  const params = new URLSearchParams({
    room: normalizeRoomCode(room),
    name: name.trim() || 'Player',
  });
  if (opts.pid) params.set('pid', opts.pid);
  if (opts.asSpectator) params.set('role', 'spectator');
  if (opts.capacity && opts.capacity > 0) params.set('cap', String(Math.floor(opts.capacity)));
  if (opts.membersOnly) params.set('members', '1');
  return `${ws}/ws?${params.toString()}`;
}

export function makePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(4);
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => n.toString(16).padStart(8, '0')).join('');
  }
  const buf = new Uint8Array(16);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

const ROOM_CODE_TIMEOUT_MS = 15_000;

export async function fetchNewRoomCode(): Promise<string> {
  const signal = (customConfig.timeoutSignal ?? defaultTimeoutSignal)(ROOM_CODE_TIMEOUT_MS);
  const res = await fetch(`${apiServerHttpBase()}/new`, { signal });
  if (!res.ok) throw new Error('Could not reach the game server.');
  const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === 'string' ? normalizeRoomCode(body.code) : '';
  if (code.length < DEFAULT_ROOM_CODE_LENGTH) throw new Error('Invalid room code from server.');
  return code;
}

export function makeRoomCode(len = DEFAULT_ROOM_CODE_LENGTH): string {
  const safeLen = Number.isFinite(len) ? Math.max(1, Math.floor(len)) : DEFAULT_ROOM_CODE_LENGTH;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(safeLen);
    crypto.getRandomValues(buf);
    let out = '';
    for (let i = 0; i < safeLen; i++) out += CODE_ALPHABET[buf[i]! % CODE_ALPHABET.length];
    return out;
  }
  let out = '';
  for (let i = 0; i < safeLen; i++)
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

export function normalizeRoomCode(input: string, len?: number): string {
  const cleaned = input
    .toUpperCase()
    .split('')
    .filter((ch) => CODE_ALPHABET.includes(ch))
    .join('');
  if (len === undefined) return cleaned;
  const safeLen = Number.isFinite(len) ? Math.max(1, Math.floor(len)) : DEFAULT_ROOM_CODE_LENGTH;
  return cleaned.slice(0, safeLen);
}
