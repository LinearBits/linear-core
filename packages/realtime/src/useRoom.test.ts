import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  GameRoomProvider,
  MAX_RECONNECT_ATTEMPTS,
  HIDDEN_RETRY_GRACE_MS,
  reconnectDelayMs,
  retryPausedForHiddenTab,
  useGameRoom,
  useGameRoomOptional,
  type GameRoomApi,
} from './useRoom';

/**
 * The guard lives inside a hook, so it only runs during a render — calling
 * `useGameRoom()` bare leaves React's dispatcher null and throws "Cannot read
 * properties of null" before reaching it. Rendering a throwaway consumer through
 * the server renderer exercises the real path without needing a DOM.
 */
function renderConsumer(hook: () => unknown): void {
  renderToStaticMarkup(
    createElement(function Consumer() {
      hook();
      return null;
    }),
  );
}

describe('useGameRoom', () => {
  it('throws a message naming the missing provider', () => {
    expect(() => renderConsumer(useGameRoom)).toThrow(/GameRoomProvider/);
  });

  it('has an optional variant that returns null instead of throwing', () => {
    let value: unknown = 'unset';
    expect(() =>
      renderConsumer(() => {
        value = useGameRoomOptional();
        return value;
      }),
    ).not.toThrow();
    expect(value).toBeNull();
  });
});

describe('reconnectDelayMs', () => {
  const samplesFor = (attempt: number) =>
    Array.from({ length: 50 }, () => reconnectDelayMs(attempt));

  it('backs off exponentially and holds a ceiling', () => {
    expect(Math.min(...samplesFor(5))).toBeGreaterThan(Math.max(...samplesFor(1)));
    for (const attempt of [1, 5, MAX_RECONNECT_ATTEMPTS, 50]) {
      expect(Math.max(...samplesFor(attempt))).toBeLessThanOrEqual(15_000);
    }
  });

  it('jitters so every peer in a room does not retry on the same tick', () => {
    // A fixed 800ms * n schedule reconnected every client of a dropped relay in
    // lockstep, so the server came back to a synchronized stampede.
    expect(new Set(samplesFor(3)).size).toBeGreaterThan(1);
  });

  it('gives a dropped room appreciably longer than the old ~12s to recover', () => {
    let total = 0;
    for (let attempt = 1; attempt <= MAX_RECONNECT_ATTEMPTS; attempt++) {
      total += reconnectDelayMs(attempt);
    }
    // Only a visible tab spends this budget, so it can stay long enough to
    // outlast a network handover without a hidden tab burning it down.
    expect(total).toBeGreaterThan(30_000);
  });

  it('pauses hidden-tab retries only after the grace period', () => {
    expect(retryPausedForHiddenTab(true, 1_000, 1_000 + HIDDEN_RETRY_GRACE_MS - 1)).toBe(false);
    expect(retryPausedForHiddenTab(true, 1_000, 1_000 + HIDDEN_RETRY_GRACE_MS)).toBe(true);
    expect(retryPausedForHiddenTab(false, 1_000, 1_000 + HIDDEN_RETRY_GRACE_MS)).toBe(false);
  });
});

describe('GameRoomProvider', () => {
  it('exposes a manual retry so an exhausted reconnect is not a dead end', () => {
    let api: GameRoomApi | null = null;
    renderToStaticMarkup(
      createElement(
        GameRoomProvider,
        null,
        createElement(function Consumer() {
          api = useGameRoom();
          return null;
        }),
      ),
    );
    expect(typeof (api as unknown as GameRoomApi).retry).toBe('function');
  });
});
