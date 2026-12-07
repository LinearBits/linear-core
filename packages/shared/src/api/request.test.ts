/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readJson,
  requestAbortScope,
  requestSignal,
  timeoutSignal,
  REQUEST_TIMEOUT_MS,
} from './request';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function hideAbortSignalStatic(name: 'any' | 'timeout'): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, name);
  Object.defineProperty(AbortSignal, name, { configurable: true, value: undefined });
  return () => {
    if (descriptor) Object.defineProperty(AbortSignal, name, descriptor);
    else delete (AbortSignal as unknown as Record<string, unknown>)[name];
  };
}

describe('request signals', () => {
  it('releases a completed request deadline and caller listener', () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const removeListener = vi.spyOn(caller.signal, 'removeEventListener');
    const scope = requestAbortScope(caller.signal, 25);
    expect(vi.getTimerCount()).toBe(1);

    scope.cleanup();
    scope.cleanup();
    expect(vi.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
    caller.abort();
    expect(scope.signal.aborted).toBe(false);
  });

  it('clears its timer on caller abort and reports a deadline timeout', async () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const cancelled = requestAbortScope(caller.signal, 25);
    caller.abort('left-page');
    expect(cancelled.signal.reason).toBe('left-page');
    expect(vi.getTimerCount()).toBe(0);

    const timedOut = requestAbortScope(undefined, 25);
    await vi.advanceTimersByTimeAsync(25);
    expect((timedOut.signal.reason as Error).name).toBe('TimeoutError');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('enforces a deadline when AbortSignal.timeout is unavailable', async () => {
    vi.useFakeTimers();
    const restoreTimeout = hideAbortSignalStatic('timeout');
    try {
      const signal = timeoutSignal(25);
      expect(signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(25);
      expect(signal.aborted).toBe(true);
      expect((signal.reason as Error | undefined)?.name).toBe('TimeoutError');
    } finally {
      restoreTimeout();
    }
  });

  it('combines caller cancellation and the deadline when timeout and any are unavailable', async () => {
    vi.useFakeTimers();
    const restoreTimeout = hideAbortSignalStatic('timeout');
    const restoreAny = hideAbortSignalStatic('any');
    try {
      const caller = new AbortController();
      const cancelled = requestSignal(caller.signal);
      caller.abort();
      expect(cancelled.aborted).toBe(true);

      const timedOut = requestSignal(undefined);
      expect(timedOut.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      expect(timedOut.aborted).toBe(true);
    } finally {
      restoreAny();
      restoreTimeout();
    }
  });

  it('removes both fallback listeners after the deadline wins', async () => {
    vi.useFakeTimers();
    const restoreTimeout = hideAbortSignalStatic('timeout');
    const restoreAny = hideAbortSignalStatic('any');
    const addListener = vi.spyOn(AbortSignal.prototype, 'addEventListener');
    const removeListener = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    try {
      const caller = new AbortController();
      const combined = requestSignal(caller.signal);
      const subscriptions = addListener.mock.calls.map((call, index) => ({
        signal: addListener.mock.contexts[index],
        listener: call[1],
      }));

      expect(subscriptions).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      expect(combined.aborted).toBe(true);
      for (const subscription of subscriptions) {
        expect(
          removeListener.mock.calls.some(
            (call, index) =>
              removeListener.mock.contexts[index] === subscription.signal &&
              call[0] === 'abort' &&
              call[1] === subscription.listener,
          ),
        ).toBe(true);
      }
    } finally {
      restoreAny();
      restoreTimeout();
    }
  });
});

function textResponse(body: string, status = 200, type = 'text/plain'): Response {
  return new Response(body, { status, headers: { 'Content-Type': type } });
}

describe('readJson', () => {
  it('parses a JSON body', async () => {
    await expect(
      readJson<{ ok: boolean }>(textResponse('{"ok":true}', 200, 'application/json')),
    ).resolves.toEqual({ ok: true });
  });

  it('returns null for an empty body', async () => {
    await expect(readJson(textResponse(''))).resolves.toBeNull();
  });

  // Go's default mux answers an unrouted path with plain text, and the edge
  // answers a timeout with HTML. Throwing on either made every caller's network
  // catch fire, which turned "this route is not deployed" into "you are offline".
  it('returns null for a plain-text body instead of throwing', async () => {
    await expect(readJson(textResponse('404 page not found\n', 404))).resolves.toBeNull();
  });

  it('returns null for an HTML error page instead of throwing', async () => {
    await expect(
      readJson(textResponse('<html><body>504 Gateway Timeout</body></html>', 504, 'text/html')),
    ).resolves.toBeNull();
  });
});
