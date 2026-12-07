import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiServerHttpBase,
  configureRealtimeServer,
  fetchNewRoomCode,
  gameServerWsUrl,
  hasConfiguredServer,
  makePlayerId,
  normalizeRoomCode,
  resetRealtimeServerConfig,
} from './server';

describe('gameServer', () => {
  afterEach(() => {
    resetRealtimeServerConfig();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('uses VITE_API_SERVER_URL for HTTP and WebSocket bases', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://games.example.com/');
    expect(apiServerHttpBase()).toBe('https://games.example.com');
    expect(hasConfiguredServer()).toBe(true);
    expect(gameServerWsUrl('abcd', 'Ahmed', { pid: 'pid-1' })).toBe(
      'wss://games.example.com/ws?room=ABCD&name=Ahmed&pid=pid-1',
    );
  });

  it('encodes spectator and capacity join options', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://games.example.com');
    expect(gameServerWsUrl('abcd', 'Ahmed', { pid: 'p1', asSpectator: true, capacity: 4 })).toBe(
      'wss://games.example.com/ws?room=ABCD&name=Ahmed&pid=p1&role=spectator&cap=4',
    );
    expect(gameServerWsUrl('abcd', 'Ahmed', { pid: 'p1', capacity: 8, membersOnly: true })).toBe(
      'wss://games.example.com/ws?room=ABCD&name=Ahmed&pid=p1&cap=8&members=1',
    );
    // A default (no-opts) join carries neither role nor cap.
    expect(gameServerWsUrl('abcd', 'Ahmed')).toBe(
      'wss://games.example.com/ws?room=ABCD&name=Ahmed',
    );
  });

  it('normalizes room codes', () => {
    expect(normalizeRoomCode('ab1o')).toBe('AB');
    expect(normalizeRoomCode('AB-CD')).toBe('ABCD');
    expect(normalizeRoomCode('ab-cd', 8)).toBe('ABCD');
  });

  it('keeps codes longer than four characters', () => {
    // Truncating by default sent 6-char invite codes to a different room.
    expect(normalizeRoomCode('abcdef')).toBe('ABCDEF');
    expect(gameServerWsUrl('abcdef', 'Ahmed')).toContain('room=ABCDEF');
    // An explicit length still clamps, for callers that want a fixed width.
    expect(normalizeRoomCode('abcdef', 4)).toBe('ABCD');
  });

  describe('base URL fallbacks when no env is configured', () => {
    const stubLocation = (href: string) => {
      vi.stubGlobal('location', new URL(href));
    };

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('supports custom host resolvers via configureRealtimeServer', () => {
      configureRealtimeServer({
        httpBase: () => 'https://custom-host.example.com',
        hasConfiguredServer: () => false,
      });
      expect(apiServerHttpBase()).toBe('https://custom-host.example.com');
      expect(hasConfiguredServer()).toBe(false);
    });

    it('falls back to the same origin on other production hosts', () => {
      // Port 8070 is a dev-only convention; no production deployment exposes it,
      // so a build without VITE_API_SERVER_URL used to produce an unreachable
      // `wss://<spa-host>:8070/ws`.
      vi.stubEnv('PROD', true);
      stubLocation('https://learn.example.com/learn');
      expect(apiServerHttpBase()).toBe('https://learn.example.com');
    });

    it('still uses the LAN backend port in development', () => {
      vi.stubEnv('PROD', false);
      stubLocation('http://192.168.1.20:4321/learn');
      expect(apiServerHttpBase()).toBe('http://192.168.1.20:8070');
    });
  });

  it('mints stable player ids', () => {
    expect(makePlayerId()).toMatch(/^[a-f0-9-]{8,}$/i);
  });

  it('fetchNewRoomCode calls /new', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ code: 'WXYZ' }),
      }),
    );
    await expect(fetchNewRoomCode()).resolves.toBe('WXYZ');
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/new$/),
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('fetchNewRoomCode surfaces server errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
      }),
    );
    await expect(fetchNewRoomCode()).rejects.toThrow(/Could not reach/);
  });
});
