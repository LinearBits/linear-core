import { afterEach, describe, expect, it, vi } from 'vitest';
import { relativeTime } from './relativeTime';

const NOW = new Date('2026-09-09T12:00:00.000Z').getTime();
const agoIso = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('relativeTime', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function at(now: number) {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  }

  it('returns an empty string for an unparseable timestamp', () => {
    at(NOW);
    expect(relativeTime('not a date')).toBe('');
    expect(relativeTime(null)).toBe('');
    expect(relativeTime(undefined)).toBe('');
    expect(relativeTime('')).toBe('');
    expect(relativeTime('   ')).toBe('');
  });

  it('treats a future timestamp as just now rather than an "ago" bucket', () => {
    // Clock skew and scheduled items produce these; without the guard the
    // negative seconds fell through and rendered as "-1m ago".
    at(NOW);
    expect(relativeTime(new Date(NOW + 5 * MIN).toISOString())).toBe('just now');
  });

  it('floors minutes instead of rounding them', () => {
    // The bug this replaced: 59.5 minutes rounded to 60 and rendered "60m ago"
    // from the `mins < 60` branch, a value that branch can never legitimately show.
    at(NOW);
    expect(relativeTime(agoIso(59.5 * MIN))).toBe('59m ago');
  });

  it('floors hours instead of rounding them', () => {
    // And 23.5 hours rounded to 24, escaping the hour bucket as "1d ago".
    at(NOW);
    expect(relativeTime(agoIso(23.5 * HOUR))).toBe('23h ago');
  });

  it('walks the buckets', () => {
    at(NOW);
    expect(relativeTime(agoIso(30_000))).toBe('just now');
    expect(relativeTime(agoIso(5 * MIN))).toBe('5m ago');
    expect(relativeTime(agoIso(3 * HOUR))).toBe('3h ago');
    expect(relativeTime(agoIso(4 * DAY))).toBe('4d ago');
  });
});
