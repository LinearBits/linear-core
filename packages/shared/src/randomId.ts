/**
 * One random-id generator, with the `crypto.randomUUID` fallback chain written
 * once.
 *
 * There were seven hand-rolled copies of this across the app — in the platform
 * client, the billing API, the AI client, the guest-id store, the JS worker
 * runner and the recording library — and every one had a different fallback
 * shape and a different amount of guarding. `crypto.randomUUID` is only
 * available in secure contexts, so the fallbacks are load-bearing, not
 * decorative: on plain http (a LAN dev host) the first branch is simply absent.
 *
 * The `prefix` is applied on every branch, so callers that use it to recognise
 * their own ids later (`isLocalId`) hold whichever branch produced the value.
 */
export function randomId(prefix = ''): string {
  return `${prefix}${randomBody()}`;
}

function randomBody(): string {
  // Access is wrapped: some embedded/older browsers expose `crypto` but throw
  // on `randomUUID`, which used to take out the whole call.
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall through to the non-crypto path below.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(8, '0')}`;
}
