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

  // 2026-12-18: packages sync both ways — products missing from the
  // connected account (sandbox ids on the live key) are made there.
  it('packages: says how many were added to the connected Stripe account', async () => {
    syncPackages.mockReturnValue({
      unwrap: () =>
        Promise.resolve({ updated: 0, created: 11, failed: 0, pricesUpdated: 0, failures: [] }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="packages" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'success',
      message: 'Synced with Stripe — 11 packages updated (11 packages added to the connected Stripe account).',
    });
  });

  it('packages: a failure says why', async () => {
    syncPackages.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          updated: 0,
          created: 0,
          failed: 1,
          pricesUpdated: 0,
          failures: [{ packageId: 'p1', name: 'P&d Lite Plan', reason: 'Invalid API Key provided' }],
        }),
    });
    const { getByRole } = render(<SyncWithStripeButton target="packages" />);

    fireEvent.click(getByRole('button', { name: 'Sync with Stripe' }));

    await waitFor(() => expect(dispatch).toHaveBeenCalled());
    expect(toastOf()).toMatchObject({
      variant: 'warning',
      message:
        'Synced with Stripe — everything was already up to date; 1 package failed (P&d Lite Plan: Invalid API Key provided).',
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
