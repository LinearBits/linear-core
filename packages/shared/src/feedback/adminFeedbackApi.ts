/**
 * Admin-only feedback triage endpoints (`/api/admin/feedback/*`). Kept apart from
 * the reporter's `./feedbackApi` so learner bundles never carry console code.
 */
import { apiServerHttpBase } from '../api/config';
import { platformAuthRequest, platformFetchStatus } from '../api/client';
import { EMPTY_RESPONSE_ERROR_MESSAGE, requestAbortScope } from '../api/request';
import { replyAttemptKey, settleReplyAttempt } from './replyAttemptKey';
import type {
  FeedbackReply,
  AdminFeedbackBulkResult,
  AdminFeedbackListParams,
  AdminFeedbackPatch,
  AdminFeedbackRecord,
  AdminFeedbackStats,
  FeedbackActivity,
  FeedbackAssignee,
  FeedbackSavedReply,
  FeedbackTagCount,
} from './types';

/** Inbox order; the server allow-lists these and falls back to newest. */
export type AdminFeedbackSort = 'newest' | 'oldest' | 'priority' | 'activity';
export const ADMIN_FEEDBACK_SORTS: readonly AdminFeedbackSort[] = [
  'newest',
  'oldest',
  'priority',
  'activity',
];

/**
 * The inbox query: the shared filter params plus the SLA quick filter and the
 * sort. `overdue` is an open report waiting on staff (the reporter spoke last,
 * or nobody has replied) for longer than {@link FEEDBACK_OVERDUE_HOURS},
 * clocked from the reporter's latest message. A ticket where staff replied last
 * is waiting on the customer and is never overdue.
 */
export type AdminFeedbackInboxParams = AdminFeedbackListParams & {
  overdue?: boolean;
  sort?: AdminFeedbackSort;
  /** The Closed view: resolved, declined and duplicate only (the `unresolved` mirror). */
  closed?: boolean;
};

/** A whole-inbox export is one streamed body; the default request deadline cuts large ones off. */
const CSV_EXPORT_TIMEOUT_MS = 60_000;

/** The support SLA the server's `overdue` flag and filter use (Go OverdueAfter). */
export const FEEDBACK_OVERDUE_HOURS = 48;

/** The list fields the inbox's SLA badge reads; operator-only, absent on old APIs. */
export type AdminFeedbackSlaFields = {
  overdue?: boolean;
  lastReplyAt?: string;
};

export function isFeedbackOverdue(record: AdminFeedbackRecord): boolean {
  return (record as AdminFeedbackRecord & AdminFeedbackSlaFields).overdue === true;
}

function operatorTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

export function adminFeedbackQuery(params: AdminFeedbackInboxParams): string {
  const qs = new URLSearchParams();
  if (params.start !== undefined) qs.set('_start', String(params.start));
  if (params.end !== undefined) qs.set('_end', String(params.end));
  if (params.status) qs.set('status', params.status);
  if (params.kind) qs.set('kind', params.kind);
  if (params.app) qs.set('app', params.app);
  if (params.priority) qs.set('priority', params.priority);
  if (params.q) qs.set('q', params.q);
  if (params.unresolved) qs.set('unresolved', 'true');
  if (params.closed) qs.set('closed', 'true');
  if (params.awaiting) qs.set('awaiting', 'true');
  // Tri-state: absent means both queues, so an explicit `false` must still be
  // sent rather than falling through the truthiness check above.
  if (params.internal !== undefined) qs.set('internal', params.internal ? 'true' : 'false');
  if (params.assignee) qs.set('assignee', params.assignee);
  if (params.tag) qs.set('tag', params.tag);
  if (params.target) qs.set('target', params.target);
  if (params.since) qs.set('since', params.since);
  if (params.until) qs.set('until', params.until);
  if (params.since || params.until) {
    // Without a zone the server reads since/until as UTC days.
    const tz = operatorTimeZone();
    if (tz) qs.set('tz', tz);
  }
  if (params.overdue) qs.set('overdue', 'true');
  if (params.sort && params.sort !== 'newest') qs.set('sort', params.sort);
  return qs.toString();
}

/**
 * GET /api/admin/feedback — the triage inbox. The total comes from the
 * X-Total-Count header so paging survives a short final page.
 */
export async function listAdminFeedback(
  params: AdminFeedbackInboxParams = {},
): Promise<{ rows: AdminFeedbackRecord[]; total: number }> {
  const qs = adminFeedbackQuery(params);
  const path = `/api/admin/feedback${qs ? `?${qs}` : ''}`;
  let res: Response;
  let text: string;
  const abortScope = requestAbortScope(null);
  try {
    res = await fetch(`${apiServerHttpBase()}${path}`, {
      credentials: 'include',
      signal: abortScope.signal,
    });
    text = await res.text();
  } catch {
    // fetch rejects with a TypeError ("Failed to fetch"), which is an Error, so
    // the old single catch rethrew it raw and this message was unreachable.
    throw new Error('Network error — check your connection');
  } finally {
    abortScope.cleanup();
  }
  let body: { rows?: AdminFeedbackRecord[]; total?: number; error?: string } = {};
  if (text) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      // A proxy's HTML 502 or Go's plain-text 404 is a failed request, not an empty one.
      throw new Error(res.ok ? EMPTY_RESPONSE_ERROR_MESSAGE : `Request failed (${res.status})`);
    }
    // A literal `null` body parsed fine and then crashed on `body.error`.
    if (parsed && typeof parsed === 'object') body = parsed as typeof body;
  }
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  if (!Array.isArray(body.rows)) throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
  const header = res.headers.get('X-Total-Count');
  const total = Number(header ?? body.total ?? body.rows.length);
  return { rows: body.rows, total: Number.isFinite(total) ? total : 0 };
}

export async function getAdminFeedback(id: string): Promise<AdminFeedbackRecord | null> {
  const res = await platformFetchStatus<AdminFeedbackRecord>(
    `/api/admin/feedback/${encodeURIComponent(id)}`,
  );
  return res.ok ? res.data : null;
}

export async function patchAdminFeedback(id: string, patch: AdminFeedbackPatch) {
  return platformAuthRequest<AdminFeedbackRecord>(`/api/admin/feedback/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteAdminFeedback(id: string) {
  return platformAuthRequest<null>(`/api/admin/feedback/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/**
 * POST /api/admin/feedback/{id}/reply — answer a reporter. The server stores
 * the reply and emails it when the reporter is reachable (a signed-in account,
 * or an anonymous reporter who consented to follow-up).
 */
export async function replyToAdminFeedback(id: string, body: string) {
  // The same message sent again before it is confirmed reuses its key, so a
  // double click or a retry emails the reporter once.
  const res = await platformAuthRequest<FeedbackReply>(
    `/api/admin/feedback/${encodeURIComponent(id)}/reply`,
    {
      method: 'POST',
      headers: { 'Idempotency-Key': replyAttemptKey('operator', id, body) },
      body: JSON.stringify({ body }),
    },
  );
  if (res.ok) settleReplyAttempt('operator', id, body);
  return res;
}

/** Operator-facing URL for a report's attached capture. Auth rides the session cookie. */
export function adminFeedbackScreenshotUrl(id: string): string {
  return `${apiServerHttpBase()}/api/admin/feedback/${encodeURIComponent(id)}/screenshot`;
}

export async function fetchAdminFeedbackStats(): Promise<AdminFeedbackStats | null> {
  const res = await platformFetchStatus<AdminFeedbackStats>('/api/admin/feedback/stats');
  return res.ok ? res.data : null;
}

/**
 * GET /api/admin/feedback/assignees — the operators who can own a report.
 *
 * Readable by any feedback operator, unlike the owner-only access grid, which
 * is why the triage panel can offer a real picker rather than "assign to me".
 */
export async function listFeedbackAssignees(): Promise<FeedbackAssignee[]> {
  const res = await platformFetchStatus<{ rows: FeedbackAssignee[] }>(
    '/api/admin/feedback/assignees',
  );
  return res.ok ? (res.data.rows ?? []) : [];
}

function feedbackPath(id: string, suffix = ''): string {
  return `/api/admin/feedback/${encodeURIComponent(id)}${suffix}`;
}

/** GET /api/admin/feedback/tags — every tag in use, busiest first. */
export async function listFeedbackTags(): Promise<FeedbackTagCount[]> {
  const res = await platformFetchStatus<{ rows: FeedbackTagCount[] }>('/api/admin/feedback/tags');
  return res.ok ? (res.data.rows ?? []) : [];
}

/** The CSV export URL for the inbox's filters. Paging is dropped: an export is the whole match. */
export function adminFeedbackExportUrl(params: AdminFeedbackInboxParams = {}): string {
  const filters = { ...params };
  delete filters.start;
  delete filters.end;
  const qs = adminFeedbackQuery(filters);
  return `${apiServerHttpBase()}/api/admin/feedback/export.csv${qs ? `?${qs}` : ''}`;
}

/**
 * GET /api/admin/feedback/export.csv — fetched rather than navigated to, so a
 * 403 or 500 surfaces as an error instead of a browser page full of JSON.
 */
export async function fetchAdminFeedbackCsv(
  params: AdminFeedbackInboxParams = {},
): Promise<{ ok: true; blob: Blob; filename: string } | { ok: false; error: string }> {
  const abortScope = requestAbortScope(null, CSV_EXPORT_TIMEOUT_MS);
  try {
    const res = await fetch(adminFeedbackExportUrl(params), {
      credentials: 'include',
      signal: abortScope.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      let error = `Export failed (${res.status})`;
      try {
        error = (JSON.parse(text) as { error?: string }).error ?? error;
      } catch {
        // Non-JSON error body: keep the status line.
      }
      return { ok: false, error };
    }
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'feedback.csv';
    return { ok: true, blob: await res.blob(), filename };
  } catch {
    return { ok: false, error: 'Network error — check your connection' };
  } finally {
    abortScope.cleanup();
  }
}

/** POST /api/admin/feedback/bulk — one patch over up to 100 reports, reported row by row. */
export async function bulkPatchAdminFeedback(ids: readonly string[], patch: AdminFeedbackPatch) {
  return platformAuthRequest<AdminFeedbackBulkResult>('/api/admin/feedback/bulk', {
    method: 'POST',
    body: JSON.stringify({ ids, patch }),
  });
}

/** POST /api/admin/feedback/{id}/merge — `into` is a report id or a reference like FB-ABC234. */
export async function mergeAdminFeedback(id: string, into: string, notifyReporter = false) {
  return platformAuthRequest<AdminFeedbackRecord>(feedbackPath(id, '/merge'), {
    method: 'POST',
    body: JSON.stringify({ into, notifyReporter }),
  });
}

export async function listFeedbackDuplicates(id: string) {
  return platformFetchStatus<{ rows: AdminFeedbackRecord[] }>(feedbackPath(id, '/duplicates'));
}

/** GET /api/admin/feedback/{id}/activity — oldest first. */
export async function listFeedbackActivity(id: string) {
  return platformFetchStatus<{ rows: FeedbackActivity[] }>(feedbackPath(id, '/activity'));
}

export async function listFeedbackSavedReplies() {
  return platformFetchStatus<{ rows: FeedbackSavedReply[] }>('/api/admin/feedback/saved-replies');
}

/** Creates a saved reply, or updates one when `id` is given. */
export async function saveFeedbackSavedReply(input: { id?: string; title: string; body: string }) {
  const path = input.id
    ? `/api/admin/feedback/saved-replies/${encodeURIComponent(input.id)}`
    : '/api/admin/feedback/saved-replies';
  return platformAuthRequest<FeedbackSavedReply>(path, {
    method: input.id ? 'PATCH' : 'POST',
    body: JSON.stringify({ title: input.title, body: input.body }),
  });
}

export async function deleteFeedbackSavedReply(id: string) {
  return platformAuthRequest<null>(`/api/admin/feedback/saved-replies/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/** Fire-and-forget use counter; a failure only costs the picker its ordering. */
export function markFeedbackSavedReplyUsed(id: string): void {
  void platformAuthRequest<null>(
    `/api/admin/feedback/saved-replies/${encodeURIComponent(id)}/use`,
    { method: 'POST' },
  ).catch(() => undefined);
}
