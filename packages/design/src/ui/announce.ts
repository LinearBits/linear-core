type Politeness = 'polite' | 'assertive';

const regions = new Map<Politeness, HTMLElement>();
const pending = new Map<Politeness, number>();
const pendingParts = new Map<Politeness, readonly string[]>();

const VISUALLY_HIDDEN: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: '0',
  border: '0',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

/** A region needs this long in the accessibility tree before its first message is read. */
const SETTLE_MS = 150;
/** Clearing and refilling in separate updates, so a repeated message is read again. */
const REFILL_MS = 50;
const born = new WeakMap<HTMLElement, number>();

function regionFor(politeness: Politeness): HTMLElement {
  const existing = regions.get(politeness);
  if (existing?.isConnected) return existing;
  const region = document.createElement('div');
  region.setAttribute('aria-live', politeness);
  region.setAttribute('aria-atomic', 'true');
  region.dataset.announcer = politeness;
  Object.assign(region.style, VISUALLY_HIDDEN);
  document.body.append(region);
  regions.set(politeness, region);
  born.set(region, Date.now());
  return region;
}

/**
 * Tells screen-reader users about an outcome without showing anything: a
 * filter applied, rows ticked, an item moved. One visually hidden live region
 * per politeness is created on first use (again if the page body was
 * replaced). The region is cleared at once and filled a moment later: about
 * 150 ms after it was created, so assistive tech has registered it, otherwise
 * 50 ms, so the same message twice is announced twice. Only the latest message
 * of a burst is spoken, unless a call passes `{ merge: true }`: it then joins
 * the message still waiting to be spoken ("Could not load coupons. Could not
 * load redemptions."), once even if it is already waiting, for independent
 * outcomes that arrive together, such as two reads failing at once. Use `assertive` only for something that must
 * interrupt. Visible results belong in a toast instead.
 */
export function announce(
  message: string,
  politeness: Politeness = 'polite',
  { merge = false }: { readonly merge?: boolean | undefined } = {},
): void {
  if (typeof document === 'undefined' || message.trim() === '') return;
  const region = regionFor(politeness);
  region.textContent = '';
  const previous = pending.get(politeness);
  if (previous !== undefined) window.clearTimeout(previous);
  const waiting = previous === undefined ? [] : (pendingParts.get(politeness) ?? []);
  const parts = !merge ? [message] : waiting.includes(message) ? waiting : [...waiting, message];
  pendingParts.set(politeness, parts);
  const text = parts.join(' ');
  const settled = (born.get(region) ?? 0) + SETTLE_MS - Date.now();
  pending.set(
    politeness,
    window.setTimeout(
      () => {
        pending.delete(politeness);
        pendingParts.delete(politeness);
        region.textContent = text;
      },
      Math.max(REFILL_MS, settled),
    ),
  );
}
