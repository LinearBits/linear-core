import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { fetchBillingCatalog, fetchBillingMe } from './api';
import { isBillingMeHidden } from './billingMeHidden';
import {
  billingDevUnlock,
  hasFeature,
  meterFromMe,
  minPlanForFeature,
  normalizePlanId,
  planDisplayName,
  resolveEffectivePlanId,
} from './helpers';
import type {
  BillingCatalog,
  BillingMe,
  BillingPlan,
  EntitlementKey,
  FeatureKey,
  MeterSnapshot,
  PlanId,
} from './types';

export type EntitlementsContextValue = {
  accountKey: string;
  planId: PlanId;
  effectivePlanId: PlanId;
  subscriptionStatus: string;
  isAdmin: boolean;
  catalog: BillingPlan[];
  fullCatalog: BillingCatalog | null;
  me: BillingMe | null;
  meError: boolean;
  accountMismatch: boolean;
  /** The plan is withheld on purpose (admin viewing as this account), not failed. */
  meHidden: boolean;
  billingEnabled: boolean;
  entitlements: Partial<Record<EntitlementKey, boolean>>;
  can: (feature: EntitlementKey | FeatureKey) => boolean;
  minPlan: (feature: EntitlementKey | FeatureKey) => PlanId;
  meter: (key: string) => MeterSnapshot;
  hasContent: (refType: string, refId: string) => boolean;
  planName: (id?: PlanId) => string;
  refresh: () => Promise<boolean>;
  /** Drop the location-dependent catalog cache and fetch the current price book. */
  refreshCatalog: () => Promise<void>;
  ensureCatalog: () => void;
  loading: boolean;
  catalogAttempted: boolean;
};

const EntitlementsContext = createContext<EntitlementsContextValue | null>(null);

const EMPTY_PLANS: BillingPlan[] = [];

let catalogCache: BillingCatalog | null = null;
let catalogRefreshInflight: Promise<BillingCatalog | null> | null = null;
/**
 * `/api/billing/me` is per-account, so both the cache and the in-flight request
 * are keyed by whose entitlements they describe. Sharing them across an account
 * switch let the next user read the previous user's plan, meters and content
 * grants — or await a refresh that resolves with someone else's entitlements.
 */
let meCache: BillingMe | null = null;
let meCacheKey: string | null = null;
let refreshInflight: { key: string; promise: Promise<boolean> } | null = null;

/** Test helper — clears module caches between vitest cases. */
export function resetEntitlementsCachesForTests(): void {
  catalogCache = null;
  catalogRefreshInflight = null;
  meCache = null;
  meCacheKey = null;
  refreshInflight = null;
}

export type EntitlementsProviderProps = {
  children: ReactNode;
  /** Signed-in profile plan fields (guests omit / pass free). */
  profile?: {
    id?: string;
    plan_id?: string | null;
    subscription_status?: string | null;
    current_period_end?: string | null;
    is_admin?: boolean;
    is_anonymous?: boolean;
  } | null;
  isAnonymous?: boolean;
  authVerified?: boolean;
  sessionEpoch?: number;
  onAccountMismatch?: () => void;
};

export function EntitlementsProvider({
  children,
  profile,
  isAnonymous = true,
  authVerified = true,
  sessionEpoch = 0,
  onAccountMismatch,
}: EntitlementsProviderProps) {
  const anonymous = isAnonymous || !!profile?.is_anonymous || !profile?.id;
  const accountKey = anonymous ? 'anonymous' : `${profile?.id}:${sessionEpoch}`;

  const [catalog, setCatalog] = useState<BillingCatalog | null>(() => catalogCache);
  const [meState, setMeState] = useState<{
    key: string;
    me: BillingMe | null;
    error: boolean;
    hidden: boolean;
    identityMismatch: boolean;
  }>(() => ({
    key: meCacheKey ?? accountKey,
    me: meCacheKey ? meCache : null,
    error: false,
    hidden: false,
    identityMismatch: false,
  }));
  const [wantCatalog, setWantCatalog] = useState(false);
  const [loading, setLoading] = useState(false);
  const [catalogAttempted, setCatalogAttempted] = useState(() => catalogCache !== null);

  // Ignore state belonging to a previous account instead of waiting for the new
  // fetch to land — for that window the paywall would answer with their plan.
  const me = meState.key === accountKey ? meState.me : null;
  const meError = meState.key === accountKey ? meState.error : false;
  const meHidden = meState.key === accountKey ? meState.hidden : false;
  const identityMismatch = meState.key === accountKey && meState.identityMismatch;

  // Each refresh closes over the account it was started for. A response that
  // arrives after the account already changed describes someone else, so
  // writing it would blank (or worse, replace) the live account's entitlements
  // for the rest of the session — no later fetch is scheduled to repair it.
  const liveAccountKey = useRef(accountKey);
  liveAccountKey.current = accountKey;
  // Read through a ref: as a `refresh` dependency, a host passing an inline
  // callback re-created `refresh` every render, and the effect below would
  // refetch /api/billing/me after every render that the refetch itself caused.
  const onAccountMismatchRef = useRef(onAccountMismatch);
  onAccountMismatchRef.current = onAccountMismatch;

  const ensureCatalog = useCallback(() => setWantCatalog(true), []);

  const refreshCatalog = useCallback(async () => {
    catalogCache = null;
    setCatalog(null);
    setCatalogAttempted(true);
    setLoading(true);
    // A pricing_changed response means the catalog used for checkout is stale.
    // Supersede any ordinary in-flight load instead of deduping onto that same
    // location snapshot, and let only the newest request publish its result.
    const pending = fetchBillingCatalog();
    catalogRefreshInflight = pending;
    try {
      const cat = await pending;
      if (cat && catalogRefreshInflight === pending) {
        catalogCache = cat;
        setCatalog(cat);
      }
    } finally {
      if (catalogRefreshInflight === pending) {
        catalogRefreshInflight = null;
        if (!refreshInflight) {
          setLoading(false);
        }
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    if (refreshInflight?.key === accountKey) return refreshInflight.promise;
    setCatalogAttempted(true);
    setLoading(true);
    const promise = (async () => {
      const catalogPending = catalogRefreshInflight ?? fetchBillingCatalog();
      catalogRefreshInflight = catalogPending;
      let ok = true;
      try {
        const [cat, mine] = await Promise.all([
          // Always refetch: the catalog is location-scoped (price book + country).
          // Reusing a module cache after a VPN/edge change showed the wrong book
          // until checkout 409'd. In-flight requests still dedupe.
          catalogPending,
          anonymous ? Promise.resolve(null) : fetchBillingMe(),
        ]);
        if (cat && catalogRefreshInflight === catalogPending) {
          catalogCache = cat;
          setCatalog(cat);
        }
        // Catalog is applied above; everything below describes one account.
        if (liveAccountKey.current !== accountKey) return ok;
        if (mine && !isBillingMeHidden(mine) && mine.profile_id && mine.profile_id !== profile?.id) {
          meCache = null;
          meCacheKey = null;
          ok = false;
          setMeState({ key: accountKey, me: null, error: true, hidden: false, identityMismatch: true });
          onAccountMismatchRef.current?.();
          return ok;
        }
        if (isBillingMeHidden(mine)) {
          meCache = null;
          meCacheKey = null;
          setMeState({ key: accountKey, me: null, error: false, hidden: true, identityMismatch: false });
        } else if (mine) {
          meCache = mine;
          meCacheKey = accountKey;
          setMeState({ key: accountKey, me: mine, error: false, hidden: false, identityMismatch: false });
        } else if (anonymous) {
          meCache = null;
          meCacheKey = null;
          setMeState({ key: accountKey, me: null, error: false, hidden: false, identityMismatch: false });
        } else {
          // Signed-in but /api/billing/me failed — surface the error instead of
          // retaining paid grants from a previous successful read.
          ok = false;
          if (meCacheKey === accountKey) {
            meCache = null;
            meCacheKey = null;
          }
          setMeState((prev) => ({
            key: accountKey,
            me: null,
            error: true,
            hidden: false,
            identityMismatch: prev.key === accountKey && prev.identityMismatch,
          }));
        }
        return ok;
      } finally {
        if (catalogRefreshInflight === catalogPending) catalogRefreshInflight = null;
        // Only the live refresh may clear `loading`: a stale one settling after an
        // account switch would otherwise drop the flag while the new account's
        // /me is still in flight.
        if (refreshInflight?.key === accountKey) {
          refreshInflight = null;
          if (!catalogRefreshInflight) {
            setLoading(false);
          }
        }
      }
    })();
    refreshInflight = { key: accountKey, promise };
    return promise;
  }, [anonymous, accountKey, profile?.id]);

  useEffect(() => {
    if (anonymous) {
      meCache = null;
      meCacheKey = null;
      if (!wantCatalog) return;
    }
    void refresh();
  }, [anonymous, wantCatalog, profile?.id, refresh]);

  // Billing/me can reveal a new admin grant before the auth profile refreshes,
  // but neither source grants staff access while auth is unverified.
  const isAdmin = authVerified && !identityMismatch && (!!profile?.is_admin || me?.is_admin === true);
  // `/api/billing/me` is refreshed from billing state after checkout/webhooks,
  // while the auth profile can remain stale for the rest of the session.
  const planId = anonymous ? 'free' : normalizePlanId(me?.plan_id);
  const subscriptionStatus = anonymous ? 'none' : (me?.subscription_status ?? 'none');
  const periodEnd = me?.current_period_end ?? null;
  const effective = resolveEffectivePlanId(planId, subscriptionStatus, me, periodEnd);
  // Stable empty fallback — a fresh `[]` each render would churn can/minPlan identities.
  const plans = catalog?.plans ?? EMPTY_PLANS;

  const can = useCallback(
    (feature: EntitlementKey | FeatureKey) =>
      hasFeature(planId, subscriptionStatus, feature, isAdmin, plans, me, periodEnd),
    [planId, subscriptionStatus, isAdmin, plans, me, periodEnd],
  );
  const minPlan = useCallback(
    (feature: EntitlementKey | FeatureKey) => minPlanForFeature(feature, plans),
    [plans],
  );
  const meter = useCallback(
    (key: string) => {
      if (billingDevUnlock() || isAdmin) {
        return {
          key,
          balance: -1,
          limit: -1,
          used: 0,
          exhausted: false,
          unlimited: true,
        };
      }
      return meterFromMe(me, key);
    },
    [isAdmin, me],
  );
  const hasContent = useCallback(
    (refType: string, refId: string) =>
      billingDevUnlock() || isAdmin || !!me?.content?.[`${refType}:${refId}`],
    [isAdmin, me],
  );
  const planName = useCallback(
    (id?: PlanId) => planDisplayName(id ?? effective, plans),
    [effective, plans],
  );

  const value = useMemo<EntitlementsContextValue>(() => {
    const entitlements: Partial<Record<EntitlementKey, boolean>> = {};
    for (const feature of plans.find((p) => p.id === effective)?.features ?? []) {
      entitlements[feature] = true;
    }
    const flags = me?.flags ?? {};
    for (const [k, v] of Object.entries(flags)) {
      if (typeof v === 'boolean') entitlements[k] = v;
    }
    if (billingDevUnlock() || isAdmin) {
      for (const plan of plans) {
        for (const feature of plan.features ?? []) {
          entitlements[feature] = true;
        }
      }
    }

    return {
      accountKey,
      planId,
      effectivePlanId: billingDevUnlock() ? 'pro' : effective,
      subscriptionStatus,
      isAdmin,
      catalog: plans,
      fullCatalog: catalog,
      me,
      meError,
      accountMismatch: identityMismatch,
      meHidden,
      billingEnabled: !!catalog?.enabled,
      entitlements,
      can,
      minPlan,
      meter,
      hasContent,
      planName,
      refresh,
      refreshCatalog,
      ensureCatalog,
      loading,
      catalogAttempted,
    };
  }, [
    accountKey,
    planId,
    effective,
    subscriptionStatus,
    isAdmin,
    plans,
    catalog,
    me,
    meError,
    identityMismatch,
    meHidden,
    can,
    minPlan,
    meter,
    hasContent,
    planName,
    refresh,
    refreshCatalog,
    ensureCatalog,
    loading,
    catalogAttempted,
  ]);

  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
}

export function useEntitlementsContext(): EntitlementsContextValue {
  const ctx = useContext(EntitlementsContext);
  if (!ctx) {
    throw new Error('useEntitlementsContext must be used within EntitlementsProvider');
  }
  return ctx;
}

/** Safe hook that returns null outside the provider (for gradual adoption). */
export function useOptionalEntitlements(): EntitlementsContextValue | null {
  return useContext(EntitlementsContext);
}
