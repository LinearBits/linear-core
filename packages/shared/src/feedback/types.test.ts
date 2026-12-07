import { describe, expect, it } from 'vitest';
import { FEEDBACK_KINDS, feedbackKindLabel, type FeedbackKind } from './types';

describe('feedback kinds', () => {
  it('mirrors the product_feedback kind CHECK after migration 290', () => {
    const expected: readonly FeedbackKind[] = [
      'bug',
      'idea',
      'improvement',
      'praise',
      'question',
      'refund',
      'other',
    ];
    expect([...FEEDBACK_KINDS]).toEqual(expected);
  });

  it('labels a refund as a request, not an opinion', () => {
    expect(feedbackKindLabel('refund')).toBe('Refund request');
    expect(feedbackKindLabel('nope')).toBe('nope');
  });
});
