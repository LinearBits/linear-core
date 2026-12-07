/**
 * The one definition of "what can take keyboard focus" in this repo.
 *
 * Four focus traps used to answer this question four different ways, and every
 * difference was a keyboard dead end somebody had to find by hand:
 *
 *   - omit `iframe` and the Stripe Embedded Checkout dialog becomes unreachable
 *     by keyboard — Tab cycles between the close button and the backdrop while
 *     the payment form sits inside a frame nobody can enter;
 *   - omit `[contenteditable]` and a rich-text field inside an overlay is
 *     skipped the same way;
 *   - omit `:not([type="hidden"])` and the trap "focuses" a hidden input, so
 *     opening the overlay lands focus nowhere visible;
 *   - omit the computed-style walk and a `display: none` control counts as
 *     focusable, so Tab stops on nothing and the first Tab after open appears
 *     to do nothing at all.
 *
 * The list below is the union of every policy that was proved necessary, and
 * `focusable.lint.test.ts` is what keeps a fifth copy from growing back.
 */

/**
 * CSS selector for elements that are focusable by virtue of what they ARE.
 *
 * Necessary but not sufficient: an element matching this can still be invisible
 * or inside an inert subtree, which is what `listFocusables` filters out. Use
 * that rather than querying with this directly.
 */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  // A hidden input matches `input:not([disabled])`, is not focusable, and takes
  // the trap's initial focus with it if it is allowed through.
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  // An <iframe> is focusable and hands Tab to its own document. Omitting it made
  // the Stripe Embedded Checkout dialog a keyboard dead end.
  'iframe',
  'object',
  'embed',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Every element inside `root` a Tab press can actually land on, in document
 * order.
 *
 * Beyond the selector this drops:
 *   - anything explicitly `disabled`, including elements matched by an
 *     attribute selector rather than by tag;
 *   - anything with a negative `tabindex` (a roving toolbar's inactive items, a
 *     tablist's unselected tabs): Tab skips them, so a trap that counted one as
 *     its first or last stop never saw Tab reach it and let focus walk out;
 *   - anything under `[hidden]`, `[inert]` or `[aria-hidden="true"]` — an
 *     inert subtree is unreachable however focusable its contents look;
 *   - anything whose own box, or any box between it and `root`, is hidden by
 *     `display: none` / `visibility: hidden` / `visibility: collapse`. The walk
 *     stops at `root` because a trap only cares about visibility WITHIN the
 *     panel it owns.
 */
export function listFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled') || el.closest('[hidden], [inert], [aria-hidden="true"]')) {
      return false;
    }
    if (Number.parseInt(el.getAttribute('tabindex') ?? '', 10) < 0) return false;
    let current: HTMLElement | null = el;
    while (current && root.contains(current)) {
      const style = window.getComputedStyle(current);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.visibility === 'collapse'
      ) {
        return false;
      }
      current = current.parentElement;
    }
    return true;
  });
}

/**
 * Where a trap must send Tab (or Shift+Tab when `backwards`) from `active`, or
 * null to let the browser move focus. It wraps when no stop lies after (before)
 * `active` in document order, not only when `active` IS the last (first) stop:
 * focus can rest on something Tab never lands on — a roving item at
 * `tabindex="-1"`, a menu item, the panel itself — and Tab from there went to
 * the page behind the dialog.
 */
export function tabWrapTarget(
  stops: readonly HTMLElement[],
  active: Element | null,
  backwards: boolean,
): HTMLElement | null {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return null;
  if (!active) return backwards ? last : first;
  const direction = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const ahead = stops.some(
    (stop) => stop !== active && (active.compareDocumentPosition(stop) & direction) !== 0,
  );
  if (ahead) return null;
  return backwards ? last : first;
}
