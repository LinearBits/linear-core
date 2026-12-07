import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { platformAuthRequest, platformFetchStatus } from './client';
import { resetSessionSignalForTests, subscribeSessionUnauthorized } from './sessionSignal';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('shared client session signal', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetSessionSignalForTests();
  });

  // Admin and the billing provider go through this client, not Learn's
  // `platformClient.ts`. Both stacks share one pad session cookie, so a 401
  // seen here must reach the same subscribers `useSessionIntegrity` installs,
  // or a dead session only ever gets noticed on the Learn surface.
  it('publishes onto the shared session-unauthorized signal on a 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'no session' }, 401)));
    const listener = vi.fn();
    subscribeSessionUnauthorized(listener);

    await platformFetchStatus('/api/admin/whoami');

    expect(listener).toHaveBeenCalledWith('/api/admin/whoami');
  });

  it('does not publish for a non-401 failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'nope' }, 403)));
    const listener = vi.fn();
    subscribeSessionUnauthorized(listener);

    await platformFetchStatus('/api/admin/whoami');

    expect(listener).not.toHaveBeenCalled();
  });

  it('signals account suspension on a protected request without re-signaling /me', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: 'account suspended' }, 403)),
    );
    const listener = vi.fn();
    subscribeSessionUnauthorized(listener);

    await platformFetchStatus('/api/admin/whoami');
    await platformFetchStatus('/api/auth/me');

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('/api/admin/whoami');
  });

  it('does not publish a 401 for a request that opted out of credentials', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'no session' }, 401)));
    const listener = vi.fn();
    subscribeSessionUnauthorized(listener);

    await platformFetchStatus('/api/public/thing', { credentials: 'omit' });

    expect(listener).not.toHaveBeenCalled();
  });

  it('releases the deadline after a completed API response', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }, 200));
    vi.stubGlobal('fetch', fetchMock);
    const caller = new AbortController();

    await expect(
      platformFetchStatus('/api/public/thing', { credentials: 'omit', signal: caller.signal }),
    ).resolves.toMatchObject({ ok: true });
    expect(vi.getTimerCount()).toBe(0);
    const used = fetchMock.mock.calls[0]?.[1]?.signal as AbortSignal;
    caller.abort();
    expect(used.aborted).toBe(false);
  });

  it('lets a media upload use its requested deadline', async () => {
    vi.useFakeTimers();
    let signal!: AbortSignal;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_: string, init: RequestInit) => {
        signal = init.signal!;
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        );
      }),
    );
    const pending = platformAuthRequest('/api/admin/lesson-media', { method: 'POST' }, 300_000);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(285_000);
    await expect(pending).resolves.toMatchObject({ ok: false, status: 0 });
  });
});
