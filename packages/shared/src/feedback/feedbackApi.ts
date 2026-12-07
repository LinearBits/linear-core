import { apiServerHttpBase } from '../api/config';
import {
  platformAuthRequest,
  platformFetchStatus,
  requireDocument,
  type FetchResult,
} from '../api/client';
import { EMPTY_RESPONSE_ERROR_MESSAGE } from '../api/request';
import { replyAttemptKey, settleReplyAttempt } from './replyAttemptKey';
import type {
  FeedbackReply,
  FeedbackRecord,
  FeedbackSubmitInput,
  FeedbackSubmitResult,
} from './types';

/** POST /api/feedback — public capture (anonymous allowed, tightly rate-limited). */
export async function submitFeedback(
  input: FeedbackSubmitInput,
): Promise<FetchResult<FeedbackSubmitResult>> {
  return platformFetchStatus<FeedbackSubmitResult>('/api/feedback', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/feedback/mine — a signed-in reporter's own submissions. */
export async function listMyFeedback(): Promise<FetchResult<{ rows: FeedbackRecord[] }>> {
  const res = requireDocument(
    await platformFetchStatus<{ rows: FeedbackRecord[] }>('/api/feedback/mine'),
    ['rows'],
  );
  if (!res.ok) return res;
  if (!Array.isArray(res.data.rows)) {
    return { ok: false, status: res.status, error: EMPTY_RESPONSE_ERROR_MESSAGE };
  }
  return res;
}

/**
 * POST /api/feedback/{id}/reply — the reporter's own follow-up on their ticket.
 * Sending the same message again before it is confirmed reuses its
 * Idempotency-Key, so a double submit or a retry stores it once.
 */
export async function replyToMyFeedback(id: string, body: string) {
  const res = await platformAuthRequest<FeedbackReply>(
    `/api/feedback/${encodeURIComponent(id)}/reply`,
    {
      method: 'POST',
      headers: { 'Idempotency-Key': replyAttemptKey('reporter', id, body) },
      body: JSON.stringify({ body }),
    },
  );
  if (res.ok) settleReplyAttempt('reporter', id, body);
  return res;
}

/**
 * POST /api/feedback/{id}/rating — the reporter's 1-5 verdict on how a closed
 * ticket was handled. Accepted only on their own ticket once it is resolved,
 * declined or merged (404 otherwise); rating again overwrites. Answers with the
 * updated record.
 */
export async function rateMyFeedback(id: string, score: number, comment = '') {
  const trimmed = comment.trim();
  return platformAuthRequest<FeedbackRecord>(`/api/feedback/${encodeURIComponent(id)}/rating`, {
    method: 'POST',
    body: JSON.stringify(trimmed ? { score, comment: trimmed } : { score }),
  });
}

/**
 * The reporter's own capture. Same cookie auth; the server answers 404 — not 403
 * — for a report that is not theirs, so this URL is safe to build for any id the
 * client already holds.
 */
export function feedbackScreenshotUrl(id: string): string {
  return `${apiServerHttpBase()}/api/feedback/${encodeURIComponent(id)}/screenshot`;
}
