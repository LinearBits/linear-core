/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddonPurchase, Paywall } from './components';
import type { BillingOffer } from './types';

const mocks = vi.hoisted(() => ({
  addAddon: vi.fn(),
  startOfferCheckout: vi.fn(),
  startPlanCheckout: vi.fn(),
  allowed: false,
  meError: false,
  includeMe: false,
  me: null as { plan_id: string } | null,
}));

vi.mock('./EntitlementsProvider', () => ({
  useOptionalEntitlements: () =>
    mocks.includeMe ? { meError: mocks.meError, me: mocks.me } : { meError: mocks.meError },
  useEntitlementsContext: () => ({
    can: () => mocks.allowed,
    minPlan: () => 'pro' as const,
    planName: () => 'Pro',
  }),
}));
vi.mock('./hooks', () => ({
  useUpgrade: () => ({
    addAddon: (...args: unknown[]) => mocks.addAddon(...args),
    startOfferCheckout: (...args: unknown[]) => mocks.startOfferCheckout(...args),
    startPlanCheckout: (...args: unknown[]) => mocks.startPlanCheckout(...args),
    billingEnabled: true,
  }),
}));

const recurringOffer: BillingOffer = {
  id: 'extra-seats',
  kind: 'addon_recurring',
  title: 'Extra seats',
  description: 'Add seats to the subscription.',
  price_cents: 500,
  max_quantity: 10,
  sort_order: 1,
};

describe('Paywall', () => {
  afterEach(() => cleanup());

  it('does not start checkout while the plan has not loaded', () => {
    mocks.includeMe = true;
    mocks.me = null;
    render(<Paywall entitlement="premium_content" />);
    const button = screen.getByRole('button', { name: 'Upgrade to Pro' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText('Checking your plan…')).toBeTruthy();
    fireEvent.click(button);
    expect(mocks.startPlanCheckout).not.toHaveBeenCalled();
  });

  it('does not start checkout when billing could not be read', () => {
    mocks.meError = true;
    render(<Paywall entitlement="premium_content" />);
    const button = screen.getByRole('button', { name: 'Upgrade to Pro' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText(/Nothing was charged/)).toBeTruthy();
    fireEvent.click(button);
    expect(mocks.startPlanCheckout).not.toHaveBeenCalled();
  });
});

describe('AddonPurchase', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    mocks.addAddon.mockReset();
    mocks.startOfferCheckout.mockReset();
    mocks.meError = false;
    mocks.includeMe = false;
    mocks.me = null;
    mocks.allowed = false;
    mocks.startPlanCheckout.mockReset();
  });

  it('does not buy an add-on while the plan has not loaded', () => {
    mocks.includeMe = true;
    mocks.me = null;
    render(<AddonPurchase offer={recurringOffer} />);
    const button = screen.getByRole('button', { name: 'Add to subscription' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText('Checking your plan…')).toBeTruthy();
    fireEvent.click(button);
    expect(mocks.addAddon).not.toHaveBeenCalled();
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
  });

  it('does not buy an add-on when billing could not be read', () => {
    mocks.meError = true;
    render(<AddonPurchase offer={recurringOffer} />);
    const button = screen.getByRole('button', { name: 'Add to subscription' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText(/Nothing was charged/)).toBeTruthy();
    fireEvent.click(button);
    expect(mocks.addAddon).not.toHaveBeenCalled();
  });

  it('coalesces same-tick actions and never falls through to a second checkout operation', async () => {
    let finish!: (ok: boolean) => void;
    mocks.addAddon.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<AddonPurchase offer={recurringOffer} />);
    const button = screen.getByRole('button', { name: 'Add to subscription' });

    act(() => {
      button.click();
      button.click();
    });

    expect(mocks.addAddon).toHaveBeenCalledOnce();
    finish(false);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not update this add-on. Try again.',
    );
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Add to subscription' }));
    await waitFor(() => expect(mocks.addAddon).toHaveBeenCalledTimes(2));
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
  });
});
