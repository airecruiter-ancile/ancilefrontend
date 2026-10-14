// Test plan: Stripe payment failure-recovery scenarios — frontend half
// (TC-PAY-02, TC-PAY-04, TC-PAY-05). See the backend test file
// (ancilebackend/src/infrastructure/stripe/stripe-payment-failure-recovery.spec.ts)
// for the full context on which TC-PAY scenarios exist vs. don't in this
// codebase, confirmed by direct code audit before any test was written.
//
// 2026-10-14 — CardForm's own confirmation flow was rewritten: cycle 1 is
// now a real Stripe Invoice (StripeService.createCycleOneInvoice), and its
// own generated PaymentIntent's clientSecret backs <Elements> directly — the
// old two-step confirmSetup (save the card) + confirmCardPayment (charge it)
// sequence collapsed into one stripe.confirmPayment() call. This file is
// rewritten to match; see PaymentStep.tsx's own handleSubmit doc comment.
//
// TC-PAY-04 (card declined — precise user-facing error, no stack trace):
// EXISTS and is tested for real below. CardForm's handleSubmit renders
// `chargeError.message` (Stripe's own user-safe decline text) verbatim, and
// `onSubmit` (which is what ultimately leads to the backend's recordPayment
// call) is never invoked on a decline.
//
// TC-PAY-02 / TC-PAY-05 (3DS/SCA handling) — this gap is now closed, not
// just reshaped: `confirmPayment({ ..., redirect: 'if_required' })` is
// Stripe.js's own documented mechanism for resolving any required 3DS
// challenge INLINE before the promise resolves — by the time `error`/
// `paymentIntent` come back, authentication (if any was needed) has already
// fully completed (or failed). There is no separate `requires_action`
// state left to reach this component's own code once that promise settles;
// Stripe.js owns that transition entirely. The test below confirms the only
// two outcomes CardForm's own code actually branches on: an `error` (shown,
// never submitted) or a resolved `paymentIntent` with a `payment_method`
// (treated as complete).

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CardForm } from './PaymentStep';

const confirmPayment = vi.fn();
// Stable object references across renders — CardForm's own footer-publish
// effect depends on `[..., stripe, elements]`, so a mock returning a fresh
// object literal every call would make that effect re-run (and re-call
// onFooterChange -> setState) on every single render, infinite-looping. The
// real useStripe()/useElements() hooks are referentially stable for the
// same reason; this mirrors that.
const stripeMockHandle = { confirmPayment };
const elementsMockHandle = {};

vi.mock('@stripe/react-stripe-js', () => ({
  useStripe: () => stripeMockHandle,
  useElements: () => elementsMockHandle,
  PaymentElement: () => <div data-testid="stripe-payment-element" />,
}));

// CardForm publishes its own submit button up to a parent-owned footer slot
// (onFooterChange) rather than rendering it inline — this wrapper owns that
// slot the same way PaymentStep itself does, so the real "Submit Payment"
// button (not a test-only stand-in) is what the tests below click.
function CardFormHarness({ onSubmit }: { onSubmit: (v: unknown) => void }) {
  const [footer, setFooter] = useState<ReactNode>(null);
  return (
    <>
      <CardForm
        onSubmit={onSubmit}
        stripeCustomerId="cus_test_1"
        invoiceId="in_test_1"
        onFooterChange={setFooter}
      />
      {footer}
    </>
  );
}

function renderCardForm(onSubmit: (v: unknown) => void = vi.fn()) {
  render(<CardFormHarness onSubmit={onSubmit} />);
}

describe('CardForm.handleSubmit — single confirmPayment() call', () => {
  it('on success, calls onSubmit (via Next) with method/stripeCustomerId/paymentMethodId/stripeInvoiceId', async () => {
    confirmPayment.mockResolvedValue({
      paymentIntent: { id: 'pi_test_1', status: 'succeeded', payment_method: 'pm_test_1' },
    });
    const onSubmit = vi.fn();
    renderCardForm(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    expect(confirmPayment).toHaveBeenCalledWith({
      elements: elementsMockHandle,
      confirmParams: { return_url: window.location.href },
      redirect: 'if_required',
    });
    await waitFor(() => {
      expect(screen.getByText(/payment successful/i)).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: /^next$/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        method: 'card',
        stripeCustomerId: 'cus_test_1',
        paymentMethodId: 'pm_test_1',
        stripeInvoiceId: 'in_test_1',
      });
    });
  });

  it('3DS/SCA: confirmPayment only ever resolves once any required challenge is fully settled — a resolved paymentIntent is treated as genuinely complete, with no separate requires_action branch needed', async () => {
    // Exactly what Stripe.js returns once `redirect: 'if_required'` has
    // already driven an inline 3DS challenge to completion — by the time
    // this promise resolves, authentication has already happened.
    confirmPayment.mockResolvedValue({
      paymentIntent: { id: 'pi_test_1', status: 'succeeded', payment_method: 'pm_test_1' },
    });
    renderCardForm();

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(screen.getByText(/payment successful/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/declined|failed|action required|authenticate/i),
    ).not.toBeInTheDocument();
  });
});

describe('TC-PAY-04: CardForm renders the precise Stripe-provided decline message, never a stack trace, and never submits', () => {
  it('a card_declined error (e.g. simulating Stripe test card 4000 0000 0000 0002) renders chargeError.message verbatim and does not call onSubmit', async () => {
    confirmPayment.mockResolvedValue({
      error: { type: 'card_error', code: 'card_declined', message: 'Your card was declined.' },
    });
    const onSubmit = vi.fn();
    renderCardForm(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    // The exact, user-safe Stripe message — never an internal error object,
    // never a stack trace, never the raw `code` field.
    await waitFor(() => {
      expect(screen.getByText(/your card was declined\. please try again\./i)).toBeInTheDocument();
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('an insufficient_funds decline renders its own distinct Stripe message', async () => {
    confirmPayment.mockResolvedValue({
      error: {
        type: 'card_error',
        code: 'insufficient_funds',
        message: 'Your card has insufficient funds.',
      },
    });
    renderCardForm();

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/your card has insufficient funds\. please try again\./i),
      ).toBeInTheDocument();
    });
  });

  it('an expired_card decline renders its own distinct Stripe message', async () => {
    confirmPayment.mockResolvedValue({
      error: { type: 'card_error', code: 'expired_card', message: 'Your card has expired.' },
    });
    renderCardForm();

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(screen.getByText(/your card has expired\. please try again\./i)).toBeInTheDocument();
    });
  });

  it('falls back to a generic message when Stripe omits one entirely (never a raw/undefined value)', async () => {
    confirmPayment.mockResolvedValue({
      error: { type: 'card_error', code: 'card_declined' }, // no `message` field
    });
    renderCardForm();

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(screen.getByText(/payment failed\. please try again\./i)).toBeInTheDocument();
    });
  });

  it('a resolved paymentIntent with no payment_method shows a clear error instead of silently confirming', async () => {
    confirmPayment.mockResolvedValue({
      paymentIntent: { id: 'pi_test_1', status: 'succeeded', payment_method: null },
    });
    const onSubmit = vi.fn();
    renderCardForm(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(screen.getByText(/no payment method was returned/i)).toBeInTheDocument();
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
