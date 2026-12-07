/**
 * Admin-only account, site-config and page endpoints. Kept apart from
 * usersApi (the learner boot surface) so the bundler places them in the admin
 * console's chunks instead of the learner's first-load shared chunk.
 */
import type { Profile } from './types';
import { platformAuthRequest, platformFetchStatus, requireDocument } from './client';
import { EMPTY_RESPONSE_ERROR_MESSAGE } from './request';
import type { PageCreateInput, PageRecord, PageUpdateInput, SiteConfig } from './usersApi';

/**
 * GET /api/admin/users/{id}. The suspension fields come from Go's
 * admin.adminUserDetail, not from Profile, which tags them `json:"-"`: the user
 * list and the session profile never carry them.
 */
export type AdminUserDetail = Profile & {
  admin_role?: string | undefined;
  suspended_at?: string | undefined;
  suspension_reason?: string | undefined;
  suspended_by_profile_id?: string | undefined;
};

export type AdminUserListParams = {
  start?: number;
  end?: number;
  email?: string;
  plan_id?: string;
  /** Stripe's own subscription status, stored verbatim: active | trialing | past_due | canceled, plus the manual `comp` / `none`. */
  subscription_status?: string;
  account_status?: 'active' | 'suspended';
  /** True lists staff with a console role; false lists accounts without one. */
  is_admin?: boolean;
  /** Email or display-name substring, or one exact profile id. */
  q?: string;
  /** Signup bounds, `YYYY-MM-DD` (whole UTC days, inclusive) or RFC 3339. */
  joined_after?: string;
  joined_before?: string;
  sort?: AdminUserSort;
  dir?: 'asc' | 'desc';
};

/** Server-side sort keys for the account directory. */
export type AdminUserSort = 'created_at' | 'email' | 'display_name';

export async function listAdminUsers(
  params: AdminUserListParams = {},
): Promise<{ rows: Profile[]; total: number }> {
  const qs = new URLSearchParams();
  if (params.start !== undefined) qs.set('_start', String(params.start));
  if (params.end !== undefined) qs.set('_end', String(params.end));
  if (params.email) qs.set('email', params.email);
  if (params.plan_id) qs.set('plan_id', params.plan_id);
  if (params.subscription_status) qs.set('subscription_status', params.subscription_status);
  if (params.account_status) qs.set('account_status', params.account_status);
  if (params.is_admin !== undefined) qs.set('is_admin', String(params.is_admin));
  if (params.q) qs.set('q', params.q);
  if (params.joined_after) qs.set('joined_after', params.joined_after);
  if (params.joined_before) qs.set('joined_before', params.joined_before);
  if (params.sort) qs.set('sort', params.sort);
  if (params.dir) qs.set('dir', params.dir);
  const path = `/api/admin/users${qs.toString() ? `?${qs}` : ''}`;
  const result = requireDocument(
    await platformFetchStatus<{ rows: Profile[]; total: number }>(path),
    ['rows', 'total'],
  );
  if (!result.ok) throw new Error(result.error);
  if (
    !Array.isArray(result.data.rows) ||
    !Number.isSafeInteger(result.data.total) ||
    result.data.total < 0
  ) {
    throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
  }
  return result.data;
}

export async function getAdminUser(id: string): Promise<AdminUserDetail | null> {
  const result = requireDocument(
    await platformFetchStatus<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(id)}`),
    ['id', 'admin_role', 'admin_modules'],
  );
  if (result.ok) {
    if (result.data.id !== id) throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
    return result.data;
  }
  if (result.status === 404) return null;
  throw new Error(result.error);
}

export async function patchAdminUser(id: string, body: { display_name: string }) {
  const res = await platformAuthRequest<AdminUserDetail>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    },
  );
  const saved = requireDocument(res, ['id', 'display_name', 'admin_role', 'admin_modules']);
  if (saved.ok && saved.data.id !== id) {
    return { ok: false as const, status: saved.status, error: EMPTY_RESPONSE_ERROR_MESSAGE };
  }
  return saved;
}

/** One account's learning footprint, as `GET /api/admin/users/{id}/learning` reports it. */
export type AdminUserLearningProgress = {
  available: boolean;
  attempted: number | null;
  solved: number | null;
  lastActivityAt: string | null;
  xpTotal: number | null;
  streakDays: number | null;
  activeDays30: number | null;
};

export type AdminUserLearningEnrollment = {
  courseId: string;
  status: string;
  /** 0–1 completion, or null when the server did not report one. */
  progress: number | null;
  enrolledAt: string | null;
  updatedAt: string | null;
};

export type AdminUserLearningNotification = {
  event: string;
  channel: string;
  cadence: string;
  enabled: boolean;
  timezone: string | null;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  updatedAt: string | null;
};

export type AdminUserLearningMeter = {
  meter: string;
  used: number;
  limit: number | null;
  remaining: number | null;
  period: string;
  resetsAt: string | null;
  unlimited: boolean;
};

export type AdminUserLearningMail = {
  available: boolean;
  reminders: Record<string, unknown> | null;
  drip: Record<string, unknown> | null;
  notifications: AdminUserLearningNotification[] | null;
  recentLifecycle: { kind: string; sentAt: string; status: string }[];
};

export type AdminUserLearning = {
  profileId: string;
  progress: AdminUserLearningProgress;
  enrollments: { available: boolean; items: AdminUserLearningEnrollment[] };
  reviews: { available: boolean; due: number | null; scheduled: number | null };
  /** Each count is null when its table is unavailable. */
  counts: {
    notes: number | null;
    bookmarks: number | null;
    tags: number | null;
    prepPlans: number | null;
    credentials: number | null;
    submissions: number | null;
    /** Older servers leave it out. */
    studyCanvases?: number | null;
  };
  mail: AdminUserLearningMail;
  terms: {
    available: boolean;
    version: string | null;
    acceptedAt: string | null;
    surface: string | null;
    profileVersion: string | null;
  };
  identities: {
    available: boolean;
    items: { provider: string; verified: boolean; createdAt: string; lastUsedAt: string | null }[];
  };
  referral: {
    available: boolean;
    code: string | null;
    claims: number | null;
    rewardsGranted: number | null;
  };
  usage: { available: boolean; effectivePlan: string | null; meters: AdminUserLearningMeter[] };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function recordOrNull(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function block(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : { available: false };
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/**
 * Every block is normalized so a backend that omits one — or sends null for a
 * table it does not have — reads as `available: false` instead of crashing the
 * panel. `available` is false unless the server said true.
 */
function normalizeAdminUserLearning(raw: Record<string, unknown>): AdminUserLearning {
  const progress = block(raw.progress);
  const enrollments = block(raw.enrollments);
  const reviews = block(raw.reviews);
  const counts = block(raw.counts);
  const mail = block(raw.mail);
  const terms = block(raw.terms);
  const identities = block(raw.identities);
  const referral = block(raw.referral);
  const usage = block(raw.usage);
  return {
    profileId: String(raw.profileId ?? ''),
    progress: {
      available: progress.available === true,
      attempted: numberOrNull(progress.attempted),
      solved: numberOrNull(progress.solved),
      lastActivityAt: stringOrNull(progress.lastActivityAt),
      xpTotal: numberOrNull(progress.xpTotal),
      streakDays: numberOrNull(progress.streakDays),
      activeDays30: numberOrNull(progress.activeDays30),
    },
    enrollments: {
      available: enrollments.available === true,
      items: list(enrollments.items).map((item) => ({
        courseId: String(item.courseId ?? ''),
        status: String(item.status ?? ''),
        progress: numberOrNull(item.progress),
        enrolledAt: stringOrNull(item.enrolledAt),
        updatedAt: stringOrNull(item.updatedAt),
      })),
    },
    reviews: {
      available: reviews.available === true,
      due: numberOrNull(reviews.due),
      scheduled: numberOrNull(reviews.scheduled),
    },
    counts: {
      notes: numberOrNull(counts.notes),
      bookmarks: numberOrNull(counts.bookmarks),
      tags: numberOrNull(counts.tags),
      prepPlans: numberOrNull(counts.prepPlans),
      credentials: numberOrNull(counts.credentials),
      submissions: numberOrNull(counts.submissions),
      ...('studyCanvases' in counts ? { studyCanvases: numberOrNull(counts.studyCanvases) } : {}),
    },
    mail: {
      available: mail.available === true,
      reminders: recordOrNull(mail.reminders),
      drip: recordOrNull(mail.drip),
      notifications: Array.isArray(mail.notifications)
        ? list(mail.notifications).map((item) => ({
            event: String(item.event ?? ''),
            channel: String(item.channel ?? ''),
            cadence: String(item.cadence ?? ''),
            enabled: item.enabled === true,
            timezone: stringOrNull(item.timezone),
            quietHoursStart: stringOrNull(item.quietHoursStart),
            quietHoursEnd: stringOrNull(item.quietHoursEnd),
            updatedAt: stringOrNull(item.updatedAt),
          }))
        : null,
      recentLifecycle: list(mail.recentLifecycle).map((item) => ({
        kind: String(item.kind ?? ''),
        sentAt: String(item.sentAt ?? ''),
        status: String(item.status ?? ''),
      })),
    },
    terms: {
      available: terms.available === true,
      version: stringOrNull(terms.version),
      acceptedAt: stringOrNull(terms.acceptedAt),
      surface: stringOrNull(terms.surface),
      profileVersion: stringOrNull(terms.profileVersion),
    },
    identities: {
      available: identities.available === true,
      items: list(identities.items).map((item) => ({
        provider: String(item.provider ?? ''),
        verified: item.verified === true,
        createdAt: String(item.createdAt ?? ''),
        lastUsedAt: stringOrNull(item.lastUsedAt),
      })),
    },
    referral: {
      available: referral.available === true,
      code: stringOrNull(referral.code),
      claims: numberOrNull(referral.claims),
      rewardsGranted: numberOrNull(referral.rewardsGranted),
    },
    usage: {
      available: usage.available === true,
      effectivePlan: stringOrNull(usage.effectivePlan),
      meters: list(usage.meters).map((item) => ({
        meter: String(item.meter ?? ''),
        used: numberOrNull(item.used) ?? 0,
        limit: numberOrNull(item.limit),
        remaining: numberOrNull(item.remaining),
        period: String(item.period ?? ''),
        resetsAt: stringOrNull(item.resetsAt),
        unlimited: item.unlimited === true,
      })),
    },
  };
}

/** Users view grant. Throws on any failure, like `getAdminUser`. */
export async function fetchAdminUserLearning(id: string): Promise<AdminUserLearning> {
  const result = requireDocument(
    await platformFetchStatus<Record<string, unknown>>(
      `/api/admin/users/${encodeURIComponent(id)}/learning`,
    ),
    ['profileId'],
  );
  if (!result.ok) throw new Error(result.error);
  if (result.data.profileId !== id) throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
  return normalizeAdminUserLearning(result.data);
}

export type BillingState = {
  profile_id?: string;
  plan_id: string;
  subscription_status: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  current_period_end: string | null;
  /** The recorded plan subscription is set to end (cancelled in the portal). */
  cancel_at_period_end?: boolean;
  /** Stripe's scheduled end for that subscription, if it sent one. */
  cancel_at?: string | null;
};

export async function patchAdminUserBilling(
  id: string,
  body: { plan_id: string; subscription_status: string; current_period_end?: string | null },
) {
  const res = await platformAuthRequest<BillingState>(
    `/api/admin/users/${encodeURIComponent(id)}/billing`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  const saved = requireDocument(res, [
    'profile_id',
    'plan_id',
    'subscription_status',
    'current_period_end',
  ]);
  if (saved.ok && saved.data.profile_id !== id) {
    return { ok: false as const, status: saved.status, error: EMPTY_RESPONSE_ERROR_MESSAGE };
  }
  return saved;
}

export async function clearAdminUserBilling(id: string) {
  return platformAuthRequest<null>(`/api/admin/users/${encodeURIComponent(id)}/billing/clear`, {
    method: 'POST',
  });
}

export async function getAdminSiteConfig(): Promise<SiteConfig | null> {
  const res = await platformFetchStatus<SiteConfig>('/api/admin/config/site');
  return res.ok ? res.data : null;
}

export async function putAdminSiteConfig(patch: SiteConfig) {
  return platformAuthRequest<SiteConfig>('/api/admin/config/site', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function listAdminPages(): Promise<PageRecord[]> {
  const res = requireDocument(
    await platformFetchStatus<{ rows: PageRecord[] }>('/api/admin/pages'),
    ['rows'],
  );
  if (!res.ok) throw new Error(res.error);
  if (!Array.isArray(res.data.rows)) throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
  return res.data.rows;
}

export async function getAdminPage(id: string): Promise<PageRecord | null> {
  const res = await platformFetchStatus<PageRecord>(`/api/admin/pages/${encodeURIComponent(id)}`);
  if (res.ok) return res.data;
  if (res.status === 404) return null;
  throw new Error(res.error);
}

export async function createAdminPage(body: PageCreateInput) {
  return platformAuthRequest<PageRecord>('/api/admin/pages', {
    method: 'POST',
    body: JSON.stringify({
      slug: body.slug,
      title: body.title,
      summary: body.summary ?? '',
      content: body.content,
    }),
  });
}

export async function updateAdminPage(id: string, body: PageUpdateInput) {
  if (!body.updated_at) throw new Error('updated_at is required to update a page');
  return platformAuthRequest<PageRecord>(`/api/admin/pages/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      slug: body.slug,
      title: body.title,
      summary: body.summary ?? '',
      content: body.content,
      expected_updated_at: body.updated_at,
    }),
  });
}

export async function deleteAdminPage(id: string, expectedUpdatedAt: string) {
  return platformAuthRequest<null>(`/api/admin/pages/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    body: JSON.stringify({ expected_updated_at: expectedUpdatedAt }),
  });
}

export async function publishAdminPage(id: string, expectedUpdatedAt: string) {
  return platformAuthRequest<PageRecord>(`/api/admin/pages/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    body: JSON.stringify({ expected_updated_at: expectedUpdatedAt }),
  });
}

export async function unpublishAdminPage(id: string, expectedUpdatedAt: string) {
  return platformAuthRequest<PageRecord>(`/api/admin/pages/${encodeURIComponent(id)}/unpublish`, {
    method: 'POST',
    body: JSON.stringify({ expected_updated_at: expectedUpdatedAt }),
  });
}
