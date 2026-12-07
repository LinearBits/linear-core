import { describe, expect, it } from 'vitest';
import { escapeRegExp } from './escapeRegExp';

describe('escapeRegExp', () => {
  it('escapes regex syntax characters cleanly including unicode-flag safety', () => {
    const specials = '^$.*+?()[]{}|\\/';
    const escaped = escapeRegExp(specials);
    expect(new RegExp(`^${escaped}$`).test(specials)).toBe(true);
    expect(new RegExp(`^${escaped}$`, 'u').test(specials)).toBe(true);
    expect(escapeRegExp('C++ (v2) [draft]')).toBe('C\\+\\+ \\(v2\\) \\[draft\\]');
  });
});
