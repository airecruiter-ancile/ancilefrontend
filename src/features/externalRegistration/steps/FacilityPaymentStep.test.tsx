import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FacilityPaymentStep } from './FacilityPaymentStep';

// 2026-12-18: ATS Funnl "Add a facility" link — pay with a card the company
// already has on Stripe: pick it, see what's due, pay.

let cards: { id: string; brand: string; last4: string; expMonth: number; expYear: number }[] = [];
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
  useGetFacilityPaymentMethodsQuery: () => ({ data: cards, isLoading: false, isError: false }),
  usePreviewFacilityPaymentMutation: () => [preview],
  useChargeFacilityPaymentMutation: () => [charge],
}));

describe('FacilityPaymentStep', () => {
  beforeEach(() => {
    cards = [
      { id: 'pm_visa', brand: 'visa', last4: '4242', expMonth: 4, expYear: 2028 },
      { id: 'pm_amex', brand: 'amex', last4: '0005', expMonth: 1, expYear: 2029 },
    ];
    preview.mockReset().mockReturnValue({ unwrap: () => Promise.resolve(quote) });
    charge.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ ...quote, status: 'paid' }) });
  });

  it('lists the saved cards', () => {
    render(<FacilityPaymentStep token="tok" onPaid={vi.fn()} fallback={null} />);

    expect(screen.getByText(/visa •••• 4242/i)).toBeInTheDocument();
    expect(screen.getByText(/amex •••• 0005/i)).toBeInTheDocument();
  });

  it('picking a card shows what is due; paying takes it and moves on', async () => {
    const onPaid = vi.fn();
    render(<FacilityPaymentStep token="tok" onPaid={onPaid} fallback={null} />);

    fireEvent.click(screen.getByRole('radio', { name: /amex •••• 0005/i }));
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
    render(<FacilityPaymentStep token="tok" onPaid={onPaid} fallback={null} />);

    fireEvent.click(screen.getByRole('radio', { name: /visa •••• 4242/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Pay \$/ }));

    expect(await screen.findByText('Your card was declined.')).toBeInTheDocument();
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('no saved card: the usual card form instead', () => {
    cards = [];
    render(<FacilityPaymentStep token="tok" onPaid={vi.fn()} fallback={<p>New card form</p>} />);

    expect(screen.getByText('New card form')).toBeInTheDocument();
  });
});
