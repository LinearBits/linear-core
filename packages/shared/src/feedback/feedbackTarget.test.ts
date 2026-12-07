import { describe, expect, it } from 'vitest';
import { feedbackTargetKey, feedbackTargetLabel, normalizeFeedbackTarget } from './feedbackTarget';

describe('normalizeFeedbackTarget', () => {
  it('keeps a well-formed target and trims its parts', () => {
    expect(
      normalizeFeedbackTarget({ type: 'problem', id: ' two-sum ', label: ' Two Sum ' }),
    ).toEqual({
      type: 'problem',
      id: 'two-sum',
      label: 'Two Sum',
    });
  });

  it('drops what the server would drop', () => {
    expect(normalizeFeedbackTarget(undefined)).toBeNull();
    expect(normalizeFeedbackTarget({ type: 'Problem', id: 'x' })).toBeNull();
    expect(normalizeFeedbackTarget({ type: '9lesson', id: 'x' })).toBeNull();
    expect(normalizeFeedbackTarget({ type: 'a'.repeat(33), id: 'x' })).toBeNull();
    expect(normalizeFeedbackTarget({ type: 'lesson', id: '' })).toBeNull();
    expect(normalizeFeedbackTarget({ type: 'lesson', id: 'x'.repeat(161) })).toBeNull();
  });

  it('trims an over-long label instead of losing the target', () => {
    const out = normalizeFeedbackTarget({ type: 'article', id: 'a', label: 'L'.repeat(250) });
    expect(out?.label).toHaveLength(200);
    expect(normalizeFeedbackTarget({ type: 'article', id: 'a', label: '  ' })).toEqual({
      type: 'article',
      id: 'a',
    });
  });

  it('keys and labels targets', () => {
    expect(feedbackTargetKey({ type: 'lesson', id: 'l1' })).toBe('lesson:l1');
    expect(feedbackTargetKey(null)).toBe('');
    expect(feedbackTargetLabel({ id: 'l1', label: '' })).toBe('l1');
    expect(feedbackTargetLabel({ id: 'l1', label: 'Intro' })).toBe('Intro');
  });
});
