import { describe, expect, it } from 'vitest';
import {
  NODE_UI_SCALE,
  NODE_W,
  vizText,
  vizPad,
  FIT_VIEW_DURATION_MS,
  MIN_VIEWPORT_HEIGHT,
  CANVAS_MARGIN,
  VIZ_EASE,
  VIZ_FLIP_EASE,
} from './tokens';

describe('design/tokens', () => {
  it('re-exports canvas, node, and viz tokens', () => {
    expect(NODE_W).toBe(400);
    expect(NODE_UI_SCALE).toBe(1.25);
    expect(FIT_VIEW_DURATION_MS).toBe(400);
    expect(MIN_VIEWPORT_HEIGHT).toBe(280);
    expect(CANVAS_MARGIN).toBe(12);
    expect(vizText.base).toContain('--node-fs');
    expect(vizPad).toContain('--node-px');
    expect(VIZ_EASE).toBe('cubic-bezier(0.2, 0.7, 0.3, 1)');
    expect(VIZ_FLIP_EASE).toContain(VIZ_EASE);
  });
});
