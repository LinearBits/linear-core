/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announce } from './announce';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const region = (politeness: string) =>
  document.querySelector<HTMLElement>(`[data-announcer="${politeness}"]`);

describe('announce', () => {
  it('waits for a new region to settle, then refills it quickly to repeat', () => {
    announce('3 rows ticked');
    const live = region('polite');
    expect(live?.getAttribute('aria-live')).toBe('polite');
    expect(live?.getAttribute('aria-atomic')).toBe('true');
    expect(live?.style.position).toBe('absolute');
    expect(live?.textContent).toBe('');
    vi.advanceTimersByTime(149);
    expect(live?.textContent).toBe('');
    vi.advanceTimersByTime(1);
    expect(live?.textContent).toBe('3 rows ticked');

    announce('3 rows ticked');
    expect(live?.textContent).toBe('');
    vi.advanceTimersByTime(49);
    expect(live?.textContent).toBe('');
    vi.advanceTimersByTime(1);
    expect(live?.textContent).toBe('3 rows ticked');
    expect(document.querySelectorAll('[data-announcer="polite"]')).toHaveLength(1);
  });

  it('keeps assertive messages apart, ignores blank ones, and keeps only the latest', () => {
    announce('   ');
    expect(region('polite')).toBeNull();
    announce('Saving failed', 'assertive');
    vi.advanceTimersByTime(100);
    announce('Saving failed twice', 'assertive');
    vi.advanceTimersByTime(49);
    expect(region('assertive')?.textContent).toBe('');
    vi.advanceTimersByTime(1);
    expect(region('assertive')?.textContent).toBe('Saving failed twice');
    expect(region('assertive')?.getAttribute('aria-live')).toBe('assertive');
  });

  it('joins a merged message to the one still waiting, and replaces otherwise', () => {
    announce('Could not load coupons.', 'polite', { merge: true });
    vi.advanceTimersByTime(20);
    announce('Could not load redemptions.', 'polite', { merge: true });
    vi.advanceTimersByTime(129);
    expect(region('polite')?.textContent).toBe('');
    vi.advanceTimersByTime(1);
    expect(region('polite')?.textContent).toBe(
      'Could not load coupons. Could not load redemptions.',
    );

    announce('Could not load the tills.', 'polite', { merge: true });
    announce('Could not load the tills.', 'polite', { merge: true });
    vi.advanceTimersByTime(50);
    expect(region('polite')?.textContent).toBe('Could not load the tills.');

    announce('Filters applied');
    announce('3 rows ticked');
    vi.advanceTimersByTime(50);
    expect(region('polite')?.textContent).toBe('3 rows ticked');

    announce('2 rows ticked');
    announce('Could not load the counts.', 'polite', { merge: true });
    announce('Filters cleared');
    vi.advanceTimersByTime(50);
    expect(region('polite')?.textContent).toBe('Filters cleared');
  });

  it('recreates its region after the page body is replaced, and lets it settle again', () => {
    announce('First');
    vi.advanceTimersByTime(150);
    document.body.innerHTML = '';
    announce('Second');
    vi.advanceTimersByTime(50);
    expect(region('polite')?.textContent).toBe('');
    vi.advanceTimersByTime(100);
    expect(region('polite')?.textContent).toBe('Second');
  });
});
