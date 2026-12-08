import type {
  BillingMe,
  BillingPlan,
  EntitlementKey,
  FeatureKey,
  MeterSnapshot,
  PlanId,
} from './types';

/**
 * Local Vite-only unlock for paid entitlements. Requires
 * `VITE_BILLING_DEV_UNLOCK=1` and never arms in production builds
 * (`import.meta.env.DEV` is false there even if the Vite var was set at build).
 */
export function billingDevUnlock(): boolean {
  // Plain member accesses: optional-chaining `import.meta.env?.X` defeats
  // Vite's define replacement and inlines the whole build-machine env object
  // into the chunk. The try/catch covers non-Vite contexts where env is
  // undefined.
  try {
    if (!import.meta.env.DEV) return false;
    const raw = String(import.meta.env.VITE_BILLING_DEV_UNLOCK ?? '')
      .trim()
      .toLowerCase();
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

/**
 * True when this tab has a billing payload slot that has not been filled.
 * A missing `me` field is not unread: callers that never loaded billing omit it.
 */
export function planPayloadUnread(entitlements: object | null | undefined): boolean {
  if (entitlements == null || !('me' in entitlements)) return false;
  const payload = entitlements as { me?: unknown; meError?: boolean; meHidden?: boolean };
  return payload.me == null && payload.meError !== true && payload.meHidden !== true;
}

export function normalizePlanId(planId: string | null | undefined): PlanId {
  if (planId === 'pro') return 'pro';
  if (planId === 'starter') return 'starter';
  if (planId === 'free' || !planId) return 'free';
  switch (planId.trim().toLowerCase()) {
    case 'starter':
      return 'starter';
    case 'pro':
      return 'pro';
    default:
      return 'free';
  }
}

/**
 * Whether `periodEnd` is still in the future. `null` means the deadline is
 * unknown (missing or unparseable), which is not the same as expired.
 *
 * Matches entitlement.EffectivePlanIDAt: `periodEnd.After(now)` is strict, so
 * an instant that has already arrived counts as closed.
 */
function periodStillOpen(periodEnd: string | null | undefined, now = Date.now()): boolean | null {
  if (periodEnd == null || periodEnd.trim() === '') return null;
  const at = Date.parse(periodEnd);
  if (Number.isNaN(at)) return null;
  return at > now;
}

/**
 * The plan a profile pair is allowed to use before `/api/billing/me` answers.
 *
 * Keep this identical to entitlement.EffectivePlanIDAt. Active and trialing
 * renewals ignore the period end. A comp with no deadline is indefinite; an
 * expired one is free. Past-due and unpaid keep the plan only while the period
 * Stripe is still collecting for has not ended — a missing deadline is free,
 * because an unbounded grace never revokes.
 */
export function effectivePlanId(
  planId: string | null | undefined,
  subscriptionStatus: string | null | undefined,
  periodEnd?: string | null,
): PlanId {
  const plan = normalizePlanId(planId);
  if (plan === 'free') return 'free';
  const status = (subscriptionStatus ?? '').trim().toLowerCase();
  if (status === 'active' || status === 'trialing') return plan;
  const open = periodStillOpen(periodEnd);
  if (status === 'comp') return open === false ? 'free' : plan;
  if ((status === 'past_due' || status === 'unpaid') && open === true) return plan;
  return 'free';
}

export function entitlementsFor(
  planId: PlanId,
  catalog?: BillingPlan[],
): Partial<Record<EntitlementKey, boolean>> {
  const features = catalog?.find((p) => p.id === planId)?.features ?? [];
  const out: Partial<Record<EntitlementKey, boolean>> = {};
  for (const f of features) out[f] = true;
  return out;
}

export function planHasFeature(
  planId: PlanId,
  feature: EntitlementKey | FeatureKey,
  catalog?: BillingPlan[],
): boolean {
  if (!catalog) return false;
  for (let i = 0; i < catalog.length; i++) {
    const plan = catalog[i]!;
    if (plan.id === planId) {
      return plan.features ? plan.features.includes(feature) : false;
    }
  }
  return false;
}

/**
 * The plan actually in force, preferring the server's `effective_plan_id`.
 *
 * Comped and grandfathered accounts carry an effective plan the raw
 * `plan_id`/`subscription_status` pair does not imply, so deriving access from
 * those two alone denies features the account is entitled to (and the reverse
 * once a plan is downgraded server-side).
 */
export function resolveEffectivePlanId(
  planId: string | null | undefined,
  subscriptionStatus: string | null | undefined,
  me?: BillingMe | null,
  periodEnd?: string | null,
): PlanId {
  if (me?.effective_plan_id) return normalizePlanId(me.effective_plan_id);
  return effectivePlanId(planId, subscriptionStatus, me?.current_period_end ?? periodEnd);
}

export function hasFeature(
  planId: string | null | undefined,
  subscriptionStatus: string | null | undefined,
  feature: EntitlementKey | FeatureKey,
  isAdmin = false,
  catalog?: BillingPlan[],
  me?: BillingMe | null,
  periodEnd?: string | null,
): boolean {
  if (billingDevUnlock() || isAdmin) return true;
  // Only honor flags when the key is present — empty `{}` must fall through to plan entitlements.
  if (me?.flags && Object.prototype.hasOwnProperty.call(me.flags, feature)) {
    return !!me.flags[feature];
  }
  return planHasFeature(
    resolveEffectivePlanId(planId, subscriptionStatus, me, periodEnd),
    feature,
    catalog,
  );
}

export function minPlanForFeature(
  feature: EntitlementKey | FeatureKey,
  catalog?: BillingPlan[],
): PlanId {
  for (const plan of catalog ?? []) {
    if (plan.features?.includes(feature)) return normalizePlanId(plan.id);
  }
  return 'pro';
}

export function planDisplayName(planId: PlanId, catalog?: BillingPlan[]): string {
  return catalog?.find((p) => p.id === planId)?.name ?? String(planId);
}

function ownFiniteNumber(record: Record<string, number> | null | undefined, key: string): number {
  if (!record || !Object.prototype.hasOwnProperty.call(record, key)) return 0;
  const val = record[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

export function meterFromMe(me: BillingMe | null | undefined, key: string): MeterSnapshot {
  const limit = ownFiniteNumber(me?.limits, key);
  const unlimited = limit < 0;
  // A balance the server failed to read is absent from `balances`, and reading
  // that absence as 0 reported "quota exhausted" for a database blip. Report it
  // as unknown instead and let the server refuse the spend if there is one.
  const unknown = !unlimited && (me == null || (me.unavailable_balances?.includes(key) ?? false));
  const balance = ownFiniteNumber(me?.balances, key);
  const used = unlimited || unknown ? 0 : Math.max(0, limit - balance);
  return {
    key,
    balance,
    limit,
    used,
    exhausted: !unlimited && !unknown && balance <= 0,
    unlimited,
    ...(unknown ? { unknown: true } : {}),
  };
}

export function contentKey(refType: string, refId: string): string {
  return `${refType}:${refId}`;
}

/**
 * Validate an external billing URL (receipts, hosted invoices, checkout redirects)
 * so only HTTPS or local loopback HTTP URLs can be rendered or navigated to.
 */
export function safeExternalBillingUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Judged as the browser resolves it: URL parsing drops tabs and newlines, so
  // "/\t/evil.example" is the protocol-relative "//evil.example".
  const probe = trimmed.replace(/[\u0000-\u0020\u007f]/g, '');
  if (
    probe.startsWith('#') ||
    (probe.startsWith('/') && !probe.startsWith('//') && !probe.startsWith('/\\'))
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.href;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]')
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
