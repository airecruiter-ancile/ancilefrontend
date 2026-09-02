# Spec: Saved card payment in onboarding wizard

- **Slug:** `saved-card-payment`
- **Status:** Approved
- **Version:** v1.0.0
- **BRD source:** BRD-003 (Stripe billing)
- **Owner:** Frontend TL
- **Last updated:** 2026-09-02

## Problem

When a BM admin enters card details in the payment step and confirms payment, Stripe stores the card against the customer's Stripe Customer object (`setup_future_usage: 'off_session'`). However, if the admin returns to the payment step for the same customer (e.g. onboarding was paused or a retry is needed), they are forced to re-enter card details. The saved card sitting on the Stripe Customer is invisible to the UI.

## In scope

- Backend: new `GET /v1/onboarding/:customerId/payment-methods` endpoint returning saved Stripe card payment methods for the customer.
- Backend: `StripeService.listPaymentMethods(stripeCustomerId)` wrapping `stripe.customers.listPaymentMethods`.
- Backend: `OnboardingService.listPaymentMethods(customerId)` resolving the Stripe Customer ID and delegating.
- Frontend: RTK Query endpoint `useGetSavedPaymentMethodsQuery({ customerId })`.
- Frontend: Saved-card picker UI within the "Credit / Debit Card" tab of `PaymentStep.tsx`:
  - Shows each saved card with brand, last 4 digits, and expiry.
  - Selecting a saved card and clicking "Pay with saved card" confirms a new PaymentIntent client-side using the existing Stripe PM ID (no new card entry required).
  - A "Use a different card" link collapses the picker and shows the existing `PaymentElement` form for entering new card details.
- Card data never touches BM — only opaque Stripe PM IDs and display metadata (`brand`, `last4`, `expMonth`, `expYear`) flow through the API. This is a constitution hard requirement.

## Out of scope

- Deleting / detaching saved payment methods (Phase 2).
- Showing saved PMs for ACH / bank accounts.
- Customer-facing self-service portal — this feature is BM-admin only.
- Saving cards for non-onboarding payment paths.

## User stories

1. As a BM admin, when I reach the payment step for a customer who already has a saved card, I see the saved card displayed and can pay with one click.
2. As a BM admin, I can dismiss the saved-card picker and enter a new card if I want to update the payment method.
3. As a BM admin, if no saved card exists, I see the normal card entry form with no changes.

## Security constraints (constitution §Security Posture)

- The API must return **only** `{ id, brand, last4, expMonth, expYear }` per card — no full PAN, no CVC, no raw Stripe token. These fields come from Stripe's PaymentMethod object which never contains sensitive data.
- `stripeCustomerId` is internal to the backend; it is never sent to the frontend.
- The frontend never constructs a Stripe PM from raw card fields — it only calls `stripe.confirmCardPayment(clientSecret, { payment_method: savedPmId })` with an opaque Stripe PM ID.

## Data contract

### Backend response: `GET /v1/onboarding/:customerId/payment-methods`

```json
[
  {
    "id": "pm_1abc...",
    "brand": "visa",
    "last4": "4242",
    "expMonth": 12,
    "expYear": 2028
  }
]
```

- Returns `[]` if the customer has no Stripe Customer ID yet or no saved card PMs.
- Returns `404` if `customerId` does not resolve to a known customer.

### Frontend type: `SavedPaymentMethod`

```ts
export interface SavedPaymentMethod {
  id: string;       // Stripe PM ID (opaque)
  brand: string;    // 'visa' | 'mastercard' | 'amex' | ...
  last4: string;    // 4-digit string
  expMonth: number;
  expYear: number;
}
```

## Mutation contract (frontend)

Paying with a saved card uses the existing two-step flow:

1. `createPaymentIntent({ customerId })` → `{ clientSecret }` (existing endpoint, unchanged)
2. `stripe.confirmCardPayment(clientSecret, { payment_method: savedPmId })` (client-side Stripe.js)
3. On success: `recordOnboardingPayment({ customerId, paymentMethodId: savedPmId })` (existing endpoint, unchanged)

No new backend mutation is required.

## UX

- Saved cards appear **above** the PaymentElement when `savedPMs.length > 0`.
- Each card renders as a selectable row: `[radio] Visa •••• 4242  12/28`.
- First card is pre-selected by default.
- CTA label: "Pay with saved card" (replaces "Submit Payment" when a saved card is selected).
- "Enter a different card →" text link below the list opens the `PaymentElement` form (saved-card section hides).
- When entering a new card, the CTA returns to "Submit Payment".
- Loading state: skeleton rows while PM list is fetching.
- Error state: if listing PMs fails, fall through to normal card entry form (degrade gracefully — do not block payment).

## Test plan

**Backend unit (Jest):**
- `SC-B1` — `listPaymentMethods`: customer not found → throws `NotFoundException`.
- `SC-B2` — `listPaymentMethods`: customer has no Stripe Customer ID → returns `[]`.
- `SC-B3` — `listPaymentMethods`: Stripe returns two cards → service returns mapped `SavedPaymentMethod[]`.

**Frontend (tsc --noEmit):**
- Zero TypeScript errors after implementing the new query and updated `PaymentStep.tsx`.

## Success criteria

- `GET /v1/onboarding/:customerId/payment-methods` is callable and returns correct shape.
- All 3 backend unit tests pass GREEN.
- `tsc --noEmit` reports zero errors on the frontend.
- Happy path (existing tests for `recordPayment` are not broken).
