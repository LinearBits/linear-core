import { useEffect } from 'react';

let bodyScrollLocks = 0;
let bodyOverflowBeforeLock = '';
let htmlOverflowBeforeLock = '';
let htmlPaddingBeforeLock = '';

function applyLock(): void {
  const root = document.documentElement;
  bodyOverflowBeforeLock = document.body.style.overflow;
  htmlOverflowBeforeLock = root.style.overflow;
  htmlPaddingBeforeLock = root.style.paddingRight;
  const scrollbarWidth = Math.max(0, window.innerWidth - root.clientWidth);
  document.body.style.overflow = 'hidden';
  root.style.overflow = 'hidden';
  if (scrollbarWidth > 0) root.style.paddingRight = `${scrollbarWidth}px`;
}

function releaseLock(): void {
  const root = document.documentElement;
  document.body.style.overflow = bodyOverflowBeforeLock;
  root.style.overflow = htmlOverflowBeforeLock;
  root.style.paddingRight = htmlPaddingBeforeLock;
}

/** Lock page scroll while any consumer is mounted with `open: true`.
 * Reference-counted across every caller app-wide, so a second overlay
 * opening on top of a first and closing before it doesn't restore scroll
 * out from under the one still open underneath it. Locks both `body` and
 * `documentElement` so mixed callers cannot unlock one axis of the page. */
export function useBodyScrollLock(open: boolean) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    if (bodyScrollLocks === 0) applyLock();
    bodyScrollLocks += 1;
    return () => {
      bodyScrollLocks = Math.max(0, bodyScrollLocks - 1);
      if (bodyScrollLocks === 0) releaseLock();
    };
  }, [open]);
}

/** Test hook — the counter is module-level. */
export function resetBodyScrollLockForTests(): void {
  bodyScrollLocks = 0;
  bodyOverflowBeforeLock = '';
  htmlOverflowBeforeLock = '';
  htmlPaddingBeforeLock = '';
  if (typeof document === 'undefined') return;
  document.body.style.overflow = '';
  document.documentElement.style.overflow = '';
  document.documentElement.style.paddingRight = '';
}
