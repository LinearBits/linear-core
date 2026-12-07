import { clearOfferCheckoutSnapshot, storeOfferCheckoutSnapshot } from './offerCheckoutSnapshot';
import { useCallback, useEffect, useRef } from 'react';
import {
  addBillingAddon,
  createCheckoutAttemptKey,
  openBillingPortal,
  startCheckout,
  startOfferCheckout,
} from './api';
import { useEntitlementsContext, useOptionalEntitlements } from './EntitlementsProvider';
import { planPayloadUnread, safeExternalBillingUrl } from './helpers';
import {
  isBillingPriceBook,
  type BillingPriceBook,
  type BillingInterval,
  type EntitlementKey,
  type FeatureKey,
  type PlanId,
} from './types';

export function useUpgrade() {
  const ctx = useOptionalEntitlements();
  const accountKey = ctx?.accountKey ?? null;
  const liveAccountKeyRef = useRef(accountKey);
  liveAccountKeyRef.current = accountKey;
  const contextPriceBook = isBillingPriceBook(ctx?.fullCatalog?.pricing_context?.price_book)
    ? ctx.fullCatalog.pricing_context.price_book
    : 'standard';
  const checkoutAttemptRef = useRef<{
    intent: string;
    key: string;
    accountKey: string | null;
  } | null>(null);
  const checkoutInFlightRef = useRef(false);
  const planUnconfirmedRef = useRef(false);
  planUnconfirmedRef.current = ctx?.meError === true || ctx?.meHidden === true;
  const planStillUnreadRef = useRef(false);
  planStillUnreadRef.current = planPayloadUnread(ctx);
  const heldCheckoutRef = useRef<{
    operation: () => Promise<boolean>;
    resolve: (ok: boolean) => void;
    accountKey: string | null;
    planId?: PlanId;
  } | null>(null);
  const leaveForCheckout = (url: string) => {
    const safeUrl = safeExternalBillingUrl(url);
    if (
      !safeUrl ||
      liveAccountKeyRef.current !== accountKey ||
      planUnconfirmedRef.current ||
      planStillUnreadRef.current
    )
      return false;
    window.location.href = safeUrl;
    return true;
  };
  const attemptFor = (intent: string) => {
    const attempt =
      checkoutAttemptRef.current?.intent === intent &&
      checkoutAttemptRef.current.accountKey === accountKey
        ? checkoutAttemptRef.current
        : { intent, key: createCheckoutAttemptKey(), accountKey };
    checkoutAttemptRef.current = attempt;
    return attempt;
  };
  const clearAttempt = (key: string) => {
    if (checkoutAttemptRef.current?.key === key) checkoutAttemptRef.current = null;
  };
  const runCheckoutMutation = useCallback(
    async (operation: () => Promise<boolean>) => {
      // A failed billing read looks like Free. Starting Stripe from that would
      // charge an account that may already hold the thing.
      if (liveAccountKeyRef.current !== accountKey || planUnconfirmedRef.current) return false;
      if (checkoutInFlightRef.current) return false;
      checkoutInFlightRef.current = true;
      try {
        const result = await operation();
        return liveAccountKeyRef.current === accountKey && result;
      } finally {
        checkoutInFlightRef.current = false;
      }
    },
    [accountKey],
  );
  const beginCheckout = (operation: () => Promise<boolean>, planId?: PlanId): Promise<boolean> => {
    if (accountKey === 'anonymous') return Promise.resolve(false);
    const settled = ctx?.effectivePlanId;
    if (
      !planStillUnreadRef.current &&
      planId != null &&
      settled != null &&
      settled !== 'free' &&
      settled === planId &&
      ctx != null &&
      'me' in ctx &&
      ctx.me != null
    ) {
      return Promise.resolve(false);
    }
    if (!planStillUnreadRef.current) return runCheckoutMutation(operation);
    return new Promise<boolean>((resolve) => {
      const previous = heldCheckoutRef.current;
      heldCheckoutRef.current = {
        operation,
        accountKey,
        resolve: (ok) => {
          resolve(ok);
        },
        ...(planId !== undefined ? { planId } : {}),
      };
      previous?.resolve(false);
    });
  };
  // A checkout held for the plan read must not outlive the caller: its promise
  // would never settle, leaving whoever awaited it (a busy button, an in-flight
  // guard) stuck for good.
  useEffect(
    () => () => {
      const held = heldCheckoutRef.current;
      heldCheckoutRef.current = null;
      held?.resolve(false);
    },
    [],
  );
  useEffect(() => {
    const held = heldCheckoutRef.current;
    if (!held) return;
    if (held.accountKey !== accountKey) {
      heldCheckoutRef.current = null;
      held.resolve(false);
      return;
    }
    if (planStillUnreadRef.current) return;
    heldCheckoutRef.current = null;
    const settled = ctx?.effectivePlanId;
    const alreadyHoldsPlan =
      held.planId != null && settled != null && settled !== 'free' && settled === held.planId;
    if (planUnconfirmedRef.current || alreadyHoldsPlan) {
      held.resolve(false);
      return;
    }
    void runCheckoutMutation(held.operation).then(held.resolve);
  }, [accountKey, ctx?.effectivePlanId, ctx?.me, ctx?.meError, ctx?.meHidden, runCheckoutMutation]);
  return {
    billingEnabled: ctx?.billingEnabled ?? false,
    minPlan: (feature: EntitlementKey | FeatureKey): PlanId => ctx?.minPlan(feature) ?? 'pro',
    startPlanCheckout: (
      planId: PlanId = 'pro',
      interval: BillingInterval = 'month',
      expectedPriceBook?: BillingPriceBook,
    ) =>
      beginCheckout(async () => {
        // Regional pricing applies only to Learn Pro. Starter and any legacy
        // non-Pro callers remain Standard even inside an Access market.
        const priceBook = planId === 'pro' ? (expectedPriceBook ?? contextPriceBook) : 'standard';
        const attempt = attemptFor(`plan:${planId}:${interval}:${priceBook}`);
        const res = await startCheckout(
          planId,
          interval,
          undefined,
          'hosted',
          attempt.key,
          priceBook,
        );
        const url = res.ok ? res.data?.url?.trim() : '';
        if (url) {
          if (!leaveForCheckout(url)) return false;
          clearAttempt(attempt.key);
          return true;
        }
        return false;
      }, planId),
    startOfferCheckout: (offerId: string, quantity = 1) =>
      beginCheckout(async () => {
        const attempt = attemptFor(`offer:${offerId}:${quantity}`);
        const res = await startOfferCheckout(offerId, quantity, undefined, attempt.key);
        const url = res.ok ? res.data?.url?.trim() : '';
        if (url) {
          storeOfferCheckoutSnapshot(ctx?.me);
          if (!leaveForCheckout(url)) {
            clearOfferCheckoutSnapshot();
            return false;
          }
          clearAttempt(attempt.key);
          return true;
        }
        return false;
      }),
    addAddon: (offerId: string, quantity = 1) =>
      beginCheckout(async () => {
        const attempt = attemptFor(`addon:${offerId}:${quantity}`);
        const res = await addBillingAddon(offerId, quantity, attempt.key);
        if (!res.ok) return false;
        const url = res.data?.url?.trim() ?? '';
        if (res.data?.session_id && !url) return false;
        if (url) {
          if (!leaveForCheckout(url)) return false;
          clearAttempt(attempt.key);
          return true;
        }
        clearAttempt(attempt.key);
        if (liveAccountKeyRef.current !== accountKey) return false;
        const refreshed = await ctx?.refresh();
        return refreshed !== false;
      }),
    openPortal: async () => {
      if (accountKey === 'anonymous' || planUnconfirmedRef.current || planStillUnreadRef.current)
        return false;
      const res = await openBillingPortal();
      const url = res.ok ? res.data?.url?.trim() : '';
      return url ? leaveForCheckout(url) : false;
    },
  };
}

export { useEntitlementsContext, useOptionalEntitlements };
