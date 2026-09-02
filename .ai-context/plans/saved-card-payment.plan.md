# Plan: Saved card payment in onboarding wizard

- **Spec:** `saved-card-payment.spec.md`
- **Status:** In progress
- **Date:** 2026-09-02

## Implementation order

### Phase 1 — Backend

**T1. `StripeService.listPaymentMethods`**
- File: `c:\project\ancile\ancilebackend\src\infrastructure\stripe\stripe.service.ts`
- Add method: `listPaymentMethods(stripeCustomerId: string): Promise<SavedCard[]>`
- Calls `this.stripe.customers.listPaymentMethods(stripeCustomerId, { type: 'card', limit: 10 })`
- Maps each PM to `{ id, brand, last4, expMonth, expYear }` from `pm.card`
- Define local interface `SavedCard` in the same file

**T2. `OnboardingService.listPaymentMethods`**
- File: `c:\project\ancile\ancilebackend\src\modules\onboarding\onboarding.service.ts`
- Add method: `listPaymentMethods(customerId: string): Promise<SavedCard[]>`
- Fetch customer via `CustomerService.getById(customerId)` — throws `NotFoundException` if not found
- If `customer.stripeCustomerId` is null/undefined → return `[]`
- Otherwise call `stripe.listPaymentMethods(customer.stripeCustomerId)`

**T3. `OnboardingController` endpoint**
- File: `c:\project\ancile\ancilebackend\src\modules\onboarding\onboarding.controller.ts`
- Add: `GET /:customerId/payment-methods` → `@Get(':customerId/payment-methods')`
- Returns `service.listPaymentMethods(customerId)`
- Wrap with `@ResponseMessage('Payment methods retrieved')` and `@ApiOkResponse`

**T4. Backend tests** (write before T2 implementation using mocks)
- File: `c:\project\ancile\ancilebackend\src\modules\onboarding\onboarding.saved-cards.service.spec.ts`
- SC-B1: customer not found → NotFoundException
- SC-B2: customer found, no stripeCustomerId → returns []
- SC-B3: customer found, Stripe returns 2 cards → returns mapped SavedCard[]
- Run: `npx jest --testPathPattern="onboarding.saved-cards.service.spec" --no-coverage`

### Phase 2 — Frontend

**T5. `SavedPaymentMethod` type**
- File: `c:\project\ancile\ancilefrontend\src\features\onboarding\types.ts`
- Add `export interface SavedPaymentMethod { id: string; brand: string; last4: string; expMonth: number; expYear: number; }`

**T6. RTK Query endpoint**
- File: `c:\project\ancile\ancilefrontend\src\features\onboarding\api.ts`
- Add: `getSavedPaymentMethods: build.query<SavedPaymentMethod[], { customerId: string }>`
- URL: `onboarding/${customerId}/payment-methods`
- Export: `useGetSavedPaymentMethodsQuery`

**T7. `PaymentStep.tsx` — saved card picker in card tab**
- File: `c:\project\ancile\ancilefrontend\src\features\onboarding\steps\PaymentStep.tsx`
- Add `SavedCardPicker` sub-component:
  - Props: `cards: SavedPaymentMethod[]`, `selectedId: string | null`, `onSelect: (id: string) => void`, `onUseNew: () => void`
  - Renders radio-style rows with brand icon + "•••• last4  MM/YY"
  - "Enter a different card →" link at the bottom
- Update `CardForm`:
  - New prop: `customerId?: string`
  - Call `useGetSavedPaymentMethodsQuery({ customerId })` (skip if no customerId)
  - If `isLoading`: show skeleton rows
  - If `savedCards.length > 0` and `!useNew`: show `SavedCardPicker`; CTA = "Pay with saved card"
    - On submit: `createPaymentIntent`, then `stripe.confirmCardPayment(secret, { payment_method: selectedId })`, then `onSubmit({ method: 'card', paymentMethodId: selectedId })`
  - If `useNew` or `savedCards.length === 0`: show `PaymentElement` as before; CTA = "Submit Payment"
  - If PM list fetch errors: fall through to `PaymentElement` (graceful degradation)
- `PaymentStep` outer already passes `customerId` prop → thread it down to `CardForm`

**T8. TypeScript check**
- Run: `npx tsc --noEmit` from `ancilefrontend`
- Must produce zero errors

## Key constraints

- No raw card data in API responses — only opaque PM IDs + display metadata
- `stripeCustomerId` stays server-side only
- No new npm dependencies
- Saving new card uses existing `PaymentElement` + `confirmPayment` flow unchanged
- Paying with saved card uses `stripe.confirmCardPayment` (not `confirmPayment`) so it works without a mounted `Elements` form
