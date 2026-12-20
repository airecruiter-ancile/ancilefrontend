import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BillingDetailsStep } from './BillingDetailsStep';

// 2026-12-20: an added facility's billing is already set — shown, not
// changeable; Continue just moves on to Payment.

const pkg = {
  selections: [
    { packageId: 'p46', packageName: 'P&d Essential Plan', billingCycle: 'monthly' as const, price: 1199, backendProductIds: [], isMain: true },
  ],
};

describe('BillingDetailsStep — locked', () => {
  it('shows the billing read-only and Continue still moves on', async () => {
    const onSubmit = vi.fn();
    render(
      <BillingDetailsStep
        pkg={pkg}
        initial={{ billingEmail: 'billing@lakeside.com', notes: 'PO 7781' }}
        locked
        onSubmit={onSubmit}
        onBack={vi.fn()}
      />,
    );

    const email = screen.getByLabelText(/Billing email/);
    expect(email).toHaveValue('billing@lakeside.com');
    expect(email).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/Billing notes/)).toHaveAttribute('readonly');
    expect(screen.getByDisplayValue('Monthly')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/ }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        { billingEmail: 'billing@lakeside.com', notes: 'PO 7781' },
        expect.anything(),
      ),
    );
  });
});
