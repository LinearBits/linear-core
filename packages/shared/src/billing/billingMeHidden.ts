/**
 * `/api/billing/me` answers 403 with this message while an admin views the app
 * as another account. That is a policy, not an outage: the plan is withheld on
 * purpose, and nothing should ask the viewer to retry.
 *
 * Its own module so tests that mock `./api` keep the sentinel check intact.
 */
export const BILLING_ME_HIDDEN_ERROR = 'hidden while impersonating';

export interface BillingMeHidden {
  readonly hidden: true;
}

export const BILLING_ME_HIDDEN: BillingMeHidden = Object.freeze({ hidden: true });

export function isBillingMeHidden(value: unknown): value is BillingMeHidden {
  return value === BILLING_ME_HIDDEN;
}
