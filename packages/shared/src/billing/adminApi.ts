/**
 * Admin-only billing catalog and grant writers (`/api/admin/billing/*`).
 *
 * Kept out of `./api`, which is pinned into the learner boot chunk, so learners
 * never download the console's billing code. Import this leaf from admin only.
 */
import { platformFetchStatus, type FetchResult } from '../api/client';
import type {
  AdminBillingCatalog,
  AdminBillingPlanPrice,
  BillingOffer,
  BillingPlan,
  BillingPaywall,
  BillingGrantRule,
  BillingService,
  EntitlementDef,
  BillingInterval,
  BillingPriceBook,
  AdminBillingGrant,
  AdminBillingGrantSource,
} from './types';

export async function fetchAdminBillingCatalog(): Promise<AdminBillingCatalog | null> {
  const res = await platformFetchStatus<AdminBillingCatalog>('/api/admin/billing/catalog');
  return res.ok ? res.data : null;
}

/**
 * Every admin catalog mutation returns the whole {@link FetchResult}, not a
 * bare boolean. The console prints `res.error`, so a 403 and a rejected
 * validation no longer read as the same generic "could not save".
 */
export async function upsertAdminBillingPlan(
  id: string,
  body: Partial<BillingPlan>,
): Promise<FetchResult<unknown>> {
  const {
    price_cents: _priceCents,
    price_cents_annual: _annualPriceCents,
    stripe_price_id: _stripePriceId,
    stripe_price_id_annual: _annualStripePriceId,
    trial_days: _trialDays,
    prices: _prices,
    ...metadata
  } = body;
  return platformFetchStatus(`/api/admin/billing/plans/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(metadata),
  });
}

/**
 * Upsert one purchasable cycle. The server refuses to activate a cycle with no
 * Stripe price id: an unconfigured row is deliberately unsellable.
 */
export async function upsertAdminBillingPlanPrice(
  planId: string,
  interval: BillingInterval,
  body: Partial<AdminBillingPlanPrice>,
  priceBook: BillingPriceBook = body.price_book ?? 'standard',
): Promise<FetchResult<unknown>> {
  return platformFetchStatus(
    `/api/admin/billing/plans/${encodeURIComponent(planId)}/prices/${encodeURIComponent(priceBook)}/${encodeURIComponent(interval)}`,
    { method: 'PUT', body: JSON.stringify({ ...body, price_book: priceBook }) },
  );
}

/** Stop selling a cycle. Absence of a row is what every resolver reads as "not sold". */
export async function deleteAdminBillingPlanPrice(
  planId: string,
  interval: BillingInterval,
  priceBook: BillingPriceBook = 'standard',
): Promise<FetchResult<unknown>> {
  return platformFetchStatus(
    `/api/admin/billing/plans/${encodeURIComponent(planId)}/prices/${encodeURIComponent(priceBook)}/${encodeURIComponent(interval)}`,
    { method: 'DELETE' },
  );
}

export async function upsertAdminBillingOffer(
  id: string,
  body: Partial<BillingOffer>,
): Promise<FetchResult<unknown>> {
  return platformFetchStatus(`/api/admin/billing/offers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function upsertAdminBillingEntitlement(
  key: string,
  body: Partial<EntitlementDef>,
): Promise<FetchResult<unknown>> {
  return platformFetchStatus(`/api/admin/billing/entitlements/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function upsertAdminBillingService(
  body: Partial<BillingService>,
): Promise<FetchResult<unknown>> {
  return platformFetchStatus('/api/admin/billing/services', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function createAdminGrantRule(
  body: Partial<BillingGrantRule>,
): Promise<FetchResult<unknown>> {
  return platformFetchStatus('/api/admin/billing/grant-rules', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function deleteAdminGrantRule(id: number): Promise<FetchResult<unknown>> {
  return platformFetchStatus(`/api/admin/billing/grant-rules/${id}`, {
    method: 'DELETE',
  });
}

export async function upsertAdminPaywall(
  body: Partial<BillingPaywall>,
): Promise<FetchResult<unknown>> {
  return platformFetchStatus('/api/admin/billing/paywalls', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function deleteAdminPaywall(id: number): Promise<FetchResult<unknown>> {
  return platformFetchStatus(`/api/admin/billing/paywalls/${id}`, {
    method: 'DELETE',
  });
}

/**
 * Writes one manual grant. `idempotencyKey` names the operator's intent: a
 * retry after a lost response reuses it, and the API answers with the first
 * grant (`replayed: true`) instead of writing a second grant and meter credit.
 */
export async function createAdminBillingGrant(
  body: {
    profile_id: string;
    entitlement_key?: string;
    content_ref_type?: string;
    content_ref_id?: string;
    amount?: number;
    reason?: string;
    expires_at?: string | null;
    replace?: boolean;
  },
  idempotencyKey: string,
): Promise<FetchResult<{ ok: boolean; id: string; replayed?: boolean }>> {
  return platformFetchStatus('/api/admin/billing/grants', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
  });
}

export async function fetchAdminBillingGrants(
  params: {
    state?: 'active' | 'history' | 'all';
    profile_id?: string;
    entitlement_key?: string;
    source_kind?: AdminBillingGrantSource | 'all';
    q?: string;
    start?: number;
    end?: number;
  } = {},
): Promise<FetchResult<{ rows: AdminBillingGrant[]; total: number }>> {
  const query = new URLSearchParams();
  query.set('state', params.state ?? 'active');
  query.set('source_kind', params.source_kind ?? 'admin');
  query.set('_start', String(params.start ?? 0));
  query.set('_end', String(params.end ?? 50));
  if (params.profile_id) query.set('profile_id', params.profile_id);
  if (params.entitlement_key) query.set('entitlement_key', params.entitlement_key);
  if (params.q) query.set('q', params.q);
  return platformFetchStatus(`/api/admin/billing/grants?${query.toString()}`);
}

export async function revokeAdminBillingGrant(
  id: string,
  reason: string,
): Promise<
  FetchResult<{ ok: boolean; id: string; revoked_at: string; reversed_meter_amount: number }>
> {
  return platformFetchStatus(`/api/admin/billing/grants/${encodeURIComponent(id)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

/**
 * A paywall row Content access does not own: sold separately as an offer,
 * gated by another entitlement, or (`locked`) left with no requirement. It is
 * shown read-only here and edited in Billing Catalog → Paywalls.
 */
export type AdminContentAccessRequirement = {
  kind: 'offer' | 'entitlement' | 'locked';
  id?: string;
  /** An offer row that also names an entitlement (Pro OR the offer opens it). */
  entitlement?: string;
  preview: boolean;
};

export type AdminContentAccessCourse = {
  id: string;
  title: string;
  family: string;
  group: string;
  sortOrder?: number;
  /** The course's own plan paywall (premium_content, no offer). */
  isPro: boolean;
  preview: boolean;
  requirement?: AdminContentAccessRequirement;
  totalProblems: number;
  /** Problems placed here that a free account cannot practise, for any reason. */
  proProblems: number;
};

export type AdminContentAccessPlacement = {
  itemId: string;
  courseId: string;
  courseTitle: string;
  topicId: string;
  topicTitle: string;
  /** The row that locks this placement beyond the problem's own, if any. */
  gate?: 'item' | 'topic' | 'course';
  /** The free set exempts this placement from its course paywall. */
  freeSet?: boolean;
};

export type AdminContentAccessProblem = {
  id: string;
  title: string;
  difficulty: string;
  placements: AdminContentAccessPlacement[];
  /** The problem's own plan paywall — the switch Content access edits. */
  isPro: boolean;
  requirement?: AdminContentAccessRequirement;
  /** Courses whose paywall locks one of its placements. */
  inheritedFrom?: string[];
  /** True when a signed-in free account cannot practise it. */
  effectivePro: boolean;
  /** At least one placement is in the curated free set (or a category rule). */
  freeSet?: boolean;
};

export type AdminContentAccessTotals = {
  problems: number;
  freeProblems: number;
  proProblems: number;
  courses: number;
  proCourses: number;
};

export type AdminContentAccess = {
  courses: AdminContentAccessCourse[];
  problems: AdminContentAccessProblem[];
  totals: AdminContentAccessTotals;
  freeSetActive: boolean;
};

export type AdminContentAccessUpdate = {
  courses?: { courseId: string; isPro: boolean }[];
  problems?: { problemId: string; isPro: boolean }[];
  /** Required, at most 500 characters; recorded in the audit log. */
  reason: string;
};

export type AdminContentAccessUpdateResult = {
  ok: boolean;
  changed: number;
  totals?: AdminContentAccessTotals;
};

/** Which courses and problems need Pro, with the effective state per problem. */
export async function fetchAdminContentAccess(): Promise<FetchResult<AdminContentAccess>> {
  return platformFetchStatus<AdminContentAccess>('/api/admin/learn/content-access');
}

/**
 * Sets plan paywalls on the named courses and problems in one audited
 * transaction. Only the ids sent are touched; a row that is not a plan paywall
 * answers 409 and nothing is written.
 */
export async function updateAdminContentAccess(
  req: AdminContentAccessUpdate,
): Promise<FetchResult<AdminContentAccessUpdateResult>> {
  return platformFetchStatus<AdminContentAccessUpdateResult>('/api/admin/learn/content-access', {
    method: 'PUT',
    body: JSON.stringify(req),
  });
}
