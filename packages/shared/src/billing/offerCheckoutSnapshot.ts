/**
 * What the account held when a one-time checkout left for Stripe.
 *
 * The return lands on a cold page load where billing has not answered yet, so a
 * "before" reading taken there is always empty and any existing balance looks
 * like a fresh purchase. The tab that started the checkout writes the real
 * baseline here; a return without one did not start in this tab.
 */
const KEY = 'linear-pad:offer-checkout-before';

export type OfferCheckoutSnapshot = {
  balances: Record<string, number>;
  unlocks: number;
};

type SnapshotSource = {
  balances?: Record<string, number>;
  content?: Record<string, boolean>;
};

export function storeOfferCheckoutSnapshot(me: SnapshotSource | null | undefined): void {
  if (typeof window === 'undefined') return;
  const value: OfferCheckoutSnapshot = {
    balances: { ...(me?.balances ?? {}) },
    unlocks: Object.keys(me?.content ?? {}).length,
  };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Without storage the return falls back to its first authoritative read.
  }
}

export function clearOfferCheckoutSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Reads and clears the baseline. Null when this tab did not start a checkout. */
export function takeOfferCheckoutSnapshot(): OfferCheckoutSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<OfferCheckoutSnapshot> | null;
    if (!value || typeof value !== 'object' || typeof value.unlocks !== 'number') return null;
    const balances: Record<string, number> = {};
    for (const [key, amount] of Object.entries(value.balances ?? {})) {
      if (typeof amount === 'number' && Number.isFinite(amount)) balances[key] = amount;
    }
    return { balances, unlocks: value.unlocks };
  } catch {
    return null;
  }
}
