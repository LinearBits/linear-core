import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  billingDevUnlock,
  contentKey,
  effectivePlanId,
  resolveEffectivePlanId,
  entitlementsFor,
  hasFeature,
  meterFromMe,
  minPlanForFeature,
  normalizePlanId,
  planDisplayName,
  safeExternalBillingUrl,
  planPayloadUnread,
} from './helpers';
import type { BillingMe, BillingPlan } from './types';

const catalog: BillingPlan[] = [
  {
    id: 'free',
    name: 'Free',
    price_cents: 0,
    interval: 'month',
    description: '',
    features: ['learn', 'auto_apply', 'jobtrace'],
  },
  {
    id: 'starter',
    name: 'Starter',
    price_cents: 200,
    interval: 'month',
    description: '',
    features: ['learn', 'plans', 'auto_apply'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price_cents: 500,
    interval: 'month',
    description: '',
    features: ['learn', 'plans', 'ai_resume', 'auto_apply', 'unlimited_ai'],
    highlight: true,
  },
];

describe('normalizePlanId / effectivePlanId', () => {
  it('normalizes unknown to free', () => {
    expect(normalizePlanId('nope')).toBe('free');
    expect(normalizePlanId('PRO')).toBe('pro');
  });

  it('falls back canceled pro to free', () => {
    expect(effectivePlanId('pro', 'canceled')).toBe('free');
    expect(effectivePlanId('pro', 'active')).toBe('pro');
    expect(effectivePlanId('pro', 'comp')).toBe('pro');
  });

  it('keeps a past-due plan only while the paid period is still open', () => {
    const later = '2099-01-01T00:00:00Z';
    const earlier = '2000-01-01T00:00:00Z';
    expect(effectivePlanId('pro', 'past_due')).toBe('free');
    expect(effectivePlanId('pro', 'past_due', later)).toBe('pro');
    expect(effectivePlanId('pro', 'unpaid', later)).toBe('pro');
    expect(effectivePlanId('pro', 'past_due', earlier)).toBe('free');
    expect(effectivePlanId('pro', 'active', earlier)).toBe('pro');
  });

  it('drops an expired comp and keeps one with no deadline', () => {
    expect(effectivePlanId('pro', 'comp', '2000-01-01T00:00:00Z')).toBe('free');
    expect(effectivePlanId('pro', 'comp', '2099-01-01T00:00:00Z')).toBe('pro');
    expect(effectivePlanId('pro', 'comp', 'not-a-date')).toBe('pro');
  });
});

describe('entitlements / hasFeature', () => {
  it('reads features from catalog', () => {
    expect(entitlementsFor('starter', catalog).plans).toBe(true);
    expect(entitlementsFor('free', catalog).plans).toBeUndefined();
  });

  it('platform admins hold every feature without a paid plan', () => {
    expect(hasFeature('free', 'none', 'ai_resume', true, catalog)).toBe(true);
    expect(hasFeature('free', 'none', 'unlimited_ai', true, catalog)).toBe(true);
  });

  it('billingDevUnlock bypasses paid features in Vite DEV only', () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('VITE_BILLING_DEV_UNLOCK', '1');
    expect(billingDevUnlock()).toBe(true);
    expect(hasFeature('free', 'none', 'premium_content', false, catalog)).toBe(true);

    vi.stubEnv('DEV', false);
    expect(billingDevUnlock()).toBe(false);
    expect(hasFeature('free', 'none', 'premium_content', false, catalog)).toBe(false);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefers /me flags when the feature key is present', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'free',
      effective_plan_id: 'free',
      subscription_status: 'none',
      flags: { ai_resume: true },
      limits: {},
      balances: {},
      content: {},
      addons: [],
    };
    expect(hasFeature('free', 'none', 'ai_resume', false, catalog, me)).toBe(true);
  });

  it('empty flags object falls through to plan entitlements', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'pro',
      effective_plan_id: 'pro',
      subscription_status: 'active',
      flags: {},
      limits: {},
      balances: {},
      content: {},
      addons: [],
    };
    expect(hasFeature('pro', 'active', 'ai_resume', false, catalog, me)).toBe(true);
    const freeMe: BillingMe = { ...me, plan_id: 'free', effective_plan_id: 'free' };
    expect(hasFeature('free', 'none', 'ai_resume', false, catalog, freeMe)).toBe(false);
  });

  it("server effective_plan_id wins over the profile's raw plan and status", () => {
    // A comped or grandfathered account carries an effective plan that
    // plan_id + subscription_status alone do not imply; deriving access from
    // those two denied features the server had already granted.
    const comped: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'free',
      effective_plan_id: 'pro',
      subscription_status: 'none',
      flags: {},
      limits: {},
      balances: {},
      content: {},
      addons: [],
    };
    expect(resolveEffectivePlanId('free', 'none', comped)).toBe('pro');
    expect(hasFeature('free', 'none', 'ai_resume', false, catalog, comped)).toBe(true);
    // Downgraded server-side while the cached profile still claims pro.
    const downgraded: BillingMe = { ...comped, plan_id: 'pro', effective_plan_id: 'free' };
    expect(hasFeature('pro', 'active', 'ai_resume', false, catalog, downgraded)).toBe(false);
    // No effective_plan_id → still derived from plan + status.
    expect(resolveEffectivePlanId('pro', 'active', null)).toBe('pro');
    expect(resolveEffectivePlanId('pro', 'canceled', null)).toBe('free');
    expect(resolveEffectivePlanId('pro', 'past_due', null, '2099-01-01T00:00:00Z')).toBe('pro');
    expect(resolveEffectivePlanId('pro', 'past_due', null, '2000-01-01T00:00:00Z')).toBe('free');
  });

  it('explicit false flag overrides plan entitlement', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'pro',
      effective_plan_id: 'pro',
      subscription_status: 'active',
      flags: { ai_resume: false },
      limits: {},
      balances: {},
      content: {},
      addons: [],
    };
    expect(hasFeature('pro', 'active', 'ai_resume', false, catalog, me)).toBe(false);
  });

  it('minPlanForFeature picks cheapest', () => {
    expect(minPlanForFeature('plans', catalog)).toBe('starter');
    expect(minPlanForFeature('ai_resume', catalog)).toBe('pro');
  });
});

describe('meterFromMe', () => {
  it('computes used/exhausted', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'pro',
      effective_plan_id: 'pro',
      subscription_status: 'active',
      flags: {},
      limits: { job_applies: 200 },
      balances: { job_applies: 50 },
      content: {},
      addons: [],
    };
    const m = meterFromMe(me, 'job_applies');
    expect(m.used).toBe(150);
    expect(m.exhausted).toBe(false);
    expect(m.unlimited).toBe(false);
  });

  it('treats negative limit as unlimited', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'pro',
      effective_plan_id: 'pro',
      subscription_status: 'active',
      flags: {},
      limits: { semantic_matches: -1 },
      balances: { semantic_matches: 0 },
      content: {},
      addons: [],
    };
    expect(meterFromMe(me, 'semantic_matches').unlimited).toBe(true);
  });

  it('reports an unreadable balance as unknown rather than exhausted', () => {
    // The server omits a meter it could not read. Reading that absence as 0
    // told a paying learner their quota was spent because of a database blip.
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'pro',
      effective_plan_id: 'pro',
      subscription_status: 'active',
      flags: {},
      limits: { ai_requests: 500 },
      balances: {},
      unavailable_balances: ['ai_requests'],
      content: {},
      addons: [],
    };
    const m = meterFromMe(me, 'ai_requests');
    expect(m.unknown).toBe(true);
    expect(m.exhausted).toBe(false);
    expect(m.used).toBe(0);
  });

  it('still reports a genuinely spent meter as exhausted', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'pro',
      effective_plan_id: 'pro',
      subscription_status: 'active',
      flags: {},
      limits: { ai_requests: 500 },
      balances: { ai_requests: 0 },
      content: {},
      addons: [],
    };
    const m = meterFromMe(me, 'ai_requests');
    expect(m.exhausted).toBe(true);
    expect(m.unknown).toBeUndefined();
    expect(m.used).toBe(500);
  });

  it('reports unloaded billing profile as unknown rather than exhausted', () => {
    const m = meterFromMe(null, 'ai_requests');
    expect(m.unknown).toBe(true);
    expect(m.exhausted).toBe(false);
    expect(m.used).toBe(0);
  });

  it('ignores Object.prototype properties on limits and balances', () => {
    const me: BillingMe = {
      profile_id: 'profile-1',
      plan_id: 'free',
      effective_plan_id: 'free',
      subscription_status: 'none',
      flags: {},
      limits: {},
      balances: {},
      content: {},
      addons: [],
    };
    const m = meterFromMe(me, 'constructor');
    expect(m.limit).toBe(0);
    expect(m.balance).toBe(0);
    expect(m.used).toBe(0);
    expect(Number.isNaN(m.used)).toBe(false);
  });
});

describe('planPayloadUnread', () => {
  it('is unread only when the billing payload slot is empty', () => {
    expect(planPayloadUnread(null)).toBe(false);
    expect(planPayloadUnread({})).toBe(false);
    expect(planPayloadUnread({ me: null })).toBe(true);
    expect(planPayloadUnread({ me: null, meError: true })).toBe(false);
    expect(planPayloadUnread({ me: null, meHidden: true })).toBe(false);
    expect(planPayloadUnread({ me: { plan_id: 'free' } })).toBe(false);
  });
});

describe('misc', () => {
  it('contentKey and planDisplayName', () => {
    expect(contentKey('course', 'sys')).toBe('course:sys');
    expect(planDisplayName('pro', catalog)).toBe('Pro');
  });
});

describe('safeExternalBillingUrl', () => {
  it('refuses a path the browser resolves to another host', () => {
    expect(safeExternalBillingUrl('/account/receipts')).toBe('/account/receipts');
    expect(safeExternalBillingUrl('//evil.example/x')).toBeNull();
    expect(safeExternalBillingUrl('/\t/evil.example/x')).toBeNull();
    expect(safeExternalBillingUrl('/\n/evil.example/x')).toBeNull();
    expect(safeExternalBillingUrl('/\r\\evil.example')).toBeNull();
    expect(safeExternalBillingUrl('https://pay.example.com/r/1')).toBe('https://pay.example.com/r/1');
  });
});
