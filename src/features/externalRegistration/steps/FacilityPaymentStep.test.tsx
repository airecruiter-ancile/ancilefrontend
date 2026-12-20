import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FacilityPaymentStep } from './FacilityPaymentStep';

// 2026-12-18: ATS Funnl "Add a facility" link — pay with a card the company
// already has on Stripe: pick it, see what's due, pay.
// 2026-12-20, UAT: never the new-card form here — every saved card in a list
// ("Use this card"), or "No payment method on file" when there is none.

let cards: { id: string; brand: string; last4: string; expMonth: number; expYear: number }[] = [];
let listState: { isLoading?: boolean; isError?: boolean } = {};
const refetch = vi.fn();
const preview = vi.fn();
const charge = vi.fn();
const quote = {
  currency: 'usd',
  paymentMethodType: 'card',
  packageSubtotalCents: 119900,
  setupFeeCents: 0,
  cardFeeCents: 3597,
  subtotalCents: 123497,
  creditAvailableCents: 0,
  creditAppliedCents: 0,
  totalDueCents: 123497,
  remainingCreditCents: 0,
};

vi.mock('../api', () => ({
  useGetFacilityPaymentMethodsQuery: () => ({
    data: cards,
    isLoading: listState.isLoading ?? false,
    isError: listState.isError ?? false,
    refetch,
  }),
  usePreviewFacilityPaymentMutation: () => [preview],
  useChargeFacilityPaymentMutation: () => [charge],
}));

describe('FacilityPaymentStep', () => {
  beforeEach(() => {
    cards = [
      { id: 'pm_visa', brand: 'visa', last4: '4242', expMonth: 4, expYear: 2028 },
      { id: 'pm_amex', brand: 'amex', last4: '0005', expMonth: 1, expYear: 2029 },
      { id: 'pm_mc', brand: 'mastercard', last4: '4444', expMonth: 9, expYear: 2030 },
    ];
    listState = {};
    preview.mockReset().mockReturnValue({ unwrap: () => Promise.resolve(quote) });
    charge.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ ...quote, status: 'paid' }) });
  });

  it('lists every saved card, each with "Use this card"', () => {
    render(<FacilityPaymentStep token="tok" onPaid={vi.fn()} />);

    expect(screen.getByText('visa •••• 4242')).toBeInTheDocument();
    expect(screen.getByText('amex •••• 0005')).toBeInTheDocument();
    expect(screen.getByText('mastercard •••• 4444')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Use this card' })).toHaveLength(3);
  });

  it('"Use this card" shows what is due under that card; paying takes it and moves on', async () => {
    const onPaid = vi.fn();
    render(<FacilityPaymentStep token="tok" onPaid={onPaid} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Use this card' })[1] as HTMLElement);
    await waitFor(() => expect(preview).toHaveBeenCalledWith({ token: 'tok', paymentMethodId: 'pm_amex' }));
    expect(await screen.findByText('$1,234.97')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pay \$1,234\.97/ }));

    await waitFor(() => expect(charge).toHaveBeenCalledWith({ token: 'tok', paymentMethodId: 'pm_amex' }));
    await waitFor(() => expect(onPaid).toHaveBeenCalled());
  });

  it('a decline is shown and nothing moves on', async () => {
    charge.mockReturnValue({
      unwrap: () => Promise.reject({ status: 402, data: { message: 'Your card was declined.' } }),
    });
    const onPaid = vi.fn();
    render(<FacilityPaymentStep token="tok" onPaid={onPaid} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Use this card' })[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: /Pay \$/ }));

    expect(await screen.findByText('Your card was declined.')).toBeInTheDocument();
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('no saved card: "No payment method on file" — never a new-card form', () => {
    cards = [];
    render(<FacilityPaymentStep token="tok" onPaid={vi.fn()} />);

    expect(screen.getByText('No payment method on file')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use this card' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Card number/i)).not.toBeInTheDocument();
  });

  it('the cards could not be loaded: says so, with Retry', () => {
    cards = [];
    listState = { isError: true };
    render(<FacilityPaymentStep token="tok" onPaid={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(screen.getByText("Couldn't load your saved cards")).toBeInTheDocument();
    expect(refetch).toHaveBeenCalled();
  });

  it('Back goes to the (view-only) billing step', () => {
    const onBack = vi.fn();
    render(<FacilityPaymentStep token="tok" onPaid={vi.fn()} onBack={onBack} />);

    fireEvent.click(screen.getByRole('button', { name: /Back/ }));

    expect(onBack).toHaveBeenCalled();
  });
});
