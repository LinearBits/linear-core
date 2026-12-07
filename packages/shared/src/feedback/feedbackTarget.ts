import type { FeedbackTarget } from './types';

/** Mirrors the server's target rules: a malformed target is dropped there silently. */
const TARGET_TYPE = /^[a-z][a-z0-9_-]{0,31}$/;
const MAX_TARGET_ID = 160;
const MAX_TARGET_LABEL = 200;

/**
 * The target as the server will accept it, or null. Checked on the client so a
 * reporter is never shown an "About" chip for something the server is going to
 * throw away. An over-long label is trimmed rather than rejected — it is display
 * text, not identity.
 */
export function normalizeFeedbackTarget(
  target: FeedbackTarget | null | undefined,
): FeedbackTarget | null {
  if (!target) return null;
  const type = String(target.type ?? '').trim();
  const id = String(target.id ?? '').trim();
  if (!TARGET_TYPE.test(type) || !id || id.length > MAX_TARGET_ID) return null;
  const label = String(target.label ?? '')
    .trim()
    .slice(0, MAX_TARGET_LABEL);
  return label ? { type, id, label } : { type, id };
}

/** Stable identity for comparing targets (`problem:two-sum`); '' for none. */
export function feedbackTargetKey(target: FeedbackTarget | null | undefined): string {
  return target ? `${target.type}:${target.id}` : '';
}

/** What a reporter reads on the chip: the label, else the id. */
export function feedbackTargetLabel(target: Pick<FeedbackTarget, 'id' | 'label'>): string {
  return target.label?.trim() || target.id;
}
