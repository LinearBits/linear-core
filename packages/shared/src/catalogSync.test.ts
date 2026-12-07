import { describe, expect, it, vi } from 'vitest';
import {
  CATALOG_BROADCAST_CHANNEL,
  isCatalogBroadcastMessage,
  notifyCatalogChanged,
} from './catalogSync';

describe('catalogSync', () => {
  it('posts content-changed on the broadcast channel', () => {
    const postMessage = vi.fn();
    const close = vi.fn();

    class MockBroadcastChannel {
      constructor(public name: string) {}
      postMessage = postMessage;
      close = close;
    }

    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    notifyCatalogChanged();

    expect(postMessage).toHaveBeenCalledWith({
      type: 'content-changed',
      source: 'linear-pad-catalog',
    });
    expect(close).toHaveBeenCalled();
    expect(new MockBroadcastChannel(CATALOG_BROADCAST_CHANNEL).name).toBe(CATALOG_BROADCAST_CHANNEL);
  });

  it('rejects unsigned catalog broadcasts', () => {
    expect(isCatalogBroadcastMessage({ type: 'content-changed' })).toBe(false);
    expect(
      isCatalogBroadcastMessage({ type: 'content-changed', source: 'linear-pad-catalog' }),
    ).toBe(true);
  });
});
