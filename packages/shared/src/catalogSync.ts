export const CATALOG_BROADCAST_CHANNEL = 'linear-pad-catalog';

export const CATALOG_BROADCAST_SOURCE = 'linear-pad-catalog';

export type CatalogBroadcastMessage = {
  type: 'content-changed';
  source: typeof CATALOG_BROADCAST_SOURCE;
};

export function isCatalogBroadcastMessage(data: unknown): data is CatalogBroadcastMessage {
  if (!data || typeof data !== 'object') return false;
  const message = data as CatalogBroadcastMessage;
  return message.type === 'content-changed' && message.source === CATALOG_BROADCAST_SOURCE;
}

/** Notify open main-app tabs to refresh the content catalog after admin saves. */
export function notifyCatalogChanged(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(CATALOG_BROADCAST_CHANNEL);
  channel.postMessage({
    type: 'content-changed',
    source: CATALOG_BROADCAST_SOURCE,
  } satisfies CatalogBroadcastMessage);
  channel.close();
}
