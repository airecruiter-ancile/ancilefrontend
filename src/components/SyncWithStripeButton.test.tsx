import { fireEvent, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SyncWithStripeButton } from './SyncWithStripeButton';

// 2026-12-17: "Sync with Stripe" also takes prices / billed amounts from
// Stripe, and says when linked records aren't in the connected account
// (e.g. ids synced against live, read with sandbox keys).

const dispatch = vi.fn();
const syncSubscriptions = vi.fn();
const syncPackages = vi.fn();
const syncInvoices = vi.fn();

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/subscriptions/api', () => ({
  useSyncSubscriptionsWithStripeMutation: () => [syncSubscriptions, { isLoading: false }],
}));
vi.mock('@/features/products/api', () => ({
  useSyncPackagesWithStripeMutation: () => [syncPackages, { isLoading: false }],
}));
vi.mock('@/features/billing/api', () => ({
  useSyncInvoicesWithStripeMutation: () => [syncInvoices, { isLoading: false }],
}));

const toastOf = () => dispatch.mock.calls[0]?.[0]?.payload as { variant: string; message: string };

describe('SyncWithStripeButton', () => {
  beforeEach(() => {
    dispatch.mockReset();
    syncSubscriptions.mockReset();
    syncPackages.mockReset();
    syncInvoices.mockReset();
  });

  it('subscriptions: counts amounts taken from Stripe', async () => {
    syncSubscriptions.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          statusCorrected: 1,
          planCorrected: 0,
          paymentMethodCorrected: 0,
          amountCorrected: 2,
          notInStripe: 0,
        }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="subscriptions" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'success',
      message: 'Synced with Stripe — 3 subscriptions updated (2 amounts taken from Stripe).',
    });
  });

  it('subscriptions: warns about ones not in the connected Stripe account', async () => {
    syncSubscriptions.mockReturnValue({
      unwrap: () =>
        Promise.resolve({ statusCorrected: 0, planCorrected: 0, amountCorrected: 0, notInStripe: 4 }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="subscriptions" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'warning',
      message:
        'Synced with Stripe — everything was already up to date; 4 subscriptions not found in the connected Stripe account.',
    });
  });

  it('packages: counts prices taken from Stripe', async () => {
    syncPackages.mockReturnValue({
      unwrap: () => Promise.resolve({ updated: 1, failed: 0, pricesUpdated: 1 }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="packages" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'success',
      message: 'Synced with Stripe — 1 package updated (1 price taken from Stripe).',
    });
  });

  it('invoices: counts new and updated invoices', async () => {
    syncInvoices.mockReturnValue({
      unwrap: () => Promise.resolve({ created: 5, updated: 2, notInStripe: 0, failed: 0 }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="invoices" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'success',
      message: 'Synced with Stripe — 7 invoices updated (5 new).',
    });
  });

  it('invoices: subscriptions not in the connected account are named as subscriptions', async () => {
    syncInvoices.mockReturnValue({
      unwrap: () => Promise.resolve({ created: 0, updated: 0, notInStripe: 2, failed: 1 }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="invoices" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'warning',
      message:
        'Synced with Stripe — everything was already up to date; 3 subscriptions not found in the connected Stripe account.',
    });
  });
});
