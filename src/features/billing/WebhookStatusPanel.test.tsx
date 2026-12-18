import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WebhookEvent } from '@/types/domain';

import { WebhookStatusPanel } from './WebhookStatusPanel';

// 2026-12-18: Billing → Stripe webhooks — delivery health, then recent
// deliveries as a timeline in plain words.

const dispatch = vi.fn();
const retry = vi.fn();
let events: WebhookEvent[] = [];

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/billing/api', () => ({
  useGetWebhookEventsQuery: () => ({ data: events, isLoading: false, isError: false, refetch: vi.fn() }),
  useRetryWebhookDeliveryMutation: () => [retry, { isLoading: false }],
}));

const event = (overrides: Partial<WebhookEvent> = {}): WebhookEvent => ({
  id: 'evt_1',
  type: 'invoice.payment_failed',
  receivedAt: '2026-12-18T14:31:00Z',
  status: 'delivered',
  attemptCount: 1,
  relatedClientName: 'Warrior Logistics',
  ...overrides,
});

describe('WebhookStatusPanel', () => {
  beforeEach(() => {
    retry.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) });
    events = [event(), event({ id: 'evt_2', type: 'invoice.paid' })];
  });

  it('all delivered: up to date, how many on the first attempt', () => {
    render(<WebhookStatusPanel />);

    expect(screen.getByText('All webhooks up to date')).toBeInTheDocument();
    expect(screen.getByText('2/2 delivered on the first attempt.')).toBeInTheDocument();
  });

  it('each delivery in words, with its client and status', () => {
    render(<WebhookStatusPanel />);

    const item = screen.getByText('Invoice payment failed').closest('li') as HTMLElement;
    expect(within(item).getByText('Warrior Logistics')).toBeInTheDocument();
    expect(within(item).getByText('Delivered')).toBeInTheDocument();
  });

  it('a delivery opens to its Stripe event type and attempts', () => {
    render(<WebhookStatusPanel />);

    fireEvent.click(screen.getByText('Invoice paid'));
    const item = screen.getByText('Invoice paid').closest('li') as HTMLElement;
    expect(within(item).getByText('invoice.paid')).toBeVisible();
    expect(within(item).getByText(/Attempt 1/)).toBeInTheDocument();
  });

  it('a failed delivery: flagged at the top with Retry', async () => {
    events = [event({ id: 'evt_bad', status: 'failed', attemptCount: 3, message: 'Timed out' })];
    render(<WebhookStatusPanel />);

    expect(screen.getByText('Webhook delivery failed')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Retry/ })[0] as HTMLElement);

    await waitFor(() => expect(retry).toHaveBeenCalledWith({ eventId: 'evt_bad' }));
  });
});
