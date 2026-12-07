import { describe, expect, it } from 'vitest';
import { computeAnchoredPopoverPosition, samePopoverPosition } from './useAnchoredPopover';

function rect(
  partial: Partial<DOMRect> & Pick<DOMRect, 'top' | 'left' | 'width' | 'height'>,
): DOMRect {
  const top = partial.top;
  const left = partial.left;
  const width = partial.width;
  const height = partial.height;
  return {
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON() {
      return this;
    },
  };
}

describe('computeAnchoredPopoverPosition', () => {
  it('anchors above with bottom so taller content grows upward', () => {
    const short = computeAnchoredPopoverPosition({
      anchor: rect({ top: 500, left: 40, width: 280, height: 120 }),
      panelHeight: 160,
      panelWidth: 280,
      viewportWidth: 1200,
      viewportHeight: 800,
      align: 'left',
      placement: 'above',
      gap: 8,
      margin: 8,
      includeWidth: true,
    });
    const tall = computeAnchoredPopoverPosition({
      anchor: rect({ top: 500, left: 40, width: 280, height: 120 }),
      panelHeight: 320,
      panelWidth: 280,
      viewportWidth: 1200,
      viewportHeight: 800,
      align: 'left',
      placement: 'above',
      gap: 8,
      margin: 8,
      includeWidth: true,
    });

    expect(short.bottom).toBe(800 - (500 - 8));
    expect(tall.bottom).toBe(short.bottom);
    expect(short.top).toBeUndefined();
    expect(tall.maxHeight).toBe(500 - 8 - 8);
  });

  it('places below with top when preferred side is below', () => {
    const pos = computeAnchoredPopoverPosition({
      anchor: rect({ top: 40, left: 40, width: 200, height: 40 }),
      panelHeight: 180,
      panelWidth: 200,
      viewportWidth: 1000,
      viewportHeight: 700,
      align: 'left',
      placement: 'below',
      gap: 6,
      margin: 8,
      includeWidth: true,
    });

    expect(pos.top).toBe(40 + 40 + 6);
    expect(pos.bottom).toBeUndefined();
  });

  it('flips above placement down when there is no room above', () => {
    const pos = computeAnchoredPopoverPosition({
      anchor: rect({ top: 40, left: 40, width: 200, height: 40 }),
      panelHeight: 300,
      panelWidth: 200,
      viewportWidth: 1000,
      viewportHeight: 700,
      align: 'left',
      placement: 'above',
      gap: 6,
      margin: 8,
      includeWidth: false,
    });

    expect(pos.top).toBe(40 + 40 + 6);
    expect(pos.bottom).toBeUndefined();
  });
});

describe('samePopoverPosition', () => {
  it('treats equal coordinates as unchanged so repositioning can skip a render', () => {
    expect(
      samePopoverPosition({ top: 10, left: 4, width: 200 }, { top: 10, left: 4, width: 200 }),
    ).toBe(true);
    expect(samePopoverPosition(null, null)).toBe(true);
  });

  it('reports any moved edge, size or side switch', () => {
    const base = { top: 10, left: 4, width: 200, maxHeight: 300 };
    expect(samePopoverPosition(base, { ...base, left: 5 })).toBe(false);
    expect(samePopoverPosition(base, { ...base, maxHeight: 299 })).toBe(false);
    expect(samePopoverPosition(base, { bottom: 10, left: 4, width: 200, maxHeight: 300 })).toBe(
      false,
    );
    expect(samePopoverPosition(base, null)).toBe(false);
  });
});
