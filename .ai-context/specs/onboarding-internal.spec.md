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

## Addendum (2026-09-04): Products + Plan merged into a single Package step

The wizard is now **seven** steps, not eight: Company, **Package**, Billing, Payment, Forms, Users, Activate.

**Decided:** The separate "select products, then pick a matching package" two-step flow was replaced with a single "Select package" step (`PackageStep.tsx`, replacing both `ProductsStep.tsx` and `PlanStep.tsx`, both deleted). An admin now browses every active package directly (`useGetPackagesQuery({})`, unfiltered) — each package card shows its bundled products (from `Package.products`, resolved to names via `useGetProductsQuery()`) and every priced billing cycle (weekly/monthly/yearly) inline, so picking a package is a single action instead of reverse-engineering it via a prior product selection. `productIds`/`backendProductIds` are derived from the chosen package's own product bundle at submit time, not captured as independent form input.

**Why:** The old flow's "eligible packages" lookup (`GET onboarding/packages?packageIds=...`) filtered by whatever products were pre-selected, but per a same-day fix that endpoint's matching semantics were also tightened to an *exact* set match (see `ancilebackend`'s BRD-009-adjacent package-repository fix) — meaning a partial product selection could easily surface zero eligible packages, a confusing dead end. Letting the admin browse packages directly (their real contents fully visible) removes that indirection entirely.

**Data contract change:** `ProductsSection` and `PlanSection` types are removed from `types.ts`, replaced by a single `PackageSection { planId, planType, productIds, backendProductIds, notes? }`. `OnboardingDraft.products`/`.plan` become `OnboardingDraft.package`. `productsSchema`/`planSchema` merged into one `packageSchema` (only `planId`+`notes` are real form inputs; `productIds`/`backendProductIds` are derived, not validated independently).

**Out of scope for this addendum:** the external self-service registration flow (`externalRegistration/`) is untouched — it has its own independent `SelectProductStep.tsx`/`SelectPackageStep.tsx`/schemas and was deliberately left as a two-step flow (product-only selection, then package), since that spec's design intentionally narrows the public-facing flow differently from the internal one.

## Addendum (2026-09-04, same day): Users + Activate steps removed — Forms now activates directly

The wizard is now **five** steps: Company, Package, Billing, Payment, Forms.

**Decided:** The standalone Users step (collect additional client users) and Activate/Review step (a confirmation screen with an explicit "Activate client" button) are removed. Submitting the Forms step now activates the customer immediately and automatically — no separate confirmation click. The Forms step's submit button reads "Submit & activate" (was "Submit forms") to make this explicit, and shows "Activating…" while the combined forms-save + activate call is in flight.

**Why:** Requested directly — the primary contact is already captured and seeded (`draft.users`) during the Company step (the backend creates that `ClientUser` row atomically with the Customer), so a dedicated Users step added no required information; the Activate step's confirmation click was a redundant extra step with no new decision being made at that point.

**What still works the same:** activation itself (`OnboardingService.activate()` on the backend, creating the real Stripe recurring subscription) is unchanged — only *when* it's triggered moved, from a separate manual click to automatically right after Forms succeeds. Adding users beyond the primary contact is unchanged too — it already happened from the client's detail page, not during onboarding.

**Data contract:** unchanged — `OnboardingDraft.users` still exists and is still seeded from Company (used for the activation success toast's "N invitation(s) sent" count); `UsersStep.tsx` and `ReviewStep.tsx` are deleted.

## Addendum (2026-09-06): Company step fields reshaped — Client replaces Registration number, Job title/Address/Industry/Company size removed, Primary User Details split into its own section

**Decided:** The Company step's "Company details" section now collects only `Company / Organisation` and `Client` (client name — replaces the old `Registration number` field, which this internal wizard never actually needed a real registration number for). A second section, `Primary User Details`, holds `User Name`, `User Email`, `User Phone Number` (the same underlying `contactName`/`contactEmail`/`contactPhone` fields, just visually grouped and relabeled). `Job title`, `Company address`, `Industry`, and `Company size` are removed from this step entirely — not made optional, not hidden, gone from the form.

**Why:** Requested directly — the fields being collected didn't match what this flow actually needs; a company/client naming pair plus a primary user's name/email/phone is the whole shape.

**Data contract change:** `CompanySection` (`types.ts`) drops `registrationNumber`, `jobTitle`, `address`, `industry`, `companySize`, `IndustryOption`, `CompanySizeOption`; gains `clientName?: string`. `companySchema` mirrors this. `CreateCustomerArgs` (`onboarding/api.ts`) drops the same fields and gains `clientName?: string`.

**Backend change:** `CreateCustomerDto` gains an optional `clientName` field, persisted to a new `Customer.clientName` column (migration `20260906000000_customer_client_name_drop_industry_size`). `industry`/`companySize` columns are dropped outright — nothing else on the real backend read or wrote them (the external registration flow never collected them, and the only other UI referencing them, `EditCustomerDialog.tsx`, is still Phase-1 mock data, not a real endpoint). `registrationNumber`, `jobTitle`, and `address` stay on `CreateCustomerDto`/`Customer` unchanged — the external self-service registration flow (`externalRegistration/`) still collects and sends all three via the same shared DTO, and was not touched by this change.

## Addendum (2026-09-06, same day): Company / Organisation becomes an existing-company-or-new-company selector, linked to the real Company directory

**Decided:** The `Company / Organisation` field is no longer a plain text input. It's now a two-mode toggle: **Existing Company** shows a `<Select>` dropdown of every active company (from the new `GET /companies/dropdown` endpoint); **New Company** shows the original free-text input. Whichever mode is active, the resolved value (the picked company's name, or the typed new name) still flows into `CompanySection.name` — every downstream consumer (`Customer.name`, the duplicate-name check, `customerCode` generation, and every place `name` is displayed) stays unaware of which mode produced it. Picking "Existing Company" additionally submits `companyId`; picking "New Company" additionally submits `newCompanyName` (identical string to `name`) so the backend creates a real `Company` row and links it.

**Why:** Requested directly — onboarding a customer should be able to attach it to a company already in the Company/Client directory (added earlier this session), or create that company on the spot, rather than only ever typing a free-text name with no real link to that directory.

**Backend change:** `Customer` gains an optional `companyId` FK to `Company.companyId` (migration `20260906010000_add_company_id_to_customer`, nullable — external registration and every pre-existing customer have none). `CreateCustomerDto` gains `companyId?: number` and `newCompanyName?: string` (mutually exclusive — both present is a 400). `CustomerService.create()`: given `newCompanyName`, calls `CompanyService.create()` (the same path the Companies module already uses, so it gets the exact same duplicate-name conflict as every other company-creation route) and links the result; given `companyId`, looks it up via the new `CompanyService.findByCompanyId()` and 404s if it doesn't exist. `CompanyService`/`CompanyRepository` gain `getDropdownList()`/`findAllForDropdown()` (id/companyId/companyName only, unpaginated, active companies, no client counts or creator-name resolution — deliberately lighter than the paginated `GET /companies` the Companies page uses) and `findByCompanyId()`. The new `GET /companies/dropdown` route is registered before `GET /companies/:id` on `CompanyController` (route order matters — `:id` uses `ParseUUIDPipe` and would otherwise try to parse `dropdown` as a uuid) and is fully documented via the existing Swagger decorators (`@ApiOperation`/`@ApiOkResponse`), visible at `/api/docs`.

**Frontend change:** `directoryApi.ts` gains `useGetCompaniesDropdownQuery`. `CompanySection`/`companySchema`/`CreateCustomerArgs` gain `companyMode: 'existing' | 'new'` and `companyId?: number`. `companySchema` validates `companyId` is present when `companyMode === 'existing'` via a whole-schema `.refine()` (attached to the `companyId` field specifically, since `name`'s own input is hidden in that mode). `isDuplicateConflict()` (`lib/api/apiError.ts`) now also recognizes the `COMPANY_ALREADY_EXISTS` code, so a "new company" name collision gets the same toast + `aria-invalid` field highlight every other duplicate-conflict already gets, per this repo's standard 409-handling pattern.

**Known interaction, not a bug:** because `name` always mirrors the picked company's name in "existing" mode, onboarding a *second* customer under the same existing company will hit the pre-existing `findDuplicateByName` guard (unchanged by this addendum — it already blocked two customers with the same free-typed name before this feature existed). This is a pre-existing constraint of the `Customer.name` uniqueness rule, not something this change introduces or resolves.

## Test plan (deferred to Vitest wiring)

- Schema unit tests per step (invalid inputs rejected)
- Wizard integration: navigating forward + back preserves draft
- Mutation reducer: happy-path activation produces expected client/subscription shape
- Duplicate-email guard rejects and does not mutate mock DB
