/** Catalog-driven entitlement key (replaces the closed FeatureKey union over time). */
export type EntitlementKey = string;

/** Legacy feature keys kept for call-site compatibility. */
export type FeatureKey =
  | 'canvas'
  | 'video_creatives'
  | 'learn'
  | 'games'
  | 'dojo'
  | 'plans'
  | 'resumes'
  | 'jobtrace'
  | 'auto_apply'
  | 'ai_resume'
  | 'unlimited_ai'
  | 'priority_support'
  | 'new_features'
  | 'premium_content'
  | 'problem_scenes'
  | 'problem_videos'
  | 'debug_trace'
  | 'memorization'
  | 'extra_solutions'
  | 'scheduling'
  | 'printable_packs'
  | 'timed_assessments'
  | 'personalization'
  | 'code_execution';

import type { PlanId as ApiPlanId } from '../api/types';
import type * as Wire from '../api/_generated/entitlement';
import type { AssertWire, SameFields } from '../api/wireParity';

/** Wider plan id for catalog-driven tiers (still compatible with api PlanId). */
export type PlanId = ApiPlanId | (string & {});

export type BillingService = {
  id: string;
  name: string;
  description: string;
  sort_order: number;
  active: boolean;
};

export type EntitlementDef = {
  key: EntitlementKey;
  service_id: string;
  kind: 'flag' | 'meter';
  unit: string;
  reset_period: 'billing_cycle' | 'day' | 'week' | 'month' | 'never';
  rollover: boolean;
  /**
   * How many periods' worth of allowance a rollover meter may accumulate to.
   * Absent or 0 means uncapped. Only meaningful alongside `rollover`.
   */
  rollover_cap_periods?: number;
  display_name: string;
  description: string;
  active: boolean;
};

/** Billing cycles a plan can be sold on. */
export type BillingInterval = 'week' | 'month' | 'year';

/** Regional price book selected by the trusted billing edge. */
export type BillingPriceBook = 'standard' | 'access';

export const BILLING_PRICE_BOOKS: readonly BillingPriceBook[] = ['standard', 'access'] as const;

export function isBillingPriceBook(value: unknown): value is BillingPriceBook {
  return typeof value === 'string' && (BILLING_PRICE_BOOKS as readonly string[]).includes(value);
}

export const BILLING_INTERVALS: readonly BillingInterval[] = ['week', 'month', 'year'] as const;

export function isBillingInterval(value: unknown): value is BillingInterval {
  return typeof value === 'string' && (BILLING_INTERVALS as readonly string[]).includes(value);
}

/**
 * One purchasable cycle, from `billing.plan_prices`.
 *
 * A plan sells exactly the intervals it has rows for — an absent interval is not
 * sold, and must never be filled in from another cycle's price.
 */
export type BillingPlanPrice = {
  interval: BillingInterval;
  price_book?: BillingPriceBook;
  price_cents: number;
  currency?: string;
  /**
   * Whether checkout can actually charge this cycle. The server deliberately
   * does not send the Stripe price id,
   * so this boolean is the only signal for whether to render the cycle.
   */
  stripe_configured?: boolean;
  /** Per-cycle, not per-plan: weekly is 0 so a 7-day trial can't eat the period. */
  trial_days?: number;
  sort_order?: number;
  visible?: boolean;
  active?: boolean;
};

/**
 * One metered allowance a plan grants, from its billing.grant_rules row.
 * `limit === -1` means unlimited.
 */
export type PlanAllowancePeriod = 'day' | 'week' | 'month' | 'never' | 'billing_cycle';

export type PlanAllowance = {
  limit: number;
  period: PlanAllowancePeriod;
};

export type BillingPlan = {
  id: PlanId;
  name: string;
  price_cents: number;
  /** Present on flattened catalog price rows; pricing_context is authoritative. */
  price_book?: BillingPriceBook;
  /**
   * Every cycle this plan sells. This is the only public and checkout price
   * authority; compatibility columns are never used to fill a missing cycle.
   */
  prices?: BillingPlanPrice[];
  /**
   * @deprecated Use {@link prices}. Yearly price for this plan; the public
   * catalog may retain it as a read-only compatibility mirror.
   */
  price_cents_annual?: number;
  currency?: string;
  interval: string;
  description: string;
  features: EntitlementKey[];
  /**
   * Meter allowances keyed by meter (`sandbox_runs`, `debug_traces`, ...). A
   * plan without a rule for a meter omits the key.
   */
  allowances?: Record<string, PlanAllowance>;
  highlight?: boolean;
  /** @deprecated Server-only; stripped from the public catalog. Admin catalog still carries it. */
  stripe_price_id?: string;
  /** @deprecated Server-only; stripped from the public catalog. Admin catalog still carries it. */
  stripe_price_id_annual?: string;
  trial_days?: number;
  sort_order?: number;
  visible?: boolean;
  active?: boolean;
};

export type BillingOffer = {
  id: string;
  kind: 'addon_recurring' | 'pack_one_time' | 'product_one_time';
  title: string;
  description: string;
  price_cents: number;
  currency?: string;
  /** Admin catalog only; public billing catalogs remove Stripe price ids. */
  stripe_price_id?: string;
  /** Public catalogs strip the id and expose only whether checkout is configured. */
  stripe_configured?: boolean;
  ref_type?: string;
  ref_id?: string;
  max_quantity: number;
  sort_order: number;
  visible?: boolean;
  active?: boolean;
  /**
   * Not a column on the Go offer struct — the catalog never sends it. Two
   * public consumers still read it as the first arm of an OR whose regex
   * fallback does the real work; it goes when they do.
   */
  grant_key?: string;
};

export type BillingCatalog = {
  services: BillingService[];
  entitlements: EntitlementDef[];
  plans: BillingPlan[];
  offers: BillingOffer[];
  enabled: boolean;
  checkout_enabled?: boolean;
  webhook_enabled?: boolean;
  pricing_context?: BillingPricingContext;
};

/** Market decision attached to a private billing catalog response. */
export type BillingPricingContext = {
  price_book: BillingPriceBook;
  country_code: string | null;
  base_currency: 'usd';
  adaptive_pricing: boolean;
  /** Stripe Checkout adds tax to the charge; absent on older APIs (= false). */
  automatic_tax?: boolean;
};

/**
 * Fails to compile when a catalog type above and the Go struct it restates
 * (backend/internal/platform/entitlement/types.go, generated into
 * ../api/_generated/entitlement) stop naming the same fields. `price_book` on a
 * plan and `grant_key` on an offer are named as client-only: neither Go struct
 * has the field, so the catalog never sends it.
 */
export type BillingCatalogWireParity = AssertWire<
  [
    SameFields<BillingService, Wire.Service>,
    SameFields<EntitlementDef, Wire.EntitlementDef>,
    SameFields<BillingPlanPrice, Wire.PlanPrice>,
    SameFields<PlanAllowance, Wire.PlanAllowance>,
    SameFields<BillingPlan, Wire.Plan, 'price_book'>,
    SameFields<BillingOffer, Wire.Offer, 'grant_key'>,
    SameFields<BillingCatalog, Wire.Catalog>,
    SameFields<BillingPricingContext, Wire.PricingContext>,
  ]
>;

export type SubscriptionAddon = {
  id: string;
  profile_id: string;
  offer_id: string;
  quantity: number;
  status: string;
  current_period_end?: string | null;
};

export type BillingMe = {
  /** Authenticated account whose entitlements this response describes. */
  profile_id?: string;
  plan_id: PlanId;
  effective_plan_id: PlanId;
  subscription_status: string;
  current_period_end?: string | null;
  flags: Record<string, boolean>;
  limits: Record<string, number>;
  balances: Record<string, number>;
  /**
   * Meters whose balance the server could not read. Their keys are missing from
   * `balances`, and that absence means "unknown", not "nothing left".
   */
  unavailable_balances?: string[];
  content: Record<string, boolean>;
  addons: SubscriptionAddon[];
  is_admin?: boolean;
  /** Stripe Customer Portal can open (cus_ on file). Absent/false → hide Manage. */
  portal_available?: boolean;
  /**
   * True when the signed-in account has never held a plan subscription or trial
   * before and is eligible for the new-subscriber trial. When false, pricing
   * surfaces suppress the plan trial so returning ex-subscribers are not promised
   * a second free trial at checkout.
   */
  trial_eligible?: boolean;
  /** Stripe's cancel_at_period_end on the plan subscription: it ends when the period does. */
  cancel_at_period_end?: boolean;
  /** End of the current period while it was fully refunded (plan access is off); null otherwise. */
  refunded_period_end?: string | null;
  /**
   * When a plan subscription that is set to end stops (Stripe's cancel_at, else
   * the period end). Null while the plan renews.
   */
  cancel_at?: string | null;
};

export type MeterSnapshot = {
  key: string;
  balance: number;
  limit: number;
  used: number;
  exhausted: boolean;
  unlimited: boolean;
  /**
   * The server could not read this balance. `balance` and `used` are
   * placeholders, and `exhausted` is false — the quota is unknown, and the
   * server still enforces the real one when the spend is attempted.
   */
  unknown?: boolean;
  displayName?: string;
  unit?: string;
};

export type UnlockHint = {
  offer_id?: string;
  required_offer_id?: string;
  price_cents?: number;
  required_plan?: string;
  min_plan?: string;
  entitlement?: string;
  required_entitlement?: string;
};

export type BillingGrantRule = {
  id: number;
  source_kind: string;
  source_id: string;
  entitlement_key: string;
  amount?: number | null;
  content_ref_type: string;
  content_ref_id: string;
};

export type BillingPaywall = {
  id: number;
  ref_type: string;
  ref_id: string;
  required_entitlement?: string;
  required_offer_id?: string;
  preview?: boolean;
};

/**
 * A billing.plan_prices row as the admin console edits it: the public shape
 * plus the Stripe price id, which the public catalog strips. Sent under
 * `plan_prices`, separate from
 * `plans[].prices`, and includes rows that are not live yet — staging a
 * repricing means editing exactly the rows the public catalog hides.
 */
export type AdminBillingPlanPrice = {
  plan_id: string;
  interval: BillingInterval;
  price_book: BillingPriceBook;
  price_cents: number;
  currency: string;
  /** Empty means the cycle has no Stripe price, so it cannot be activated. */
  stripe_price_id: string;
  trial_days: number;
  sort_order: number;
  visible: boolean;
  active: boolean;
};

export type AdminBillingCatalog = {
  services: BillingService[];
  entitlements: EntitlementDef[];
  plans: BillingPlan[];
  offers: BillingOffer[];
  plan_prices: AdminBillingPlanPrice[];
  grant_rules: BillingGrantRule[];
  paywalls: BillingPaywall[];
};

/**
 * Every source a `billing.grants` row can carry. `token` is an unlock funded by
 * a spendable meter rather than money, and is never revocable through the admin
 * grant lifecycle — only `admin` grants are.
 */
export type AdminBillingGrantSource = 'admin' | 'purchase' | 'promo' | 'referral' | 'token';

export type AdminBillingGrant = {
  id: string;
  profile_id: string;
  profile_label: string;
  source_kind: AdminBillingGrantSource;
  reason: string;
  entitlement_key: string;
  entitlement_kind: string;
  content_ref_type: string;
  content_ref_id: string;
  amount?: number;
  meter_amount?: number;
  starts_at: string;
  expires_at?: string | null;
  revoked_at?: string | null;
  revocation_reason?: string;
  revoked_by_profile_id?: string;
  created_at: string;
  state: 'active' | 'scheduled' | 'expired' | 'revoked';
  revocable: boolean;
  reversed_meter_amount?: number;
};

export type CreditPack = {
  id: string;
  /** Display name the packs endpoint sends. Absent on older builds. */
  title?: string;
  /**
   * Optional: `/api/billing/credits/packs` prices packs but does not report a
   * credit count, so anything rendering this must tolerate `undefined`.
   */
  credits?: number;
  price_cents: number;
};

export type CheckoutSession = {
  /** Hosted Checkout redirect URL (ui_mode=hosted). */
  url?: string;
  /** Embedded Checkout client secret (ui_mode=embedded). */
  client_secret?: string;
  session_id: string;
};
