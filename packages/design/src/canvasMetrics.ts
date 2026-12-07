/**
 * Canvas viewport metrics — pure numbers in the design leaf. Re-exported by
 * shell/canvas/canvasTokens for its consumers and aggregated by design/tokens.
 */

/** fitView animation duration (ms). */
export const FIT_VIEW_DURATION_MS = 400;

/** Minimum usable viewport height for board / viz layout. */
export const MIN_VIEWPORT_HEIGHT = 280;

/** Outer canvas inset — fixed for readability at any node scale. */
export const CANVAS_MARGIN = 12;

/** Tailwind class shared by all canvas port handles — Strudel BaseHandle (15px). */
export const HANDLE_DOT_CLASS =
  'handle-dot canvas-handle-dot !z-[1] !h-[15px] !w-[15px] !min-w-0 !rounded-full !border !border-edge !bg-secondary';

/** NodeResizer corner grips — small rounded squares; colour comes from `.node-resize-handle`. */
export const RESIZE_HANDLE_CLASS =
  'node-resize-handle !h-2 !w-2 !rounded-[3px] !border-[1.5px] !bg-panel';

/** NodeResizer edge strips. */
export const RESIZE_LINE_CLASS = 'node-resize-line';
