# Spec: Internal client onboarding wizard

- **Slug:** `onboarding-internal`
- **Status:** Approved (self-authored, single-implementer session)
- **Version:** v0.3.0
- **BRD source:** BRD-001 (centralised client onboarding), BRD-002 (subscription lifecycle), BRD-003 (Stripe billing), BRD-009 (client user invitation)
- **Owner:** Frontend TL
- **Last updated:** 2026-08-22

## Problem

Sales / BM Admin needs a guided path to create a customer end-to-end: company details → products → plan → billing → payment → product-specific onboarding form → users → activation. Today none of this exists in BM; onboarding is ad hoc across email, Stripe Dashboard, and spreadsheets.

V2 prototype defines the eight-step wizard shape. This spec covers the **internal path only** (BM staff onboards the client on their behalf). The **self-service path** (client fills the same steps against a public form) is a separate spec — it shares the domain model and mutation but not the shell or the payment surface.

## In scope

- New `/onboarding` route, guarded by `customer_management:add`
- Eight ordered steps with a horizontal stepper: Company, Products, Plan, Billing, Payment, Forms, Users, Activate
- Per-step Zod validation via React Hook Form (constitution — form state never enters Redux)
- Payment step exposes only two options in Phase 1: **send Stripe payment link** or **mark as paid (test)**. No card input fields. The Stripe Elements iframe is a Phase 2 addition.
- Product-form step is hardcoded to the AI Recruitment template until `form-builder` ships. Dynamic dispatch (per selected product) comes later.
- Success screen with two CTAs: "Onboard another" (resets wizard) and "View customer" (navigates to the new detail page)
- Activation mutation writes to mockDb: adds Client + Subscription + activity entry, then invalidates `Client`, `Subscription`, `Activity`, `Dashboard` cache tags so the whole app reflects the new customer

## Out of scope

- Self-service registration (separate spec: `onboarding-self-service`)
- Resumable onboarding via email link (BRD §7 — Phase 2, needs backend token storage)
- Real Stripe Elements integration (Phase 2 — separate spec: `stripe-payment-embed`)
- Dynamic form definitions (blocked on `form-builder` spec)
- Multi-currency (BRD §17 defers)
- Bulk user upload (single-add-at-a-time in Phase 1)
- Editing an active customer's plan mid-wizard — this is a create-flow, not an edit-flow

## User stories

1. As a Sales user, I can walk through eight explicit steps and see my progress on a stepper.
2. As a Sales user, I can go back to a prior step and my earlier answers are still there.
3. As a Sales user, I add exactly one primary client user before activation; the form locks once they're added. Additional users are invited afterwards from the client's user management page, not during onboarding.
4. As a Sales user, I can send the client a Stripe payment link instead of ever asking them for card details.
5. As a Super Admin, I can activate the client from the review step and land on the new customer's detail page with a success toast.

## RBAC

- `/onboarding` requires `customer_management:add`. Phase 1 stubs Super Admin with all permissions.

## Data contract

New feature-local types in `src/features/onboarding/types.ts`:

- `OnboardingDraft` — composite of all step sections (each optional until submitted)
- `CompanySection`, `ProductsSection`, `PlanSection`, `BillingSection`, `PaymentSection`, `ProductFormSection`, `UserInvite`
- `WIZARD_STEPS` — ordered list of steps with labels
- `PaymentMethod` = `'stripe_link' | 'test_paid'` — enum used by both the payment step and the activate mutation

Zod schemas in `src/features/onboarding/schemas.ts` (one per step).

Activation payload shape defined on `ActivateOnboardingArgs` — matches the eventual REST `POST /api/onboarding/activate` body.

## Mutation contract

`activateOnboarding(args) → { clientId, subscriptionId }`

Server-side (Phase 2) responsibilities the frontend does not do:

- Create Stripe Customer + Subscription (returns `stripeSubscriptionId`)
- Push customer + entitlements to ATS
- Push customer + user records to Funnel
- Trigger email invitations to each user
- Emit audit-log entry

Phase 1 does all of the above against the mock DB in-process so the app is coherent end-to-end.

## UX

- Stepper is the visual anchor at the top; body is a card. No route change between steps — a single page state.
- Each step's "Next" button is disabled during activation; "Back" retains prior answers.
- Products are toggle cards (matches V2 prototype), not checkboxes, for touch feel.
- Plan step derives eligible plans from selected products; if none exist, offers to go back rather than dead-ending.
- Billing defaults `billingEmail` to the primary contact email and `firstBillingDate` to tomorrow.
- Payment step is deliberately austere — a big affordance clarifies that BM never handles card details.
- Users step accepts exactly one user (the primary contact); the Add form is replaced with a locked confirmation once they're saved, and "Next" is blocked until then.
- Success screen is a hard reset — a new draft starts blank.

## Non-goals / anti-patterns

- No Redux slice for wizard state — it is single-page transient, owned in local state per constitution ("Form state never enters Redux").
- No URL parameter carrying draft state — this would breach the constitution ("Client data never appears in any BM URL segment").
- No "auto-save draft" toggle — resumability is a Phase 2 concern with backend token storage.

## Success criteria

- TypeScript strict clean
- Walking the happy path (all defaults valid) reaches the review step in eight clicks
- Activation adds a `CL-NNNNN` client visible in `/clients` and a `SUB-NNN` subscription visible in `/subscriptions`, both with `active` status
- Activity feed on the dashboard picks up the `onboarding.completed` entry
- Duplicate contact-email rejects with a destructive toast; no partial record created

## Test plan (deferred to Vitest wiring)

- Schema unit tests per step (invalid inputs rejected)
- Wizard integration: navigating forward + back preserves draft
- Mutation reducer: happy-path activation produces expected client/subscription shape
- Duplicate-email guard rejects and does not mutate mock DB
