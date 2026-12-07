/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Tooltip, viewportNudge } from './Tooltip';

describe('Tooltip', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the in-flow bubble as a hidden descendant when portal is off', () => {
    render(
      <Tooltip portal={false} label="Hint">
        <button type="button">Go</button>
      </Tooltip>,
    );
    const bubble = screen.getByRole('tooltip', { hidden: true });
    expect(bubble.textContent).toBe('Hint');
    expect(bubble.classList.contains('design-tooltip__bubble--portal')).toBe(false);
    expect(
      screen.getByRole('button', { name: 'Go' }).closest('.design-tooltip')?.contains(bubble),
    ).toBe(true);
  });

  it('portals the bubble onto document.body after the reveal delay', () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Next: Trees (→)">
        <button type="button">Next</button>
      </Tooltip>,
    );
    expect(document.body.querySelector('.design-tooltip__bubble--portal')).toBeNull();
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Next' }).closest('.design-tooltip')!);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const bubble = document.body.querySelector('.design-tooltip__bubble--portal');
    expect(bubble?.textContent).toBe('Next: Trees (→)');
    expect(bubble?.parentElement).toBe(document.body);
    expect(bubble?.getAttribute('aria-hidden')).toBe('true');
  });

  it('dismisses an open bubble on Escape', () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Hint">
        <button type="button">Go</button>
      </Tooltip>,
    );
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Go' }).closest('.design-tooltip')!);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(document.body.querySelector('.design-tooltip__bubble--portal')).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.body.querySelector('.design-tooltip__bubble--portal')).toBeNull();
  });

  it('keeps the trigger wrapped but never reveals while disabled', () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Orbit" disabled>
        <button type="button">Open</button>
      </Tooltip>,
    );
    const wrap = screen.getByRole('button', { name: 'Open' }).closest('.design-tooltip');
    expect(wrap).not.toBeNull();
    fireEvent.mouseEnter(wrap!);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(document.body.querySelector('.design-tooltip__bubble--portal')).toBeNull();
  });
});

describe('viewportNudge', () => {
  it('pulls a bubble that spills past an edge back inside the window', () => {
    expect(viewportNudge({ left: -40, top: 100, width: 160, height: 24 }, 800, 600)).toEqual({
      x: 48,
      y: 0,
    });
    expect(viewportNudge({ left: 700, top: -10, width: 160, height: 24 }, 800, 600)).toEqual({
      x: -68,
      y: 18,
    });
    expect(viewportNudge({ left: 100, top: 100, width: 160, height: 24 }, 800, 600)).toEqual({
      x: 0,
      y: 0,
    });
  });
});
