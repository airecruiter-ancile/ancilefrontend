// Test plan: Stripe payment failure-recovery scenarios — frontend half
// (TC-PAY-02, TC-PAY-04, TC-PAY-05). See the backend test file
// (ancilebackend/src/infrastructure/stripe/stripe-payment-failure-recovery.spec.ts)
// for the full context on which TC-PAY scenarios exist vs. don't in this
// codebase, confirmed by direct code audit before any test was written.
//
// TC-PAY-04 (card declined — precise user-facing error, no stack trace):
// EXISTS and is tested for real below. CardForm's handleSubmit renders
// `chargeError.message` (Stripe's own user-safe decline text) verbatim, and
// `onSubmit` (which is what ultimately leads to the backend's recordPayment
// call) is never invoked on a decline.
//
// TC-PAY-02 (frontend polls/retrieves PaymentIntent status after a 3DS
// redirect) and TC-PAY-05 (3DS/SCA handleCardAction flow) — DOES NOT EXIST.
// Confirmed via direct reading of CardForm's handleSubmit (PaymentStep.tsx):
// stripe.confirmCardPayment() is awaited once and only ever branches on a
// synchronous `error` field — there is no check for `paymentIntent.status
// === 'requires_action'`, no `stripe.handleCardAction` call, no
// `retrievePaymentIntent` polling, and no redirect-return handling anywhere
// in this component or file. The last test in this file documents that gap
// directly: a PaymentIntent resolving to `requires_action` (no `error`
// field — exactly what Stripe returns for a 3DS challenge) is currently
// treated as if the payment succeeded outright, which is the real,
// confirmed (incomplete) behavior — not what TC-PAY-05 asked to verify.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CardForm } from './PaymentStep';

const confirmCardPayment = vi.fn();
const confirmSetup = vi.fn();
// Stable object references across renders — CardForm's own footer-publish
// effect depends on `[..., stripe, elements]`, so a mock returning a fresh
// object literal every call would make that effect re-run (and re-call
// onFooterChange -> setState) on every single render, infinite-looping. The
// real useStripe()/useElements() hooks are referentially stable for the
// same reason; this mirrors that.
const stripeMockHandle = { confirmCardPayment, confirmSetup };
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
        paymentClientSecret="pi_test_1_secret_abc"
        onFooterChange={setFooter}
      />
      {footer}
    </>
  );
}

function renderCardForm(onSubmit: (v: unknown) => void = vi.fn()) {
  render(<CardFormHarness onSubmit={onSubmit} />);
}

describe('TC-PAY-04: CardForm renders the precise Stripe-provided decline message, never a stack trace, and never submits', () => {
  it('a card_declined error (e.g. simulating Stripe test card 4000 0000 0000 0002) renders chargeError.message verbatim and does not call onSubmit', async () => {
    confirmSetup.mockResolvedValue({ setupIntent: { payment_method: 'pm_test_1' } });
    confirmCardPayment.mockResolvedValue({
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
    confirmSetup.mockResolvedValue({ setupIntent: { payment_method: 'pm_test_1' } });
    confirmCardPayment.mockResolvedValue({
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
    confirmSetup.mockResolvedValue({ setupIntent: { payment_method: 'pm_test_1' } });
    confirmCardPayment.mockResolvedValue({
      error: { type: 'card_error', code: 'expired_card', message: 'Your card has expired.' },
    });
    renderCardForm();

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(screen.getByText(/your card has expired\. please try again\./i)).toBeInTheDocument();
    });
  });

  it('falls back to a generic message when Stripe omits one entirely (never a raw/undefined value)', async () => {
    confirmSetup.mockResolvedValue({ setupIntent: { payment_method: 'pm_test_1' } });
    confirmCardPayment.mockResolvedValue({
      error: { type: 'card_error', code: 'card_declined' }, // no `message` field
    });
    renderCardForm();

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    await waitFor(() => {
      expect(screen.getByText(/payment failed\. please try again\./i)).toBeInTheDocument();
    });
  });
});

describe('TC-PAY-02 / TC-PAY-05 (gap documentation): a PaymentIntent requiring 3DS/SCA is currently treated as a successful payment', () => {
  it('confirmCardPayment resolving with status "requires_action" and no error field proceeds exactly like a successful charge — there is no requires_action branch to intercept it', async () => {
    confirmSetup.mockResolvedValue({ setupIntent: { payment_method: 'pm_test_1' } });
    // This is genuinely what Stripe returns when a card requires 3D Secure
    // authentication and `confirmCardPayment` is called without a 3DS
    // handler already wired up — no `error`, but the PaymentIntent is NOT
    // actually complete.
    confirmCardPayment.mockResolvedValue({
      paymentIntent: { id: 'pi_test_1', status: 'requires_action', payment_method: 'pm_test_1' },
    });
    const onSubmit = vi.fn();
    renderCardForm(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: /submit payment/i }));

    // Confirms the gap: the component moves straight to its "Payment
    // successful" confirmation state — nothing here recognizes that the
    // PaymentIntent is still mid-authentication (status: requires_action,
    // not succeeded), nothing surfaces a 3DS challenge UI, and no error is
    // shown. A real successful charge produces this exact same UI state.
    await waitFor(() => {
      expect(screen.getByText(/payment successful/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/declined|failed|action required|authenticate/i),
    ).not.toBeInTheDocument();

    // Clicking "Next" (the real flow's second, deliberate step) then calls
    // onSubmit with the unauthenticated payment method — proceeding as if
    // the charge were genuinely complete.
    await userEvent.click(screen.getByRole('button', { name: /^next$/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'card', paymentMethodId: 'pm_test_1' }),
      );
    });
    expect(screen.queryByText(/declined|failed|action required|authenticate/i)).not.toBeInTheDocument();
  });
});
