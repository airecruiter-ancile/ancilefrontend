import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StripeLinkCandidate } from '@/features/subscriptions/api';
import type { Subscription } from '@/types/domain';

import { LinkToStripeDialog } from './LinkToStripeDialog';

// 2026-12-17: "Link to Stripe" — staff pick which Stripe subscription a
// migrated (ATS) subscription is: two companies on will@spartanlgx.com share
// one Stripe customer with an active and a cancelled subscription.

const dispatch = vi.fn();
const link = vi.fn();
const unlink = vi.fn();
let candidates: StripeLinkCandidate[] = [];

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/subscriptions/api', () => ({
  useGetStripeLinkCandidatesQuery: () => ({
    data: { emails: ['will@spartanlgx.com'], linkedStripeSubscriptionId: null, candidates },
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useLinkSubscriptionToStripeMutation: () => [link, { isLoading: false }],
  useUnlinkSubscriptionFromStripeMutation: () => [unlink, { isLoading: false }],
}));

const candidate = (overrides: Partial<StripeLinkCandidate> = {}): StripeLinkCandidate => ({
  stripeSubscriptionId: 'sub_active',
  stripeCustomerId: 'cus_will',
  status: 'active',
  startDate: '2026-11-24T12:56:00.000Z',
  canceledAt: null,
  currentPeriodEnd: '2026-12-24T12:56:00.000Z',
  amount: 514,
  currency: 'usd',
  interval: 'month',
  paymentMethodType: 'card',
  current: false,
  linkedTo: null,
  customerLinkedTo: null,
  ...overrides,
});

const subscription = (overrides: Partial<Subscription> = {}): Subscription =>
  ({
    id: 'sub-uuid',
    clientName: 'Centurion x Spartan Logistics',
    planName: 'Linehaul Essential Plan',
    source: 'ATS_MIGRATION',
    ...overrides,
  }) as Subscription;

const ok = () => ({ unwrap: () => Promise.resolve({}) });

describe('LinkToStripeDialog', () => {
  beforeEach(() => {
    dispatch.mockReset();
    link.mockReset().mockReturnValue(ok());
    unlink.mockReset().mockReturnValue(ok());
  });

  it('lists the Stripe subscriptions; one held by another client needs the move confirmed', async () => {
    candidates = [
      candidate({ linkedTo: { subscriptionId: 'ag', clientName: 'AG Logistics' } }),
      candidate({
        stripeSubscriptionId: 'sub_old',
        status: 'canceled',
        canceledAt: '2026-11-20T00:00:00.000Z',
      }),
    ];
    render(<LinkToStripeDialog subscription={subscription()} open onOpenChange={vi.fn()} />);

    expect(screen.getByText('Looked up in Stripe: will@spartanlgx.com')).toBeInTheDocument();
    expect(screen.getByText('Linked to AG Logistics')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Active sub_active' }));
    const linkButton = screen.getByRole('button', { name: 'Link' });
    expect(linkButton).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(linkButton);

    await waitFor(() =>
      expect(link).toHaveBeenCalledWith({
        id: 'sub-uuid',
        stripeSubscriptionId: 'sub_active',
        move: true,
      }),
    );
  });

  it('links a cancelled one straight away when nobody has it', async () => {
    candidates = [candidate({ stripeSubscriptionId: 'sub_old', status: 'canceled' })];
    const onOpenChange = vi.fn();
    render(<LinkToStripeDialog subscription={subscription()} open onOpenChange={onOpenChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Canceled sub_old' }));
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));

    await waitFor(() =>
      expect(link).toHaveBeenCalledWith({ id: 'sub-uuid', stripeSubscriptionId: 'sub_old' }),
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('a linked subscription can be unlinked', async () => {
    candidates = [candidate({ current: true })];
    render(
      <LinkToStripeDialog
        subscription={subscription({ stripeSubscriptionId: 'sub_active' })}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Current link')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unlink from Stripe' }));

    await waitFor(() => expect(unlink).toHaveBeenCalledWith({ id: 'sub-uuid' }));
  });
});
