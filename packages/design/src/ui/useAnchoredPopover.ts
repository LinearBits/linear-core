import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

export type AnchoredPopoverAlign = 'left' | 'right' | 'center';

/**
 * Viewport coordinates for a fixed popover.
 * Prefer `bottom` for `above` placement so content growth expands upward.
 */
export type PopoverPosition = {
  top?: number;
  bottom?: number;
  left: number;
  width?: number;
  maxHeight?: number;
};

export type AnchoredPopoverPlacement = 'above' | 'below';

export function samePopoverPosition(a: PopoverPosition | null, b: PopoverPosition | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.top === b.top &&
    a.bottom === b.bottom &&
    a.left === b.left &&
    a.width === b.width &&
    a.maxHeight === b.maxHeight
  );
}

export type UseAnchoredPopoverOptions = {
  open: boolean;
  onClose: () => void;
  align?: AnchoredPopoverAlign;
  /** Preferred vertical side; flips if the panel would overflow the viewport. */
  placement?: AnchoredPopoverPlacement;
  /** Fixed panel width in px. Omit to keep CSS width and only set top/left. */
  panelWidth?: number;
  /** When true, match the anchor element's current width (overrides panelWidth). */
  matchAnchorWidth?: boolean;
  /** External trigger. When omitted, the hook owns `anchorRef`. */
  anchorRef?: RefObject<HTMLElement | null>;
  gap?: number;
  margin?: number;
  /**
   * Pointer-downs outside the anchor and panel that should not dismiss — a
   * nested popup the panel portals elsewhere.
   */
  keepOpenOn?: (target: Node) => boolean;
};

function safePanelWidth(width: number): number {
  return Number.isFinite(width) ? Math.max(180, width) : 352;
}

export type AnchoredPopoverResult = {
  /** Owned trigger ref for the positional API. Prefer your own ref when passing `anchorRef` in options. */
  anchorRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  pos: PopoverPosition | null;
  panelStyle: CSSProperties | undefined;
};

export type AnchoredPopoverLayoutInput = {
  anchor: DOMRect;
  panelHeight: number;
  panelWidth: number;
  viewportWidth: number;
  viewportHeight: number;
  align: AnchoredPopoverAlign;
  placement: AnchoredPopoverPlacement;
  gap: number;
  margin: number;
  /** When set, lock the panel width into the returned position. */
  includeWidth: boolean;
};

/** Pure layout helper — above placement anchors with `bottom` so height grows up. */
export function computeAnchoredPopoverPosition(input: AnchoredPopoverLayoutInput): PopoverPosition {
  const {
    anchor,
    panelHeight,
    panelWidth,
    viewportWidth,
    viewportHeight,
    align,
    placement,
    gap,
    margin,
    includeWidth,
  } = input;

  let left =
    align === 'right'
      ? anchor.right - panelWidth
      : align === 'center'
        ? anchor.left + anchor.width / 2 - panelWidth / 2
        : anchor.left;
  left = Math.max(margin, Math.min(left, viewportWidth - panelWidth - margin));

  const belowTop = anchor.bottom + gap;
  const aboveBottomEdge = anchor.top - gap;
  const naturalAboveTop = aboveBottomEdge - panelHeight;
  const belowFits = panelHeight <= 0 || belowTop + panelHeight <= viewportHeight - margin;
  // Use the unclamped top so a tall panel near the viewport edge flips below.
  const aboveFits = panelHeight <= 0 || naturalAboveTop >= margin;
  const placeAbove = placement === 'above' ? aboveFits || !belowFits : !belowFits && aboveFits;

  if (placeAbove) {
    const bottom = Math.max(margin, viewportHeight - aboveBottomEdge);
    const maxHeight = Math.max(120, aboveBottomEdge - margin);
    return includeWidth
      ? { bottom, left, width: panelWidth, maxHeight }
      : { bottom, left, maxHeight };
  }

  const top = Math.max(margin, Math.min(belowTop, viewportHeight - margin));
  const maxHeight = Math.max(120, viewportHeight - top - margin);
  return includeWidth ? { top, left, width: panelWidth, maxHeight } : { top, left, maxHeight };
}

/**
 * Position and dismiss handling for a trigger-anchored popover portalled to document.body.
 *
 * Call as:
 * - `useAnchoredPopover(open, onClose, align?, panelWidth?)` — owns the anchor ref
 * - `useAnchoredPopover({ open, onClose, anchorRef?, … })` — optional external anchor
 */
export function useAnchoredPopover(
  openOrOptions: boolean | UseAnchoredPopoverOptions,
  onClose?: () => void,
  align: AnchoredPopoverAlign = 'right',
  panelWidth = 352,
): AnchoredPopoverResult {
  const opts: UseAnchoredPopoverOptions =
    typeof openOrOptions === 'object'
      ? openOrOptions
      : {
          open: openOrOptions,
          onClose: onClose ?? (() => {}),
          align,
          panelWidth,
        };

  const {
    open,
    onClose: close,
    align: resolvedAlign = 'right',
    placement: resolvedPlacement = 'below',
    panelWidth: resolvedWidth,
    matchAnchorWidth = false,
    gap = 6,
    margin = 8,
  } = opts;

  const ownedAnchorRef = useRef<HTMLButtonElement>(null);
  const measureRef = (opts.anchorRef ?? ownedAnchorRef) as RefObject<HTMLElement | null>;
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PopoverPosition | null>(null);
  // Callers pass `onClose` inline, so depending on it directly would re-run the
  // positioning effect on every render and loop through its setPos.
  const closeRef = useRef(close);
  closeRef.current = close;
  const keepOpenRef = useRef(opts.keepOpenOn);
  keepOpenRef.current = opts.keepOpenOn;

  const updatePosition = useCallback(() => {
    const anchor = measureRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const panelRect = panelRef.current?.getBoundingClientRect();
    const width = matchAnchorWidth
      ? Math.min(window.innerWidth - margin * 2, Math.max(180, rect.width))
      : resolvedWidth != null
        ? Math.min(window.innerWidth * 0.9, safePanelWidth(resolvedWidth))
        : Math.min(window.innerWidth - margin * 2, panelRect?.width || anchor.offsetWidth || 256);

    const next = computeAnchoredPopoverPosition({
      anchor: rect,
      panelHeight: panelRect?.height ?? 0,
      panelWidth: width,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      align: resolvedAlign,
      placement: resolvedPlacement,
      gap,
      margin,
      includeWidth: matchAnchorWidth || resolvedWidth != null,
    });
    // Keep the old object when nothing moved so a scroll or resize tick does not re-render.
    setPos((prev) => (samePopoverPosition(prev, next) ? prev : next));
  }, [measureRef, matchAnchorWidth, resolvedAlign, resolvedPlacement, resolvedWidth, gap, margin]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    updatePosition();
    // Remeasure after paint so content-sized panels get accurate height/width.
    const raf = window.requestAnimationFrame(updatePosition);

    // A responsive layout can hide the trigger as the viewport crosses a
    // breakpoint (`lg:hidden` / `hidden lg:flex`). A hidden anchor measures as a
    // zero rect, so repositioning against it parked the still-open panel in the
    // viewport corner with no visible trigger. Close instead.
    const onResize = () => {
      const anchor = measureRef.current;
      if (anchor && anchor.getClientRects().length === 0) {
        closeRef.current();
        return;
      }
      updatePosition();
    };
    // Capture-phase scroll fires for every scroller on the page: measure at most once a frame.
    let scrollFrame = 0;
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        updatePosition();
      });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);

    return () => {
      window.cancelAnimationFrame(raf);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, updatePosition, measureRef]);

  // Callers mount the panel only once `pos` is set, so it does not exist yet when
  // the effect above runs; observe it from the render that first places it.
  const panelPlaced = pos !== null;
  useEffect(() => {
    if (!open || !panelPlaced || typeof ResizeObserver === 'undefined') return;
    const panel = panelRef.current;
    if (!panel) return;
    const resizeObserver = new ResizeObserver(() => updatePosition());
    resizeObserver.observe(panel);
    return () => resizeObserver.disconnect();
  }, [open, panelPlaced, updatePosition]);

  // A dialog's focus trap leaves Escape to a popup only while the trigger's
  // `aria-controls` names a panel on screen (useFocusTrap). Link the trigger to
  // this panel when the caller did not; a trigger that names its own keeps it.
  const generatedPanelId = useId();
  useEffect(() => {
    if (!open || !panelPlaced) return;
    const anchor = measureRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel || anchor.hasAttribute('aria-controls')) return;
    if (!panel.id) panel.id = `anchored-popover${generatedPanelId.replace(/:/g, '-')}`;
    const panelId = panel.id;
    anchor.setAttribute('aria-controls', panelId);
    return () => {
      if (anchor.getAttribute('aria-controls') === panelId) anchor.removeAttribute('aria-controls');
    };
  }, [open, panelPlaced, measureRef, generatedPanelId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (measureRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      if (keepOpenRef.current?.(t)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
    // Through closeRef like the layout effect: callers pass `onClose` inline, so
    // depending on it re-attached both document listeners on every render.
  }, [open, measureRef]);

  const panelStyle: CSSProperties | undefined = pos
    ? {
        left: pos.left,
        ...(pos.top != null ? { top: pos.top, bottom: 'auto' } : null),
        ...(pos.bottom != null ? { bottom: pos.bottom, top: 'auto' } : null),
        ...(pos.width != null ? { width: pos.width } : null),
        ...(pos.maxHeight != null ? { maxHeight: pos.maxHeight } : null),
      }
    : undefined;

  return {
    anchorRef: ownedAnchorRef as RefObject<HTMLButtonElement | null>,
    panelRef: panelRef as RefObject<HTMLDivElement | null>,
    pos,
    panelStyle,
  };
}
