import { useEffect, useRef, type RefObject } from 'react';
import { listFocusables, tabWrapTarget } from './focusable';
import { isImeComposing } from './imeComposing';

/** True when `target` is outside the viewport or a clipping scroll parent. */
function isClippedFromView(target: HTMLElement): boolean {
  const view = target.ownerDocument.defaultView;
  if (!view) return false;
  const rect = target.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;

  let node: HTMLElement | null = target.parentElement;
  while (node) {
    const viewport = node === target.ownerDocument.documentElement;
    const style = view.getComputedStyle(node);
    const clips = /(auto|scroll|overlay|hidden)/.test(
      `${style.overflow}${style.overflowX}${style.overflowY}`,
    );
    if (clips || viewport) {
      const port = viewport
        ? { top: 0, left: 0, right: view.innerWidth, bottom: view.innerHeight }
        : node.getBoundingClientRect();
      if (
        rect.top < port.top - 1 ||
        rect.left < port.left - 1 ||
        rect.bottom > port.bottom + 1 ||
        rect.right > port.right + 1
      ) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function reveal(target: HTMLElement | null | undefined): void {
  if (!target) return;
  target.focus({ preventScroll: true });
  // scrollIntoView still emits a document scroll when the control is already
  // on screen. Popovers that dismiss on scroll then close on the click that
  // opened them.
  if (isClippedFromView(target)) {
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
}

/**
 * Every open trap's panel, by activation order. When focus has fallen out of a
 * trap's panel — onto <body> after a focused button unmounted, or after a click
 * on plain text — the trap on top answers Escape and Tab, so Escape closes the
 * popover portaled out of a dialog and not the dialog under it. "On top" is a
 * trap nested inside this panel, or one opened later that is not this panel's
 * ancestor (a child mounted with its parent activates first, so order alone
 * cannot say which is on top).
 */
let trapSequence = 0;
const openTraps = new Map<number, HTMLElement>();

const OPEN_POPUP_TRIGGER =
  '[aria-expanded="true"][aria-haspopup]:not([aria-haspopup="false"]), [role="combobox"][aria-expanded="true"]';

/** Popup roles that hold focus while open, for triggers that name no popup. */
const FOCUSED_POPUP =
  '[role="menu"], [role="listbox"], [role="tree"], [role="grid"], [role="dialog"]';

/** Rendered and shown: connected, not under `[hidden]`/`[inert]`, not display:none. */
function isShown(el: HTMLElement): boolean {
  if (!el.isConnected || el.closest('[hidden], [inert]')) return false;
  const view = el.ownerDocument.defaultView;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = view?.getComputedStyle(node);
    if (
      style?.display === 'none' ||
      style?.visibility === 'hidden' ||
      style?.visibility === 'collapse'
    ) {
      return false;
    }
  }
  return true;
}

/**
 * A menu/listbox/combobox trigger in `panel` whose popup is open outside it (an
 * anchored popover portaled to the body): that popup owns Escape. A palette's
 * own combobox controls a list inside the panel and does not count.
 *
 * Only a popup that is actually on screen counts. A trigger left at
 * `aria-expanded="true"` whose popup never rendered, already unmounted, or
 * has no Escape of its own used to leave Escape dead until something else
 * closed it. A trigger that names no popup (`aria-controls`) defers only while
 * focus sits in a popup outside the panel.
 */
function hasOpenPopupOutside(panel: HTMLElement): boolean {
  const doc = panel.ownerDocument;
  for (const trigger of panel.querySelectorAll<HTMLElement>(OPEN_POPUP_TRIGGER)) {
    const popupId = trigger.getAttribute('aria-controls');
    if (popupId) {
      const popup = doc.getElementById(popupId);
      if (popup && !panel.contains(popup) && isShown(popup)) return true;
      continue;
    }
    const focused = doc.activeElement;
    const focusedPopup =
      focused instanceof Element ? focused.closest<HTMLElement>(FOCUSED_POPUP) : null;
    if (focusedPopup && !panel.contains(focusedPopup) && isShown(focusedPopup)) return true;
  }
  return false;
}

/**
 * An initial target Tab never lands on but focus() can (`tabindex="-1"`, like a
 * quiz root that owns the number-key answers). Only Tab stops are listed by
 * `listFocusables`, so naming one of these used to fall through to the first
 * button instead.
 */
function programmaticTarget(panel: HTMLElement, selector: string): HTMLElement | null {
  const target = panel.querySelector<HTMLElement>(selector);
  if (!canTakeFocus(target) || !target.hasAttribute('tabindex')) return null;
  return target.closest('[aria-hidden="true"]') ? null : target;
}

/** Focus can land here: shown, enabled, and not the page body. */
function canTakeFocus(el: HTMLElement | null | undefined): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    el !== el.ownerDocument.body &&
    !el.matches(':disabled') &&
    isShown(el)
  );
}

/** How long a restored trigger is watched for removal before the fallback lets go. */
const FALLBACK_WATCH_MS = 10_000;

/**
 * Focus went back to `restored`, but the action the dialog confirmed may still
 * remove or disable it (a deleted row once the list reloads). Until the viewer
 * moves on, a lost trigger hands focus to `fallbackRef` instead of <body>.
 */
function watchRestoredFocus(
  restored: HTMLElement,
  fallbackRef: RefObject<HTMLElement | null>,
): void {
  const doc = restored.ownerDocument;
  const view = doc.defaultView;
  if (!view || typeof view.MutationObserver === 'undefined') return;
  const watch = new AbortController();
  const observer = new view.MutationObserver(() => {
    if (
      restored.isConnected &&
      !restored.matches(':disabled, [hidden], [hidden] *, [inert], [inert] *')
    )
      return;
    const active = doc.activeElement;
    if (active && active !== doc.body && active !== restored) {
      watch.abort();
      return;
    }
    const fallback = fallbackRef.current;
    if (canTakeFocus(fallback)) {
      watch.abort();
      fallback.focus({ preventScroll: true });
    }
  });
  const timer = view.setTimeout(() => watch.abort(), FALLBACK_WATCH_MS);
  watch.signal.addEventListener('abort', () => {
    observer.disconnect();
    view.clearTimeout(timer);
  });
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'inert'],
  });
  const options = { capture: true, signal: watch.signal };
  doc.addEventListener(
    'focusin',
    (event) => {
      if (event.target !== restored) watch.abort();
    },
    options,
  );
  doc.addEventListener('pointerdown', () => watch.abort(), options);
}

function isTopTrap(sequence: number, panel: HTMLElement): boolean {
  for (const [other, otherPanel] of openTraps) {
    if (other === sequence) continue;
    if (panel.contains(otherPanel)) return false;
    if (other > sequence && !otherPanel.contains(panel)) return false;
  }
  return true;
}

/**
 * Traps Tab focus inside `containerRef` while `active` is true, focuses an
 * initial target (or the first focusable), and restores focus on cleanup.
 */
export function useFocusTrap(
  active: boolean,
  containerRef: RefObject<HTMLElement | null>,
  opts?: {
    /** Called on Escape (in addition to trap behavior). */
    onEscape?: () => void;
    /** Prefer focusing this selector inside the container on open. */
    initialFocusSelector?: string;
    /** Prefer restoring focus here when a trigger lives outside the trap. */
    restoreFocusRef?: RefObject<HTMLElement | null>;
    /** Fall back to this live selector when the prior trigger is replaced. */
    restoreFocusSelector?: string;
    /**
     * Read on close: focus goes here when every other target is gone,
     * disabled, or the page body, or when the restored trigger is removed or
     * disabled shortly after (a deleted row once its list reloads).
     */
    fallbackFocusRef?: RefObject<HTMLElement | null> | undefined;
  },
): void {
  const onEscapeRef = useRef(opts?.onEscape);
  onEscapeRef.current = opts?.onEscape;
  const fallbackFocusRef = useRef(opts?.fallbackFocusRef);
  fallbackFocusRef.current = opts?.fallbackFocusRef;
  // Kept across effect re-runs so a trap whose options change does not jump
  // ahead of a trap opened over it.
  const sequenceRef = useRef(0);
  const initialSelector = opts?.initialFocusSelector;
  const restoreFocusRef = opts?.restoreFocusRef;
  const restoreFocusSelector = opts?.restoreFocusSelector;

  useEffect(() => {
    if (!active) {
      sequenceRef.current = 0;
      return;
    }
    const panel = containerRef.current;
    if (!panel) return;
    if (!sequenceRef.current) sequenceRef.current = ++trapSequence;
    const sequence = sequenceRef.current;
    openTraps.set(sequence, panel);

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const preferredRestoreTarget = restoreFocusRef?.current;
    const focusInitial = () => {
      const activeModal =
        document.activeElement instanceof Element
          ? document.activeElement.closest<HTMLElement>('[aria-modal="true"]')
          : null;
      if (activeModal && activeModal !== panel && panel.contains(activeModal)) return;

      const focusables = listFocusables(panel);
      const preferred = initialSelector
        ? panel.matches(initialSelector)
          ? panel
          : (focusables.find((candidate) => candidate.matches(initialSelector)) ??
            programmaticTarget(panel, initialSelector))
        : null;
      reveal(preferred ?? focusables[0]);
    };
    focusInitial();

    const onKey = (e: KeyboardEvent) => {
      // Nested modals (portaled children) own Escape/Tab while they hold focus.
      const focusedModal =
        document.activeElement instanceof Element
          ? document.activeElement.closest<HTMLElement>('[aria-modal="true"]')
          : null;
      if (focusedModal && !focusedModal.contains(panel)) return;
      // Focus is nowhere in particular: the trap opened last answers.
      if (!panel.contains(document.activeElement) && !isTopTrap(sequence, panel)) return;

      if (e.key === 'Escape') {
        // The Escape that cancels an IME composition belongs to the IME.
        if (isImeComposing(e)) return;
        // A popover anchored in this dialog hears Escape on document after the
        // trap, so stopping it here closed the whole dialog instead. Escape that
        // a nested layer already handled, or an open popup will take, is theirs.
        if (e.defaultPrevented || hasOpenPopupOutside(panel)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        onEscapeRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = listFocusables(panel);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const active = panel.contains(document.activeElement) ? document.activeElement : null;
      const target = tabWrapTarget(focusables, active, e.shiftKey);
      if (target) {
        e.preventDefault();
        reveal(target);
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      openTraps.delete(sequence);
      document.removeEventListener('keydown', onKey);
      const selectorTarget = restoreFocusSelector
        ? document.querySelector<HTMLElement>(restoreFocusSelector)
        : null;
      const fallbackRef = fallbackFocusRef.current;
      const fallback = fallbackRef?.current;
      const restoreTarget = [
        preferredRestoreTarget,
        selectorTarget,
        previouslyFocused,
        fallback,
      ].find(canTakeFocus);
      if (restoreTarget) {
        restoreTarget.focus({ preventScroll: true });
        if (fallbackRef && restoreTarget !== fallback)
          watchRestoredFocus(restoreTarget, fallbackRef);
      }
    };
  }, [active, containerRef, initialSelector, restoreFocusRef, restoreFocusSelector]);
}
