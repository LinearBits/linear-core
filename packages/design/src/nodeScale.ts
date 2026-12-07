/**
 * Node-width scale constants — pure numbers, the design leaf's single source for
 * canvas node sizing. Re-exported by the shell/canvas token modules
 * (canvasTokens, nodeTokens) for their consumers, and by design/tokens so
 * plugins can read the width without importing up into shell/canvas.
 */
export const NODE_W = 400;

/** Minimum readable width for compact canvas nodes and legacy embed surfaces. */
export const NODE_MIN_W = 320;

/** Max resize width for the problem panel. */
export const NODE_MAX_W = 600;

/** Uniform UI scale for narrow panels — typography, padding, estimates. */
export const NODE_UI_SCALE = NODE_W / NODE_MIN_W;

export function clampNodeWidth(width: number): number {
  if (!Number.isFinite(width)) return NODE_W;
  return Math.min(Math.max(Math.round(width), NODE_MIN_W), NODE_MAX_W);
}
