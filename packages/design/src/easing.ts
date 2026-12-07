/**
 * Visualization motion easing — single source for FLIP / viz transitions.
 * Prefer these over hardcoding `cubic-bezier(0.2, 0.7, 0.3, 1)`.
 * CSS consumers: `var(--viz-ease)` (defined in styles/tokens.css `:root`).
 */

export const VIZ_EASE = 'cubic-bezier(0.2, 0.7, 0.3, 1)';

/** FLIP morph transition string for inline `element.style.transition`. */
export const VIZ_FLIP_EASE = `transform 0.24s ${VIZ_EASE}`;

/** Morph duration in ms — keep in sync with VIZ_FLIP_EASE. */
export const VIZ_MORPH_MS = 240;
