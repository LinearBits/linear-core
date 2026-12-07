import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import './tooltip.css';

import { createAnimationFrameScheduler } from '../ui/animationFrameScheduler';

import { cx } from '../ui/cx';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

const REVEAL_DELAY_MS = 300;
const PORTAL_GAP_PX = 6;

// Not `@/lib/utils/useReducedMotion`: the design layer may not import lib.
function readReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function portalTooltipStyle(
  rect: Pick<DOMRect, 'top' | 'left' | 'width' | 'height'>,
  side: TooltipSide,
): CSSProperties {
  const midX = rect.left + rect.width / 2;
  const midY = rect.top + rect.height / 2;
  switch (side) {
    case 'bottom':
      return {
        top: rect.top + rect.height + PORTAL_GAP_PX,
        left: midX,
        transform: 'translate(-50%, 0)',
      };
    case 'left':
      return { top: midY, left: rect.left - PORTAL_GAP_PX, transform: 'translate(-100%, -50%)' };
    case 'right':
      return {
        top: midY,
        left: rect.left + rect.width + PORTAL_GAP_PX,
        transform: 'translate(0, -50%)',
      };
    default:
      return { top: rect.top - PORTAL_GAP_PX, left: midX, transform: 'translate(-50%, -100%)' };
  }
}

const EDGE_PX = 8;

/** How far to shift a bubble so it sits at least EDGE_PX inside the viewport. */
export function viewportNudge(
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
): { x: number; y: number } {
  const shift = (start: number, size: number, limit: number) => {
    if (size + EDGE_PX * 2 >= limit) return EDGE_PX - start;
    if (start < EDGE_PX) return EDGE_PX - start;
    if (start + size > limit - EDGE_PX) return limit - EDGE_PX - (start + size);
    return 0;
  };
  return {
    x: Math.round(shift(rect.left, rect.width, width)),
    y: Math.round(shift(rect.top, rect.height, height)),
  };
}

function InFlowTooltip({
  label,
  children,
  side,
  className,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
  readonly side: TooltipSide;
  readonly className?: string | undefined;
}) {
  return (
    <span className={cx('design-tooltip', className)}>
      {children}
      <span
        role="tooltip"
        aria-hidden="true"
        className={cx('design-tooltip__bubble', `design-tooltip__bubble--${side}`)}
      >
        {label}
      </span>
    </span>
  );
}

function PortaledTooltip({
  label,
  children,
  side,
  className,
  disabled = false,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
  readonly side: TooltipSide;
  readonly className?: string | undefined;
  readonly disabled?: boolean;
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const delayRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<CSSProperties | null>(null);
  const [nudge, setNudge] = useState({ x: 0, y: 0 });
  const nudgeRef = useRef(nudge);
  nudgeRef.current = nudge;

  const clearDelay = useCallback(() => {
    if (delayRef.current == null) return;
    window.clearTimeout(delayRef.current);
    delayRef.current = null;
  }, []);

  const measure = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    setCoords(portalTooltipStyle(el.getBoundingClientRect(), side));
  }, [side]);

  const reveal = useCallback(() => {
    if (disabled) return;
    clearDelay();
    const delay = readReducedMotion() ? 0 : REVEAL_DELAY_MS;
    delayRef.current = window.setTimeout(() => {
      measure();
      setOpen(true);
    }, delay);
  }, [clearDelay, disabled, measure]);

  const hide = useCallback(() => {
    clearDelay();
    setOpen(false);
    setCoords(null);
    setNudge({ x: 0, y: 0 });
  }, [clearDelay]);

  useEffect(() => {
    if (disabled) hide();
  }, [disabled, hide]);

  useEffect(() => () => clearDelay(), [clearDelay]);

  // WCAG 1.4.13: a hover/focus bubble must be dismissible without moving the
  // pointer or focus. Not stopped: Escape still reaches the dialog around it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hide, open]);

  // Keep the bubble inside the window: a control near an edge would otherwise
  // push half of a centred bubble off-screen. Runs when the bubble is placed.
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!open || !coords || !bubble) return;
    const rect = bubble.getBoundingClientRect();
    const applied = nudgeRef.current;
    const next = viewportNudge(
      {
        left: rect.left - applied.x,
        top: rect.top - applied.y,
        width: rect.width,
        height: rect.height,
      },
      window.innerWidth,
      window.innerHeight,
    );
    if (next.x !== applied.x || next.y !== applied.y) setNudge(next);
  }, [open, coords]);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    // Capture-phase scroll fires for every scroller in the document, and
    // `measure` reads getBoundingClientRect — so an open tooltip forced a
    // layout flush plus a commit on every scroll event anywhere on the page.
    const frame = createAnimationFrameScheduler(measure);
    const onReposition = () => frame.schedule();
    window.addEventListener('resize', onReposition, { passive: true });
    window.addEventListener('scroll', onReposition, { capture: true, passive: true });
    return () => {
      frame.cancel();
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [measure, open]);

  return (
    <span
      ref={rootRef}
      className={cx('design-tooltip', className)}
      onMouseEnter={reveal}
      onMouseLeave={hide}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
          reveal();
        }
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hide();
      }}
    >
      {children}
      {open && coords && typeof document !== 'undefined'
        ? createPortal(
            <span
              role="tooltip"
              aria-hidden="true"
              ref={bubbleRef}
              className="design-tooltip__bubble design-tooltip__bubble--portal"
              style={{ ...coords, marginLeft: nudge.x, marginTop: nudge.y }}
            >
              {label}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

/**
 * Themed, dependency-free tooltip to replace native `title=`: tokenized surface,
 * arrow, and a short reveal delay, shown on hover AND keyboard focus (via
 * `:has(:focus-visible)` / focus-visible for the portaled path; click/tap focus
 * deliberately does not match, so the bubble never sticks open after a click).
 * Keep an `aria-label` on the wrapped control for the accessible name — the
 * bubble is purely visual (`aria-hidden`), so any extra info (e.g. shortcut
 * hints) must also live in that `aria-label`.
 * Reveal is instant under prefers-reduced-motion.
 *
 * Default layout: the bubble portals onto `document.body` (`position: fixed`,
 * z-index 400) so overflow, isolation, and intersecting chrome cannot bury it.
 * The control is still wrapped in a `span.design-tooltip` (inline-flex), so
 * the span — not the control — becomes the parent's child. Pass `portal={false}`
 * only for the rare in-flow bubble; do not use that path inside containers
 * that style controls via child selectors (`.x > button`) or clip overflow.
 */
export function Tooltip({
  label,
  children,
  side = 'top',
  className,
  portal = true,
  disabled = false,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
  readonly side?: TooltipSide;
  readonly className?: string;
  /** Default true: mount the bubble on `document.body`. Pass false for in-flow. */
  readonly portal?: boolean;
  /** Keep the wrapper (and any trigger ref) but never reveal the bubble. */
  readonly disabled?: boolean;
}) {
  if (label == null || label === '') return <>{children}</>;
  if (portal) {
    return (
      <PortaledTooltip label={label} side={side} className={className} disabled={disabled}>
        {children}
      </PortaledTooltip>
    );
  }
  return (
    <InFlowTooltip label={label} side={side} className={className}>
      {children}
    </InFlowTooltip>
  );
}
