import { platformFetchStatus, requireDocument, type FetchResult } from '../api/client';
import { EMPTY_RESPONSE_ERROR_MESSAGE } from '../api/request';
import { randomId } from '../randomId';
import {
  BILLING_ME_HIDDEN,
  BILLING_ME_HIDDEN_ERROR,
  type BillingMeHidden,
} from './billingMeHidden';
import type {
  BillingCatalog,
  BillingMe,
  CheckoutSession,
  CreditPack,
  PlanId,
  BillingInterval,
  BillingPriceBook,
} from './types';

export { BILLING_ME_HIDDEN, BILLING_ME_HIDDEN_ERROR, isBillingMeHidden } from './billingMeHidden';
export type { BillingMeHidden } from './billingMeHidden';

export function createCheckoutAttemptKey(): string {
  return randomId();
}

export function checkoutAttemptKeyForRequest(key?: string): string {
  return key?.trim().slice(0, 200) || createCheckoutAttemptKey();
}

/** An aborted request resolves null like any other failed fetch; callers never see it as an error. */
export async function fetchBillingCatalog(signal?: AbortSignal): Promise<BillingCatalog | null> {
  const res = await platformFetchStatus<BillingCatalog>('/api/billing/catalog', {
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  return res.ok && res.data?.plans ? res.data : null;
}

/** Resolves `null` on any failure; `BILLING_ME_HIDDEN` when the plan is withheld on purpose. */
export async function fetchBillingMe(): Promise<BillingMe | BillingMeHidden | null> {
  const res = await platformFetchStatus<BillingMe>('/api/billing/me');
  if (res.ok) return res.data;
  if (res.status === 403 && res.error.trim().toLowerCase() === BILLING_ME_HIDDEN_ERROR) {
    return BILLING_ME_HIDDEN;
  }
  return null;
}

export type BillingMeterMeta = {
  period?: string;
  resets_at?: string | null;
};

export type BillingUsageResponse = {
  meters: Record<string, { limit: number; balance: number; used: number }>;
  meter_meta?: Record<string, BillingMeterMeta>;
  standing_limits?: Record<string, number>;
  ledger_meter?: string;
  ledger: Array<Record<string, unknown>>;
};

export async function fetchBillingUsage(
  meter?: string,
  surface?: string,
): Promise<BillingUsageResponse | null> {
  const params = new URLSearchParams();
  if (meter) params.set('meter', meter);
  if (surface) params.set('surface', surface);
  const qs = params.toString();
  const res = await platformFetchStatus<BillingUsageResponse>(
    `/api/billing/usage${qs ? `?${qs}` : ''}`,
  );
  return res.ok ? res.data : null;
}

export async function fetchBillingPurchases(): Promise<Array<Record<string, unknown>>> {
  const res = requireDocument(
    await platformFetchStatus<{ purchases: Array<Record<string, unknown>> }>(
      '/api/billing/purchases',
    ),
    ['purchases'],
  );
  if (!res.ok) throw new Error(res.error);
  if (!Array.isArray(res.data.purchases)) throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
  return res.data.purchases;
}

export async function fetchCreditPacks(): Promise<CreditPack[]> {
  const res = requireDocument(
    await platformFetchStatus<{ packs: CreditPack[] }>('/api/billing/credits/packs'),
    ['packs'],
  );
  if (!res.ok) throw new Error(res.error);
  if (!Array.isArray(res.data.packs)) throw new Error(EMPTY_RESPONSE_ERROR_MESSAGE);
  return res.data.packs;
}

export async function startCheckout(
  planId: PlanId | 'starter' | 'pro',
  interval: BillingInterval = 'month',
  urls?: { success_url?: string; cancel_url?: string },
  uiMode: 'hosted' | 'embedded' = 'hosted',
  idempotencyKey?: string,
  expectedPriceBook?: BillingPriceBook,
  /** Promo code for a card-required free trial; the API answers 422 when it refuses it. */
  promoCode?: string,
): Promise<FetchResult<CheckoutSession>> {
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const promo = promoCode?.trim().toUpperCase();
  return platformFetchStatus<CheckoutSession>('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': checkoutAttemptKeyForRequest(idempotencyKey) },
    body: JSON.stringify({
      kind: 'plan',
      id: planId,
      plan_id: planId,
      interval,
      ...(expectedPriceBook ? { expected_price_book: expectedPriceBook } : {}),
      ...(promo ? { promo_code: promo } : {}),
      ui_mode: uiMode,
      success_url: urls?.success_url ?? `${origin}/profile?billing=success`,
      cancel_url: urls?.cancel_url ?? `${origin}/profile?billing=cancel`,
    }),
  });
}

export async function startOfferCheckout(
  offerId: string,
  quantity = 1,
  urls?: { success_url?: string; cancel_url?: string },
  idempotencyKey?: string,
): Promise<FetchResult<CheckoutSession>> {
  const origin = typeof location !== 'undefined' ? location.origin : '';
  return platformFetchStatus<CheckoutSession>('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': checkoutAttemptKeyForRequest(idempotencyKey) },
    body: JSON.stringify({
      kind: 'offer',
      id: offerId,
      quantity,
      success_url: urls?.success_url ?? `${origin}/profile?billing=success`,
      cancel_url: urls?.cancel_url ?? `${origin}/profile?billing=cancel`,
    }),
  });
}

export async function startCreditPackCheckout(
  packId: string,
  urls?: { success_url?: string; cancel_url?: string },
  idempotencyKey?: string,
): Promise<FetchResult<CheckoutSession>> {
  const origin = typeof location !== 'undefined' ? location.origin : '';
  return platformFetchStatus<CheckoutSession>('/api/billing/credits/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': checkoutAttemptKeyForRequest(idempotencyKey) },
    body: JSON.stringify({
      packId,
      success_url: urls?.success_url ?? `${origin}/hub?credits=success`,
      cancel_url: urls?.cancel_url ?? `${origin}/hub?credits=cancel`,
    }),
  });
}

export async function openBillingPortal(returnUrl?: string): Promise<FetchResult<{ url: string }>> {
  const origin = typeof location !== 'undefined' ? location.origin : '';
  return platformFetchStatus<{ url: string }>('/api/billing/portal', {
    method: 'POST',
    body: JSON.stringify({ return_url: returnUrl ?? `${origin}/profile` }),
  });
}

export async function addBillingAddon(
  offerId: string,
  quantity = 1,
  idempotencyKey?: string,
): Promise<
  FetchResult<{ offer_id?: string; quantity?: number; url?: string; session_id?: string }>
> {
  const origin = typeof location !== 'undefined' ? location.origin : '';
  return platformFetchStatus('/api/billing/addons', {
    method: 'POST',
    headers: { 'Idempotency-Key': checkoutAttemptKeyForRequest(idempotencyKey) },
    body: JSON.stringify({
      offer_id: offerId,
      quantity,
      success_url: `${origin}/profile?billing=success`,
      cancel_url: `${origin}/profile?billing=cancel`,
    }),
  });
}

export async function removeBillingAddon(offerId: string): Promise<FetchResult<unknown>> {
  const cleanId = offerId?.trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Offer ID is required' };
  }
  return platformFetchStatus(`/api/billing/addons/${encodeURIComponent(cleanId)}`, {
    method: 'DELETE',
  });
}
