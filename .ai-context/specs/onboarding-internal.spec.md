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

## Addendum (2026-09-07): Save Draft button per step; create-request endpoint renamed; sessionStorage refresh-resilience for Company/Package/Billing

**Decided (Save Draft):** Every step except Payment now has a "Save Draft" button (before "Next"), letting staff explicitly persist progress at any point instead of only implicitly at Payment. Shares the same underlying `ensureCustomerCreated`/`saveBilling` persistence path "Next" already used at Payment — differs only in not calling `goNext()` afterward. Payment is deliberately excluded: by that point the backend record already exists (nothing new to "draft"), and completing payment is a deliberate money-moving action that shouldn't sit next to a "Save"-labeled button.

**Decided (endpoint rename):** `POST /onboarding/customers` → `POST /onboarding/request` (backend: `onboarding.controller.ts`; frontend: `createOnboardingCustomer` in `onboarding/api.ts`). Purely a route rename — request/response shape, DTO, and `OnboardingRequestService.create()` are unchanged. The separate public self-registration endpoint (`POST external/customers`) was deliberately left untouched — out of scope, independent flow.

**Decided (sessionStorage refresh-resilience):** Company/Package/Billing answers are now also mirrored to `sessionStorage` (`OnboardingWizardPage.tsx`, `WIZARD_DRAFT_STORAGE_KEY`) so an accidental tab refresh/close before the admin clicks "Save Draft" doesn't lose typed-but-unsaved input. This is *not* a replacement for Save Draft or the emailed `?resume=` link — both still work exactly as before and remain the actual persistence mechanism once a real customerId exists. The local snapshot is restorable only for `company`/`package`/`billing` (`RESTORABLE_STEPS`) and is cleared the moment `ensureCustomerCreated` succeeds: once a backend record exists, restoring a stale local snapshot instead of directing the admin to the real resume link would risk re-triggering customer creation against a request that already exists (a duplicate-conflict, not data loss, but a confusing dead end this scoping avoids entirely).

**Why:** Requested directly, together as one batch. The Stripe-timing constraint on Payment (a live PaymentIntent needs a real backend Customer to already exist, so it can't be deferred to a later step) was flagged and confirmed before implementation — Payment's existing "create on first reach" behavior is intentionally unchanged.

## Addendum (2026-09-07, same day): Steps 1-4 deferred to a Step 5 commit; Payment Link/Manual Invoice carve-out; Save Draft moves to a separate drafts table; resume emails gated behind explicit Save Draft

The addendum above (Save Draft via `ensureCustomerCreated`, Payment excluded, sessionStorage restorable for Company/Package/Billing) is superseded by this one for the *default* Card/ACH path — re-read together, this is the current state.

**Decided:** Steps 1-4 (Company, Package, Billing, and Payment's Card/ACH tabs) no longer write to `ancile_client`/`ancile_company`/`ancile_onboarding_request`/`ancile_subscription` at all. Everything is held in local/`sessionStorage` state until Forms' Submit calls a new `POST onboarding/commit`, which creates Company/Client/ClientUser/OnboardingRequest/Subscription and activates the customer in one shot. **Exception:** Payment Link and Manual Invoice still create the real record immediately at Payment time, exactly as before this addendum — a client needs a real, addressable record to pay a Link against independently later, and staff need a real record to reconcile a Manual Invoice; deferring these two to Step 5 was considered and explicitly rejected (a client can't pay against a record that doesn't exist yet). Card and ACH complete synchronously in-wizard and have no such requirement.

**Decided (Card guest checkout):** the Card tab creates a Stripe Customer with no `Client` row behind it (`POST onboarding/guest/customer`, `stripe.service.ts`'s new `createGuestCustomer` — zero Prisma calls, unlike `ensureStripeCustomer`), then a PaymentIntent+SetupIntent priced directly from catalog `Plan`/`PackagePricing` data (`POST onboarding/guest/payment-intent`, `POST onboarding/guest/setup-intent` — no `Subscription` exists yet to read pricing from). The confirmed `stripeCustomerId`/`paymentMethodId` travel in `draft.payment` all the way to the Step 5 commit call.

**Decided (Save Draft → separate table):** "Save Draft" on Company/Package/Billing/Forms now persists to a new `onboarding_drafts` table (`POST onboarding/draft`) — a plain JSON-blob snapshot (`payload`, `currentStep`), deliberately not a duplicate of Client/Company/ClientUser creation logic. A `?draftId=<uuid>` link resumes it (plain, unsigned — same security model as the existing staff `?resume=<id>` link, since this is a staff-to-staff handoff behind SSO). If a real record already exists (the Payment-Link/Manual-Invoice carve-out, including a resumed `?resume=` session that navigates back to an earlier step), "Save Draft" instead calls a new `POST :customerId/save-draft`, which does nothing but send the resume-link emails — every field is already persisted via that step's own real endpoint by then.

**Decided (resume emails gated behind Save Draft):** `OnboardingRequestService.create()` no longer fires `sendOnboardingResumeEmail`/`sendClientResumeEmail` automatically. These only fire now as a direct result of an explicit "Save Draft" click — via the new `onboarding_drafts` create-branch email (`sendOnboardingDraftResumeEmail`, staff-only, `?draftId=` link) for the Card/ACH path, or via `POST :customerId/save-draft` (the existing, unchanged mechanisms) for the carve-out. Known, accepted consequence: if staff completes Payment Link/Manual Invoice and continues straight to Forms without ever clicking Save Draft, the client's own resume email never fires immediately — only Stripe's own payment-link/invoice email (unaffected) goes out right away, plus the existing daily stale-forms reminder eventually if forms are still unfilled.

**Decided (ACH data):** only a masked descriptor (`"ACH •••1234 (checking) — Jane Smith"`) is ever persisted, on `Subscription.paymentMethod` — the raw routing number and full account number are validated for shape by `CommitOnboardingDto` and then discarded, never written to any column, log, or audit table. ACH also never gets a real Stripe recurring subscription (`OnboardingService.activateAch()`) — no Stripe object backs an ACH debit in this design; renewal billing for ACH clients is a manual/offline process, the same operational reality Manual Invoice already has.

**Decided (name pre-check):** a new read-only `GET onboarding/company-name-available` replaces the immediate duplicate-check that used to come for free from Company step's `create()` call firing at Step 1 — the real check (inside `commitOnboarding`) no longer runs that early for the default path, so this keeps the same immediate feedback without creating anything.

**Why:** Requested directly, across three rounds of clarifying questions in one session — re-litigated twice after the previous same-day addendum's smaller version, with the larger rewrite explicitly chosen both times over reusing the existing DRAFT-status Client/OnboardingRequest row for drafts, and over keeping Payment's "create on reach" timing.

**Data contract change:** `PaymentSection`/`PaymentSubmitValues` (`types.ts`) gain the full confirmed-payment fields (`stripeCustomerId`, `paymentMethodId`, ACH fields) — previously collapsed to `{method}` only, since Payment itself used to call the backend directly and had nothing left to carry forward. `OnboardingDraft` gains `formResponses` (the actual dynamic-form-builder answers, for a draft saved from the Forms step — distinct from the pre-existing, effectively-dead `productForm` hardcoded-fields shape).

**Backend change:** new `OnboardingDraft` Prisma model + migration (`ancile_onboarding_draft`) and module (`src/modules/onboarding-drafts/`); `StripeService.createGuestCustomer`; `OnboardingRepository.findPlanForPricing`; `OnboardingService.createGuestCustomer`/`createGuestPaymentIntent`/`createGuestSetupIntent`/`activateAch`/`commit`; `OnboardingRequestRepository.commitOnboarding`/`findOnboardingRequestByStripeCustomerId`; `OnboardingRequestService.commitOnboarding`/`checkNameAvailability`/`sendResumeEmailForDraft`/`resolveCompany` (made public); `CompanyService.isNameTaken`; `ClientService.findActiveClientForCompany`; `OnboardingRepository.activateWithSubscription`'s `stripeSubscriptionId` param made optional; `UpdatePlanDto` gains `billingNotes` (fixes Manual Invoice's terms/PO number previously being captured in the UI and never persisted). `POST onboarding/request`/`updatePlan`/`sendPaymentLink`/`recordPayment` are unchanged and still used, byte-for-byte, by the Payment-Link/Manual-Invoice carve-out. External self-registration (`external-registration.controller.ts`) is untouched — confirmed nothing here is shared with or consumed by that flow.

**Frontend change:** `OnboardingWizardPage.tsx` — removed the Payment-step auto-persist effect and `billingPersisted` gate entirely; `ensureCustomerCreated`/`saveBilling` (renamed inline into `onCommitCarveOut`) now used only by the Payment-Link/Manual-Invoice carve-out; new `saveDraftToBackend`/`handleSaveDraft` (branches on whether a real `customerId` exists) backing every step's Save Draft button; new `buildCommitPayload` assembling the Step 5 commit call; `RESTORABLE_STEPS` (sessionStorage refresh-resilience) extended to include `payment`; new `?draftId=` hydration effect alongside the existing `?resume=` one. `PaymentStep.tsx` — Card tab's saved-card picker/confirm-save dialog removed entirely (a guest Stripe Customer never has a saved card); `LinkPanel`/`InvoiceForm` now call `onCommitCarveOut` instead of calling `sendPaymentLink`/updating the wizard directly.

## Addendum (2026-09-08): Fix — Card commits got stuck at PENDING_ACTIVATION; retries then 409'd on the company name

**Bug (confirmed live):** `commit()`'s initial implementation never called `StripeService.savePaymentMethod()` — the old per-step `recordPayment()` flow did this before `activate()` could ever succeed (it sets the confirmed card as the Stripe Customer's `invoice_settings.default_payment_method`, which `activate()` reads via `getDefaultPaymentMethod()`), but `commitOnboarding()`'s new one-shot transaction only recorded a `CardSaveAudit` DB row — it never made the Stripe API call. Every Card commit therefore created a real, fully-populated Client/OnboardingRequest/Subscription (status lands at `PENDING_ACTIVATION`) and then threw inside `activate()` ("No saved payment method on file"), which the frontend surfaced as a raw error with no visible connection to what had already been created. Retrying the identical commit then hit a second bug: `resolveCompany()`'s `newCompanyName` path is not idempotent, so the retry's "create a new Company" step correctly (but confusingly) 409'd with `COMPANY_ALREADY_EXISTS` — since attempt one really had already created it.

**Fix:** `commit()` calls `this.stripe.savePaymentMethod(stripeCustomerId, paymentMethodId)` for the card path (new shared `finishActivation()` helper) before calling `activate()`/`activateAch()`. Separately, `commit()` now checks `findByStripeCustomerId()` **up front, before `resolveCompany()`/`commitOnboarding()` run at all** — a guest `stripeCustomerId` is unique per wizard session, so if a request already exists for it, this call is necessarily a retry of an already-committed attempt, not a new one. `finishActivation()` is idempotent (a no-op if the found request is already `ACTIVE`) — so retrying a genuinely stuck record self-heals (finishes activation) instead of 409ing on the company/client that attempt one already created, and retrying an already-fully-succeeded commit is a pure no-op rather than a second charge/subscription.

**Data note:** this bug affected every internal Card commit before the fix landed — any `OnboardingRequest` stuck at `PENDING_ACTIVATION` with a `Client.stripeCustomerId` set and no corresponding Stripe recurring subscription is a pre-fix casualty; the very next retry against the same payload now self-heals it rather than requiring manual DB cleanup.

## Addendum (2026-09-08, same day): Fix — Stripe Customer name/email were the Company name and primary contact's address, not the Client's

**Bug (confirmed live via the Stripe dashboard):** every Stripe Customer created by this wizard used the *Company* name (`request.client.company.companyName`) as `name` and the *primary ClientUser's* email (`getPrimaryContactEmail()`) as `email` — visible in Stripe's own Customers/Transactions lists as e.g. `"xyz pvt ltd" / "sudip@yopmail.com"` when the actual paying tenant was Client `"xyz main tenant"` with its own `clientEmail` `"testtenant@yopmail.com"`. Per the schema comment on `Client.stripeCustomerId` ("Stripe Customer objects are 1:1 with the paying client, not the company"), the Customer's identity should be the *Client's*, not the Company's or any one contact's.

**Fix:** new `OnboardingService.stripeCustomerIdentity(request)` returns `{ name: request.client.clientName, email: request.client.email ?? primaryContactEmail }` — used by `createPaymentIntent`/`createSetupIntent`/`sendPaymentLink` (all three previously passed `company.companyName`/`getPrimaryContactEmail()` directly to `ensureStripeCustomer`). The primary contact's email is kept only as a fallback for when `Client.email` (the Company step's optional "Client Email Address" field) isn't set — matches this being optional. `PaymentStep.tsx`'s guest-checkout bootstrap (`guestCreateCustomer`) gets the identical fix on the frontend side: `company.clientName ?? company.name` / `company.clientEmail ?? company.contactEmail`.

**Scope note:** external self-registration is unaffected in practice — it doesn't collect a separate client name/email, so `Client.clientName` there already equals the company name and `Client.email` is always null, meaning the fallback path produces the exact same values as before this fix (confirmed, not just assumed).

**Known limitation, not fixed here:** this only corrects identity for *newly created* Stripe Customers going forward. `ensureStripeCustomer` is idempotent and never updates an existing Customer's name/email, so every Stripe Customer created before this fix keeps its wrong (Company name / contact email) identity in Stripe unless someone runs a one-off backfill (`stripe.customers.update()` per affected `Client.stripeCustomerId`) — not done as part of this fix, since it touches live Stripe data and wasn't asked for.

## Addendum (2026-09-08): Onboarding Requests list page — the wizard is no longer the sidebar's landing page

**Decided:** The Sidebar's "Onboarding Request" nav item (`/onboarding`, previously the wizard directly) now points at a new list page, `/onboarding-requests` (`OnboardingRequestsListPage.tsx`), gated `customer:view` instead of `customer:add` since it's read-only. The wizard itself stays at `/onboarding` unchanged — reached from the list via a "New Onboarding Request" button — so every existing backend-generated resume link (`?resume=`, `?draftId=`, both hardcoded to build off `/onboarding` in `MailService`) keeps working with no backend change needed.

**List contents:** every onboarding request `GET onboarding-requests` returns, at any status (Company/contact, `OnboardingStatusBadge`, `RegistrationSourceBadge`, created-by, created-on), searchable by company/contact and filterable by status — reuses `useGetClientsQuery` (`src/features/clients/api.ts`), whose hardcoded page size was bumped from 10 to 100 (matching this app's existing "one unpaginated batch, filter client-side" pattern — no dedicated pagination UI exists anywhere yet) rather than added pagination just for this page. Table/filter/empty-state markup mirrors the established list-page pattern (`ClientsListPage.tsx`/`ClientsPage.tsx`) exactly — `PageHeader` + `FilterBar` + `DataTable` + `TableEmpty`/`TableError`.

**Known scope boundary:** under the 2026-09-07 deferred-commit redesign above, a Card/ACH request in progress has no DB row to show here until Forms actually commits it (at which point it's immediately `PENDING_ACTIVATION`/`ACTIVE`) — only a Payment-Link/Manual-Invoice carve-out or a resumed `?resume=` session shows up mid-flow. A saved draft (`onboarding_drafts`) is a separate blob store and deliberately does not appear in this list — it's not a real onboarding request yet.

**Why:** Requested directly — clicking the nav item went straight into a blank wizard form with no way to see what's already been onboarded or is in progress; the ask was for the nav item to land on a browsable list instead, with the wizard reached via an explicit "create new" action.

## Addendum (2026-09-08, same day): Fix — Client detail page breadcrumb/sidebar highlighted "Companies" when reached from the Clients directory

**Bug (confirmed via screenshot):** `ClientDetailPage.tsx` (`/clients/:id`) is a shared detail page reached from at least six different origins (Companies list, Subscriptions list, Audit log, Notifications, `SuccessStep.tsx`, and the new Onboarding Requests list) plus, as of a recent change, a new "click a client name" link from the separate Clients directory (`ClientsPage.tsx`, `/client-contacts`). It always rendered a single hardcoded breadcrumb, `Dashboard > Customers > {company name}`, and the Sidebar's `NavLink`-based active-matching lit up "Companies" (`/clients`) for any `/clients/:id` URL regardless of where the click came from — so following the new Clients-directory link landed on a page that visually claimed to be inside "Companies," using the Company's name instead of the Client's.

**Fix:** `ClientsPage.tsx`'s client-name `<Link>` now passes `state={{ from: 'client-contacts' }}`. `ClientDetailPage.tsx` reads `useLocation().state` and, only when `from === 'client-contacts'`, renders `Dashboard > Clients > {client.clientName ?? client.name}` with the middle crumb linking back to `/client-contacts` instead of the default `Dashboard > Customers > {client.name}`. `Client.clientName` (the Client row's own name, e.g. "xyz main tenant" — distinct from `name`/`company.companyName`) was added to `types/domain.ts` and threaded through `toFrontendClient()` in `clients/api.ts`. Separately, the Sidebar's "Companies" `NavItem` gained `end: true` so its `NavLink` only matches the literal `/clients` path, never `/clients/:id` — this stops the incorrect highlight for every origin, not just the Clients-directory one, since the highlight was never correct for any of them.

**Scope note:** this only changes the breadcrumb *content* for the Clients-directory origin specifically (the one the user flagged) — all other origins keep today's `Dashboard > Customers > {company name}` breadcrumb unchanged. Only the sidebar's mis-highlighting was fixed globally, since there was no correct origin-specific highlight to preserve (no nav item was ever "supposed to" light up for this shared detail page).

**Why:** Requested directly, via screenshot — reaching this page from the Clients directory looked like navigating into "the company page," when the click was on a Client's name and should read and link as such.

## Addendum (2026-09-08, same day): Fix — default breadcrumb still said "Customers", a label that exists nowhere else in the app

**Bug (confirmed via screenshot):** the addendum above only changed the breadcrumb for the Clients-directory origin; every other origin (Companies list, Subscriptions, Audit, Notifications, SuccessStep, Onboarding Requests list) still rendered the original default branch, `Dashboard > Customers > {company name}`, with the middle crumb linking to `/clients`. But `/clients` is `ClientsListPage.tsx`, which titles and breadcrumbs itself "Companies" (`PageHeader title="Companies"`) — "Customers" as a page/section name doesn't exist anywhere else in the app (sidebar, page titles, or otherwise). A staff member following that breadcrumb link landed on a page called something other than what the link said.

**Fix:** the default branch's middle crumb now reads "Companies" (`ClientDetailPage.tsx`), matching the actual destination page's own title. The Clients-directory branch (`Dashboard > Clients > {client name}`, added in the addendum above) is unchanged.

**Scope note:** left alone: the several field-level labels on this same page that still say "Customer" (`Customer ID`, `Customer Code`, `Customer Since`, and Stripe's own `Stripe Customer ID`) — those describe the record's fields, not navigation, and weren't part of what was reported.

**Why:** Requested directly, via screenshot — the breadcrumb pointed at a page whose own name doesn't match the link text, which reads as a broken link even though the route itself resolves.

## Addendum (2026-09-08, same day): Breadcrumb simplified to always read "Clients" — the two addenda above are superseded

**Decided:** the origin-conditional breadcrumb built across the two addenda above (Clients-directory origin → "Clients"; every other origin → "Companies") is replaced with one unconditional breadcrumb: `Dashboard > Clients > {client.clientName ?? client.name}`, middle crumb always linking to `/client-contacts`. Confirmed directly against a screenshot of the target result. This applies regardless of which of the page's several origins (Companies list, Clients directory, Subscriptions, Audit, Notifications, SuccessStep, Onboarding Requests list) the admin came from.

**What changed:** `ClientDetailPage.tsx` — removed the `useLocation()`/`cameFromClientsDirectory` branch entirely; the breadcrumb JSX is now a single unconditional block. The "Client not found" empty state's action link changed from `/clients` ("View all customers") to `/client-contacts` ("View all clients"), for the same reason — consistent with the page's breadcrumb now always identifying with Clients, not Companies. `ClientsPage.tsx`'s client-name `<Link>` dropped its now-unused `state={{ from: 'client-contacts' }}` (nothing reads it any more).

**Not changed:** the page's own `<h1>` title and "Company Details" card still show the Company's name/fields (`client.name`, `companyLegalName`, etc.) — only the breadcrumb trail identifies the record as a Client. The Sidebar's "Companies" `end: true` fix (previous addendum) is unaffected — still correctly stops `/clients/:id` from highlighting "Companies" regardless of this breadcrumb wording.

## Addendum (2026-09-08, same day): Onboarding Requests list — Company no longer links out; Primary Contact replaced with Product Selected + Payment columns

**Company no longer a link:** the Company cell (`OnboardingRequestsListPage.tsx`) previously linked to `/clients/:id` — removed per direct request; it's now plain text. This list has no drill-through today.

**Primary Contact → Product Selected:** dropped, since the list endpoint (`getAllPaginated`) never nested contact info in the first place (`contactName`/`contactEmail` were always empty strings on every row here — only the detail endpoint resolves a primary contact). Replaced with a Product Selected column, resolving each row's `productIds` to real product names (`useGetProductsQuery`) and appending "+ Funnel" per BRD-006 ("Funnel is always bundled — never separately purchasable"), except `complete-suite` which is shown alone since it already covers everything.

**New Payment column — required real backend wiring, not a display-only add:** `OnboardingRequestListDto` (`onboarding-request.service.ts`) gained `amount: number | null` and `paid: boolean`. Before this, the list endpoint's `currentSubscription` select fetched only `plan.name`/`plan.packageProducts` — no pricing or subscription status at all, and the frontend's `Client.mrr`/`amount` were hardcoded placeholders (same root cause as the Client detail page's "Monthly Spend: $0"). Widened the repository's `currentSubscription` select to include `status`, `billingCycle`, and `plan.pricing`; the service now resolves `amount` by matching `billingCycle` against the plan's `PackagePricing` tiers via a `CYCLE_TO_PRICE_TYPE` map (mirrors the identical map already in `OnboardingService`/`SubscriptionService` — a pre-existing, tolerated duplication in this codebase, not introduced here) and sets `paid: true` only once `currentSubscription.status === 'ACTIVE'` (a `PENDING` subscription — Payment Link/Manual Invoice sent but not yet paid — resolves an amount but `paid: false`; no current subscription at all, e.g. DRAFT, gives `amount: null, paid: false`). Frontend renders `paid` as a green "Paid {amount}" badge or an amber "Pending" badge (no figure shown when pending, matching the reference mockup) — `types/domain.ts`'s `Client` gained matching optional `amount`/`paid` fields, threaded through `toFrontendClient()` in `clients/api.ts`.

**Tests:** added `describe('getAllPaginated', ...)` to `onboarding-request.service.spec.ts` — ACTIVE subscription resolves the matching cycle's price and `paid: true`; PENDING subscription still resolves an amount but `paid: false`; no subscription gives `amount: null, paid: false`. Full backend suite still at the same 2 pre-existing unrelated failures (`throttler.spec.ts`, `http-exception.filter.spec.ts`).

**Why:** Requested directly, via screenshot of the list page (Company link, redundant/always-empty Primary Contact column) and a second reference screenshot of the desired Product Selected/Payment columns.

## Addendum (2026-09-08, same day): Fix — the Step 1 "is this available?" pre-check existed on the backend but was never wired to the frontend

**Bug (confirmed live, via screenshot + direct API testing):** the `GET onboarding/company-name-available` pre-check decided and built in the "Decided (name pre-check)" section above — specifically to give "the same immediate feedback" the old Step-1 `create()` call used to give for free — was never actually called from `CompanyStep.tsx`. `useCheckCompanyNameAvailableQuery`/`useLazyCheckCompanyNameAvailableQuery` (`features/onboarding/api.ts`) were exported but had zero call sites anywhere in the app. Practical effect: picking an existing company that already has an active tenant (the one-active-client-per-company rule, `ClientService.assertNoActiveClient`) gave no feedback at all until Save Draft/Next was clicked, at which point the raw `409 COMPANY_ALREADY_HAS_ACTIVE_TENANT` came back from the real `create()`/`commitOnboarding()` call — a company can legitimately hold multiple historical `Client` rows over time, but only one active one, so this check matters and needs to fire at the point of selection, not at submission.

**Fix:** `CompanyStep.tsx` now calls `useCheckCompanyNameAvailableQuery` live —
- **Existing-company mode:** fires immediately on `companyId` selection (a discrete Select event, no debounce needed).
- **New-company mode:** fires against the typed `name`, debounced 400ms (`NEW_NAME_CHECK_DEBOUNCE_MS`) to avoid querying on every keystroke.

A result of `{ available: false, message }` is applied via react-hook-form's `setError('companyId' | 'name', { type: 'server', message })` — reusing the exact error-rendering JSX and `aria-invalid` wiring the fields already had for server-side conflict errors from a real submit, so no new UI branch was needed. `available: true` clears it via `clearErrors`. `useIsFormValid` only re-runs the zod schema against raw values and has no notion of this async server check, so Next/Save Draft's `disabled` condition changed from `!isFormValid` to `!canSubmit`, where `canSubmit = isFormValid && isCompanyAvailable && !isCheckingExisting && !isCheckingNew` — this also blocks a submit mid-flight, before the check's result has come back.

**Verified:** `npm run type-check` at the existing 15-line pre-existing baseline (all unrelated: `mockDb.ts`/`ProductDetailsDialog.tsx`/`clients/api.ts`), `eslint` clean on the changed file. Live-verified the underlying endpoint directly (no browser automation tool available in this environment to click through the actual wizard): `GET onboarding/company-name-available?companyId=14` — the real company behind the screenshot's "test main tenant" — returns `{"available":false,"message":"This company already has an active tenant (\"test main tenant\")."}`, the exact query shape `CompanyStep.tsx` now sends on selection.

**Why:** Requested directly, via screenshot of the raw 409 JSON reaching the user instead of inline feedback — "the error should be throwing" at the point of entering/selecting, not deep in submission.

**Superseded, same day, by the addendum below:** the "Existing-company mode" half of this fix (`companyId` live-check, `isCheckingExisting`) was removed a few hours later — see `.ai-context/specs/company-client-directory.spec.md`'s 2026-09-08 addendum. The underlying business rule this check enforced (one active Client per Company) was itself reversed, so there is nothing left to check when picking an existing company. The "New-company mode" half (duplicate company name, debounced) is unaffected and still live.

## Addendum (2026-09-08, same day): Fix — reverted the "existing company already has an active tenant" check entirely; a Company may now hold multiple active Clients

**Reversal, not a bug fix:** the previous addendum above wired a live check that correctly reflected the backend's rule at the time — but that rule itself ("only one active Client per Company") was then reported as wrong for this business ("a company can have multiple clients") and removed on the backend (DB migration + app-level checks, see `company-client-directory.spec.md`). This addendum is the frontend side of that reversal.

**Removed from `CompanyStep.tsx`:** the `companyId`-keyed `useCheckCompanyNameAvailableQuery` call, its `useEffect` applying `setError('companyId', ...)`/`clearErrors('companyId')`, and `isCheckingExisting` from `canSubmit`'s condition. The `BACKEND_TO_FORM_FIELD` map's now-dead `companyId: 'companyId'` entry removed too (no remaining backend 409 reports `field: 'companyId'`). Selecting an existing company now has no availability check at all — any company in the directory dropdown is always a valid pick.

**Unchanged:** the "New Company" mode's debounced duplicate-name check (`newAvailability`, `NEW_NAME_CHECK_DEBOUNCE_MS`) — a brand-new company name can still collide with an existing `Company` row, an unrelated rule this reversal doesn't touch. `CheckCompanyNameAvailableArgs` (`onboarding/api.ts`) narrowed to `{ newCompanyName: string }` (was `{ companyId?, newCompanyName? }`), matching the backend DTO's equivalent narrowing.

**Verified:** `npm run type-check` still at the 15-line pre-existing baseline, `eslint` clean. Backend confirmed live: a real `POST clients` against company 14 (already had active Client "test main tenant") succeeded (201) with a second, independently-active Client row — verified in the DB, then the test row cleaned up via the existing soft-delete endpoint.

**Why:** Direct follow-up request after seeing the fixed check correctly block a second client under an existing company — "this should not be there as a company has multiple clients." Confirmed scope (full removal vs. a narrower rule) before touching the backend migration, since it reverses a deliberate decision with a real DB constraint behind it.

## Addendum (2026-09-09): Step 1 "Save Draft" now emails the client (a plain notice, no link), not staff — reverses the earlier "resume emails gated behind Save Draft" decision's staff-only design

**Reversal, requested directly, twice:** first reported as "the draft-save email went to the client, not to me" (investigated at length — turned out to be a stale zombie backend process on port 3000 serving that one request, not a code bug; killing it and starting a verified-fresh process reproduced the documented, correct staff-only behavior). The user then clarified this wasn't actually the complaint — they explicitly want the *opposite* of what was originally built: **no email to staff at all, only to the client**, sent from the already-configured `SMTP_FROM` (`Ancile BM <raunokmukherjee2014@gmail.com>`) address.

**Real constraint surfaced and resolved before implementing:** `OnboardingDraftService.upsert()`'s create-branch email (`ancilebackend/src/modules/onboarding-drafts/onboarding-draft.service.ts`) carried a `?draftId=` link into the *internal* wizard (`/onboarding?draftId=...`), which sits behind both `RequireAuth` (staff SSO) and `RequirePermission permission="customer:add"` in `router.tsx` — a client has no BM account, so that link would 404/login-wall for them. Simply redirecting the existing email to the client's address would have shipped a broken link. Confirmed with the user (`AskUserQuestion`) before implementing: send a plain notice with **no link** rather than reversing the separate, deliberate "Steps 1-4 defer all record creation to Forms' commit" decision (elsewhere in this doc) just to manufacture a working resume link this early.

**Backend change:**
- `MailService.sendOnboardingDraftResumeEmail` (staff-only, `?draftId=` link) removed entirely — its only caller was this one method, so no dead code left behind. Replaced with `MailService.sendClientOnboardingStartedEmail(to, companyName)` (`ancilebackend/src/infrastructure/mail/mail.service.ts`) — subject `"Your onboarding has started — {companyName}"`, plain-text body ("a member of our team will follow up shortly"), deliberately no link at all.
- `OnboardingDraftService.upsert()`'s create branch now reads the client's email straight off the draft's own JSON `payload.company.clientEmail` (new `clientEmailFromPayload()` helper — no real `Client` row exists yet at this point to read it from any other way) and calls the new client-facing method when present; sends nothing when the client email field is still empty. The `BmUserService` dependency (only ever used to resolve the staff recipient) is removed from the service, its constructor, and `OnboardingDraftModule`'s imports (`BmUserModule` no longer needed there).
- `onboarding-draft.service.spec.ts` rewritten for the new behavior (client-email-driven send vs. staff-lookup-driven send); 12/12 passing. Full backend suite still at the same 2 pre-existing unrelated failures (`throttler.spec.ts`, `http-exception.filter.spec.ts`).

**Verified live:** real `POST onboarding/draft` call against a verified-fresh backend process produced no send error in the log (fire-and-forget, matching the existing pattern — a failure would log via `MailService`'s own `catch`); test draft cleaned up via the existing soft-delete endpoint afterward.

**Known side effect, not addressed here (not requested):** staff no longer get any notification/resume link when they save a Step 1 draft and navigate away — if they close the tab, the only way back to that draft is the Onboarding Requests list (drafts are not yet surfaced there per this doc's existing "Known interaction, not a bug" notes) or knowing the draft's URL already. Flagged here for future reference, not fixed, since it wasn't in scope of this request.

## Addendum (2026-09-09, same day): Drafted onboarding records now show on the Onboarding Requests list — closes the gap flagged in the addendum above

**Requested directly**, and anticipated by this doc's own prior addendum (immediately above) as the natural next step once staff lost their draft-save notification email. The 2026-09-08 "Onboarding Requests list page" addendum had deliberately deferred this ("a saved draft is a separate blob store and deliberately does not appear in this list — it's not a real onboarding request yet") — this addendum reverses that deferral now that staff need a real way back to an in-progress draft.

**Backend — new list-all-drafts endpoint** (`onboarding-drafts` module):
- `OnboardingDraftRepository.findAllActive()` — every non-deleted draft, newest first (`findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'desc' } })`).
- `OnboardingDraftService.getAllActive(): Promise<OnboardingDraftListItem[]>` — new exported `OnboardingDraftListItem` (`id, name, currentStep, createdBy, createdByName, createdAt`); `name` reuses the existing `labelFromPayload()` helper (company/client name, falls back to `"Onboarding draft"`). `createdByName` is batch-resolved via `BmUserService.getDisplayNamesByIds()`, mirroring `ClientService.getAllPaginated`'s existing pattern exactly (never N+1). `BmUserService` is re-added as a dependency to `OnboardingDraftService`/`OnboardingDraftModule` — it had just been removed in the previous same-day addendum (its only use then was the now-deleted staff email), and is now needed again for this unrelated, legitimate purpose.
- `OnboardingDraftController`: new `GET onboarding/draft` (list, no `:id` — a distinct route shape from the existing `GET :id`, so no Nest routing-order conflict), same `JwtAuthGuard`-only guard level as the module's existing single-item routes.
- `onboarding-draft.service.spec.ts`: new `getAllActive` describe block (empty list, name/createdByName resolution, generic-label fallback, unresolvable-creator fallback to `null`) — 16/16 passing for the file, full suite still at the same 2 pre-existing unrelated failures.

**Deliberately not attempted:** enriching draft rows with real Product Selected data from `payload.package.backendProductIds`. That field is populated from `PackageStep.tsx`'s own `pkg.products.map(p => p.productId)`, and it isn't confirmed whether that id space matches the frontend catalog `ProductId` strings the list's existing `formatProducts()`/`productNameById` lookup expects — guessing wrong would silently show an incorrect or missing product name, worse than an honest "—". Draft rows show "—" for both Product Selected and Payment.

**Frontend** (`OnboardingRequestsListPage.tsx`):
- New `useGetOnboardingDraftsQuery()` (`features/onboarding/api.ts`) alongside the existing `useGetClientsQuery()`.
- New local `OnboardingListRow` type — deliberately **not** the full `Client` type, which carries many fields (`industry`, `mrr`, `usagePct`, `nextBillingDate`, ...) meaningless for a draft; forcing drafts into that shape would mean fabricating placeholder values for data that doesn't exist. `OnboardingListRow` covers only what the table actually renders. Real `Client[]` rows and drafts are both mapped into this shared shape, concatenated, and sorted by `createdAt` descending — the merged array then flows through the *same* existing status-filter and search logic already in place (drafts participate in the existing "Draft" status filter and company-name search for free, since the frontend's `OnboardingStatus` type and `STATUS_OPTIONS` dropdown already included a `'DRAFT'` value and label before this change — the UI was already anticipating draft rows, just never had a data source).
- Row rendering, only for draft rows (real rows completely unchanged): Company cell becomes a `<Link to={`/onboarding?draftId=${id}`}>` (the existing resume-link shape `OnboardingWizardPage.tsx`'s hydration effect already reads) — real-row Company cells stay plain text per the earlier, unrelated "Company no longer a link" decision (about real requests specifically; doesn't apply here since a draft has somewhere genuinely useful to go). Payment cell shows `"—"` instead of the `Pending` badge (a draft never had any payment mechanism invoked — `Pending` would overstate what's actually happened). Status/Source badges reuse `OnboardingStatusBadge status="DRAFT"` / `RegistrationSourceBadge source="INTERNAL"` unchanged — no new badge component needed.

**Verified:** `npm run type-check` still at the 15-line pre-existing baseline, `eslint` clean on all changed files. Live-verified against a freshly-restarted, PID-confirmed backend process: `GET onboarding/draft` returned all 3 real drafts saved earlier this session, newest first, each with a correctly-resolved `createdByName`.

## Addendum (2026-09-11) — Card gets a real, resumable record right after payment; Save Draft removed from the Payment step

**Trigger:** live-app feedback — the client-facing "resume this later" email/link (existing `sendResumeEmailForDraft` mechanism, previously only reachable via the Payment-Link/Manual-Invoice carve-out or a resumed `?resume=` session) never reached the far more common Card/ACH default path, because that path deferred creating any real `Client`/`OnboardingRequest` record all the way to Forms' final `commitOnboarding` call — by which point onboarding is already complete, so there's nothing left to resume. Separately, the user proposed removing "Save Draft" from the Payment step entirely: the client is mid-checkout there, so drafting only makes sense once past the point of actually completing a transaction.

**Decided scope** (via `AskUserQuestion`, not assumed): resume-link coverage extends from Payment step onward, not from the very first Company-step draft (that stays a link-less notice, unchanged); the client gets a fresh resume email on every single Save Draft click, no de-duplication (matches `sendResumeEmailForDraft`'s existing no-guard behavior, so no new work there); and — a design fork surfaced only after reading `OnboardingService.activate()`'s implementation — extending this to Card specifically (not just staying scoped to the two carve-out methods) was confirmed explicitly, since it required moving real record-creation earlier in the Card flow, not just wiring up an existing email.

**Card** (`PaymentStep.tsx`'s `CardForm`, `OnboardingWizardPage.tsx`): a successful charge now immediately creates the real `Client`/`OnboardingRequest`/`Subscription` and records the payment, mirroring `onCommitCarveOut`'s exact sequence (`ensureCustomerCreated` → `submitPlan` → `recordPayment`) instead of deferring everything to `commitOnboarding`. The only change from the carve-out's own sequence: the already-charged guest Stripe Customer id is passed through and attached directly to the new `Client` row (see backend section below) rather than left unset for later lazy creation, and `recordPayment` receives the real `paymentMethodId` (a genuinely completed charge, unlike the carve-out's methods where `recordPayment` only means "arranged," not "collected"). New `onCommitCardPayment` callback (`OnboardingWizardPage.tsx`), same error-handling shape as `onCommitCarveOut` — any step failing leaves `customerId` unset so Forms' existing `commitOnboarding` fallback still works unmodified, degrading to today's behavior rather than stranding an already-charged client. `CardForm`'s post-charge footer loses its "Save Draft" button (`savingDraft`/`handleSaveDraftClick` removed); "Next" now does real backend work, so it gained its own `advancing` pending state to guard a double-click.

**ACH deliberately NOT included** — `OnboardingService.activate()` (the incremental flow's generic `/activate` endpoint, used once a real record exists early) is card-shaped: it requires a saved Stripe default payment method and creates a real Stripe recurring subscription, neither of which exists or is wanted for ACH (`activateAch()` is the correct endpoint, but it's only ever reachable through `commitOnboarding`'s single-shot path today, with no incremental equivalent). Building that would be new backend work, not a rewire — flagged to the user rather than silently building a half-correct ACH path or silently skipping the question. ACH's Payment step already has no Save Draft button (unchanged) and keeps deferring everything to `commitOnboarding`/`activateAch()` at Forms submit, exactly as before this addendum.

**Backend** (`ancilebackend`): new `CreateInternalOnboardingCustomerDto` (`src/modules/onboarding/dto/`) extends the shared `CreateOnboardingRequestDto` with an optional `stripeCustomerId` — deliberately a **separate** subclass, not a field added to the base DTO, because that base class is also used verbatim by the fully public, unauthenticated `POST /external/customers` endpoint; accepting a client-supplied Stripe Customer id there would let an anonymous caller attach an arbitrary Stripe Customer to a new Client. Only `OnboardingController.createCustomer` (`POST onboarding/request`, staff-authenticated) uses the subclass. `OnboardingRequestService.create()` gained a plain (non-DTO) optional `stripeCustomerId` parameter, threaded into `OnboardingRequestRepository.createWithClientAndPrimaryUser`'s `Client.create()` call — the exact same "trust an already-charged guest Stripe Customer id" pattern `commitOnboarding` already used, just exposed one step earlier. `create()` also gained the same up-front retry-detection `commit()` already has (`findByStripeCustomerId` before `resolveCompany` runs), for a network-blip retry after a create that actually succeeded server-side.

**Verified live**, not just via unit tests: a real Stripe test-mode SetupIntent + PaymentIntent were created via the guest endpoints and confirmed server-side (`pm_card_visa`), then the full new sequence was driven directly via authenticated API calls — `POST onboarding/request` with the guest `stripeCustomerId` (confirmed the exact same id landed on `Client.stripe_customer_id`), `PUT .../billing`, `PUT .../payment` (confirmed `first_billing_date`/`next_billing_date` stamped and the payment method saved as the Stripe customer's default), `POST .../save-draft` (200; `sendResumeEmailForDraft` fires unmodified), `PUT .../forms`, `POST .../activate` — ending in a real, active Stripe recurring subscription billing the same customer that was originally charged. Test Stripe subscription and customer canceled/deleted afterward; the local DB rows were left in place (harmless dev-environment test data, same convention as prior sessions). Backend: 3 new tests in `onboarding-request.service.spec.ts` (stripeCustomerId passthrough, omitted-when-absent, retry-returns-existing-without-re-running-resolveCompany) — full suite 579/583 (same 4 pre-existing unrelated failures); `npm run build` clean. Frontend: `npm run type-check`/`lint` clean (same pre-existing baseline).

## Addendum (2026-09-11, later same day) — draft-resume correctness fixes + Payment-grid Save Draft reaches PENDING_PAYMENT

A cluster of live-app bug reports and follow-on requests, all against the resume/draft flow the previous addendum introduced:

1. **Resumed drafts didn't populate their forms.** `CompanyStep`/`PackageStep`/`BillingStep` all read `initial` into `useForm`'s `defaultValues` — read once, at mount. A resumed draft's `initial` arrives asynchronously, after these steps had already mounted with `initial` still `undefined` (the default `currentStep` is `'company'`, so `CompanyStep` mounts before hydration ever runs). Fixed by adding a `useEffect(() => { if (initial) reset(initial) }, [initial])` to each — the same pattern `ProductFormStep` already used for its own "data loads after mount" case.
2. **The "Resumed your saved draft." toast fired twice.** React 18 `StrictMode` (this app is wrapped in it, `main.tsx`) double-invokes effects in dev; the hydration effects' `hasHydrated*` guards were `useState`, which doesn't update in time for the second invocation to see it. Switched both to `useRef` — synchronous within the same invocation, so the second StrictMode pass correctly sees the guard already flipped.
3. **A resumed draft could show stale data.** `getOnboardingDraft`/`upsertOnboardingDraft` had no RTK Query cache tags at all. Within one continuing SPA session (client-side navigation, not a full reload — the only thing that clears the cache), a Save Draft never told the cache "this draft changed," so revisiting the same resume link could serve what was cached from the first visit. Added a new `OnboardingDraft` tag (`baseApi.ts`) with `providesTags`/`invalidatesTags` wiring, matching every other endpoint's convention.
4. **Payment step's method-selection grid had no footer at all** (no Back, no way to leave except via a completed method). Added Back / Save Draft / Next(disabled-until-a-method-is-picked) to that screen specifically — a new `onSaveDraft: () => Promise<void>` prop on `PaymentStepProps`, distinct in shape from every other step's `onSaveDraft` (nothing to merge in yet, since no method is chosen).
5. **Forms' "Save Draft" was indistinguishable from a real Submit, server-side.** Both called the same `submitForms`/`OnboardingService.submitForms`, which unconditionally advanced status to `PENDING_ACTIVATION`. Added an `isDraft?: boolean` field (`UpdateFormsDto`, threaded through the frontend mutation and the wizard's Forms Save Draft handler) — `isDraft: true` persists whatever responses exist (including none) but explicitly re-asserts `PENDING_FORMS` instead of advancing. New test file `onboarding.forms.service.spec.ts` (5 tests) — `submitForms` had no coverage at all before this.
6. **Payment-grid Save Draft (item 4) needed a real status, not just a link-less blob draft.** User request: completing Billing then clicking Save Draft on the Payment grid — before choosing any method — should leave a real, resumable `PENDING_PAYMENT` record. New `onSaveDraftAtPaymentGrid` (`OnboardingWizardPage.tsx`) runs the same `ensureCustomerCreated` → `submitPlan` sequence Card/carve-out already use, with no `stripeCustomerId` (none exists yet) — `submitPlan`'s existing `PENDING_PAYMENT` status write is exactly the target state, no new backend work needed for this half.

   **Correctness gap found and fixed while building item 6**: if a real (paymentless) Client already exists from this new grid-level Save Draft, and the staff member *then* picks Card and completes a real charge, `onCommitCardPayment`'s `ensureCustomerCreated(company, stripeCustomerId)` call would short-circuit on the already-existing `customerId` and never attach the newly-charged guest Stripe Customer — silently leaving `Client.stripeCustomerId` null despite a real, successful charge, which would later surface as a confusing "No Stripe customer on file" error at `activate()` time, well after the money had already moved. Fixed at `recordPayment` time instead (the moment `onCommitCardPayment` already calls next, and the first point a real charge's Stripe Customer id is known for certain): `OnboardingService.recordPayment` gained an optional `stripeCustomerId` parameter — if the Client has none on file yet, a new race-safe repo method (`attachStripeCustomerIdIfMissing`, same conditional-update pattern as `StripeService.ensureStripeCustomer`) attaches it before the existing savePaymentMethod/billing-date logic runs. Kept off the shared `RecordPaymentDto` (also used by the fully public `PUT /external/:customerId/payment`) via a new internal-only `RecordInternalPaymentDto` subclass, same trust-boundary pattern as `CreateInternalOnboardingCustomerDto`. 4 new tests in `onboarding.record-payment.service.spec.ts` (attaches when missing, skips when already set, race-loses gracefully, never attempts when omitted).

**Verified live end-to-end**, not just unit tests, given real Stripe money movement was involved again: created a real record via `POST onboarding/request` with no `stripeCustomerId` → `PUT .../billing` confirmed `PENDING_PAYMENT` with `Client.stripe_customer_id` still null → a real guest SetupIntent/PaymentIntent confirmed server-side with a Stripe test card → `PUT .../payment` with the guest `stripeCustomerId` confirmed it landed on the *already-existing* Client row, payment method saved as Stripe default, billing dates stamped, status `PENDING_FORMS` → Forms → `activate` → a genuine ACTIVE Stripe recurring subscription. Test Stripe subscription and customer canceled/deleted afterward.

Full backend suite 588/592 (same 4 pre-existing `http-exception.filter.spec.ts`/`throttler.spec.ts` failures); `npm run build` clean. Frontend `type-check`/`lint` clean (same pre-existing baseline); full suite 56/64 (same pre-existing 8-test jsdom-gap baseline).

## Addendum (2026-09-11, later still) — staff resume email reintroduced for the Steps 1-4 blob-draft stage (user-reported: "not coming")

**Scope check against the two addenda above, to avoid confusing this with either**: the "2026-09-09" addendum removed a *staff-facing* `sendOnboardingDraftResumeEmail` from `OnboardingDraftService.upsert()` and replaced it with a client-facing, link-less `sendClientOnboardingStartedEmail` — that swap stands, unchanged. The "later same day" addendum immediately above added resume-link emails, but only from the **Payment step onward**, where a real `Client`/`OnboardingRequest` row already exists (`sendResumeEmailForDraft`/equivalent). Neither addendum left the *staff* member anything to click when saving a Steps 1-4 (Company/Package/Billing) blob draft, which has no real record yet — that gap is what the user hit.

**Fix:** reintroduced a staff-facing email under the same method name removed on 2026-09-09, `MailService.sendOnboardingDraftResumeEmail(to, label, draftId)` — a `?draftId=<id>` deep link (the blob-draft's own resume query param, distinct from the real-record stage's `?resume=<onboardingRequestId>`). `OnboardingDraftService.upsert()` now fires it to the acting staff member (`BmUserService.getById(createdBy)`) on **every** save, create or update alike — same no-dedup policy the real-record stage already uses, and deliberately different from the client "onboarding started" notice next to it, which still fires create-only and only once a client email has been typed in. Silently skipped if the staff user can't be resolved, matching this service's existing best-effort email pattern elsewhere.

No frontend change needed — `OnboardingWizardPage.tsx`'s `upsertOnboardingDraft` call site was already unconditional; the missing email was purely a backend gap.

4 new tests in `ancilebackend`'s `onboarding-draft.service.spec.ts` (resume email sent + correct args on create, sent again on update/re-save, skipped when staff user can't be resolved). Full backend suite 591/595 (same 4 pre-existing unrelated failures). `npm run build`/lint clean.

## Addendum (2026-09-28) — Package step: cards grouped into Main/Add-on sections (single selection unchanged)

**Decided:** `PackageStep.tsx` now renders two labeled sections — "Main Packages" and "Add-on Packages" — instead of one flat grid. A package is bucketed by its own Package Category (`Package.packageCategoryId` → that category's `isPrimary`, resolved via a new `useGetPackageCategoriesDropdownQuery()` call): `isPrimary === true` → Main Packages; `isPrimary === false` **or no category assigned** → Add-on Packages (the residual bucket, so a pre-existing uncategorized package — the norm today, since Package Category is a newly-added field — doesn't silently disappear from the picker). This is presentation only: the underlying `Controller name="planId"` is still one single-select `radiogroup` spanning both sections — picking a cycle button in either section still replaces whatever was previously selected anywhere, exactly as before. No data contract change (`PackageSection` is untouched).

**Why:** Requested directly, via screenshot, mirroring the Main/Add-on grouping already built for `CreateEditPlanDialog`'s product pickers and the Package Composition Rules doc. Confirmed via `AskUserQuestion` before implementing that this round was visual grouping only, *not* the true multi-package selection described in the addendum below — that's deliberately still exactly-one-package-total here.

**Implementation:** extracted `PackageCard`/`PackageSection` sub-components (shared by both sections, so they render identically) out of what was previously one inline `.map()`; `mainPackages`/`addonPackages` are two `useMemo`-filtered views over the existing `availablePackages`.

**Verified live:** screenshotted the running wizard — packages correctly split into their sections; selecting a card in one section then a different one in the other still leaves exactly one `[role="radio"][aria-checked="true"]` at a time (confirmed via automated click sequence, not just visual inspection). `npm run type-check`/`lint` clean.

## Addendum (2026-09-28, same day) — PROPOSED, NOT YET IMPLEMENTED: true multi-package selection (0-1 Main + N Add-ons in one onboarding)

**Status: design proposal, pending review.** Nothing in this section has been built. Written in response to a direct, twice-repeated request for the Package step's Add-on section to support selecting *several* packages at once (not just visually group them) — investigated first, since the existing single-package model turned out to run deep enough that building it without a review checkpoint was declined in favor of writing this up first (`AskUserQuestion`).

**Problem:** a client legitimately needs one Main package plus several Add-on packages as one onboarding, one client relationship — not a chain of separate wizard runs, each creating its own `Client`. The current model can't express this: `PackageSection.planId` is a single string, read as such at **6+ call sites** in `OnboardingWizardPage.tsx` (one per payment-method commit path: Card guest-checkout, ACH, save-draft-at-payment-grid, the deferred `commitOnboarding` path, etc.), and the backend's `Subscription` model, while structurally allowing several rows per `OnboardingRequest`/`Client` (`subscriptions: Subscription[]` already exists), is only ever *driven* one-at-a-time — `CommitOnboardingDto.subscription` is a single nested object, and `OnboardingService.activate()`/`activateAch()` both hard-read `request.currentSubscription` (singular).

**Constraint to enforce:** 0 or 1 package with `isMain: true` selected; 0 to many with `isMain: false`. Mirrors `CreateEditPlanDialog`'s Main/Add-on product picker and the backend's `assertAtMostOneMainProduct` guard on `PackageProduct.isRequired` — same rule, one level up (packages instead of products-within-a-package).

**Proposed data contract:**
```ts
export interface PackageSelectionEntry {
  planId: string;
  planType: 'weekly' | 'monthly' | 'annual';
  chargeCycle: 'weekly' | 'monthly';
  backendProductIds: string[];
  isMain: boolean;
}
export interface PackageSection {
  selections: PackageSelectionEntry[];  // length >= 1; at most one isMain: true
  notes?: string;
}
```
`packageSchema` replaces its single `planId` string with `selections: z.array(...).min(1)` plus a whole-schema `.superRefine` rejecting more than one `isMain: true` entry. `PackageStep.tsx`'s Main section becomes a real 0-1 radio pick (same `NONE`-sentinel pattern already used for Main Product in `CreateEditPlanDialog`); Add-on becomes a genuine multi-select (toggle membership in `selections`, not single-replace).

**Confirmed, does NOT need to change:** `BillingStep.tsx` shows no price today at all (only billing cycle, billing email, currency, notes) — so summed pricing has nothing to render there. The Forms step's cross-product field-merge logic (`fieldDedup.ts`, see `onboarding-multi-product-form-merge.spec.md`) already operates on a flat product list, package-unaware — a wider `backendProductIds` union (now spanning every selected package's products, not one package's) flows through it with **no changes needed** to that file.

**Proposed backend change:** `CommitOnboardingDto.subscription` (one object) → `subscriptions: CommitOnboardingSubscriptionDto[]` (1+, at most one `isMain`). `OnboardingRequestRepository.commitOnboarding()`'s transaction loops `tx.subscription.create()` once per entry instead of once total (confirmed: no schema migration needed — `Subscription`'s required fields are all already resolvable per-package, and multiple rows per `onboardingRequestId` already work today, just never exercised). `OnboardingRequest.currentSubscription`/`subscriptionId` (singular, `@unique`) is set to the Main package's subscription (or the first-created one, if no Main was picked) — preserving every existing singular-consumer code path (`updatePlan`, `updateBilling`, `recordPayment`, list views) exactly as-is for pre-commit-flow purposes, rather than rewriting all of them to iterate the plural relation.

**Biggest open gap, flagged not resolved — activation:** `activate()`/`activateAch()` only ever activate `currentSubscription`. Left as-is, only the Main (or arbitrary-first) package's subscription would ever get a real Stripe recurring subscription and go `ACTIVE`; every other selected package's `Subscription` row would be created but permanently stuck `PENDING`, silently never billed. Recommended fix: loop the Stripe-subscription-creation step (`StripeService.createRecurringSubscription()`) across *every* `Subscription` row just created in that commit, producing N independent Stripe subscriptions (one Stripe Subscription per package) — confirmed as the natural extension, since `createRecurringSubscription()` already creates one Stripe Subscription per call with a single line item, no existing multi-price-line-item batching to repurpose instead. Its idempotency key (`sub-create-${stripeCustomerId}-${anchor}`) would need `planId` folded in too, or two packages activated at the same anchor in the same request would collide.

**Open questions — need an explicit decision before implementation starts:**
1. **Setup fee.** If 2+ selected packages each define their own setup fee, is the client charged the sum of all of them, or only the Main package's?
2. **Mixed billing cycles.** Can a client pick one weekly package + one monthly package together, or must every selected package share one cycle? *Recommend requiring a shared cycle* — the alternative means multiple billing anchors/renewal dates per client from one onboarding, which nothing in this Stripe integration or `BillingStep.tsx`'s single `chargeCycle` display is built to represent.
3. **ACH / Payment Link / Manual Invoice pricing.** Only the Card guest-checkout price-resolution call site (`POST onboarding/guest/payment-intent` → `OnboardingRepository.findPlanForPricing`, today keyed on one `planId`) was traced precisely enough to spec here. The other three payment methods have their own analogous resolution points that need the same array generalization — their exact call sites are implementation-time discovery, not assumed complete by this document.
4. **Frontend files this touches**, once approved: `types.ts`, `schemas.ts`, `PackageStep.tsx`, `OnboardingWizardPage.tsx` (every one of the 6+ `draft.package.planId` call sites plus `buildCommitPayload`), `PaymentStep.tsx` (Card's price-intent call confirmed; ACH/Link/Invoice per open question 3), `BillingStep.tsx` only if open question 2 resolves toward allowing mixed cycles.
5. **Backend files this touches**, once approved: `commit-onboarding.dto.ts`, `onboarding.service.ts` (`commit`/`activate`/`activateAch`), `onboarding-request.repository.ts` (`commitOnboarding`, `activateWithSubscription`), `stripe.service.ts` (`createRecurringSubscription`'s idempotency key), the guest payment-intent endpoint + `OnboardingRepository.findPlanForPricing`.

**Explicitly out of scope:** the external self-service registration flow (already single-product-select-only, per `onboarding-multi-product-form-merge.spec.md`'s own scope note) — untouched. Changing an already-active client's package set after onboarding — still a create-flow-only concern.

**Test plan, once implementation begins:** unit-test `packageSchema`'s "at most one Main" refinement (mirrors `onboarding-multi-product-form-merge.spec.md`'s pattern of pure-function unit tests ahead of a real test runner); backend test asserting a 3-package selection (1 Main + 2 Add-on) commit creates exactly 3 `Subscription` rows sharing one `onboardingRequestId`; live Stripe-test-mode verification that N real recurring subscriptions are created and billed independently once the activation-loop decision above is implemented.

## Addendum (2026-10-15): Onboarding Requests list — row action-menu copy codified per explicit lifecycle rules

**Context:** the list page's status badges and row action menu (`OnboardingRequestsListPage.tsx`) were built incrementally across the addenda above, with no single place documenting the intended behavior per status. An explicit business-rule request ("Payment Completed + Form Submitted → Active", etc.) prompted auditing the existing implementation against those rules before changing anything — this addendum records both what was already correct and the one actual change made.

**The three independent axes the row already derives (unchanged by this addendum):**
1. **`OnboardingStatus`** (`DRAFT` / `PENDING_PAYMENT` / `PENDING_FORMS` / `PENDING_ACTIVATION` / `ACTIVE`) — the real backend enum, rendered via `OnboardingStatusBadge`.
2. **`Client.pendingSubscriptionConflict`** — a deferred Main-package conflict (set by `activateExternalOnboarding()` or the external self-registration resume flow); rendered as a separate "Needs Attention" badge alongside the status badge, never replacing it.
3. **Staging-request status** (`'PENDING' | 'ERROR'`, excludes `'PROCESSED'`) — a company/client-identity mismatch staged for review, a row shape entirely distinct from a real `OnboardingRequest` (`onboardingStatus: undefined`); rendered as "Needs Mapping" (`PENDING`) or "Retry Failed" (`ERROR`) instead of the status badge.

**Confirmed against the business rules, no change needed:**
- **Active** (payment + forms done): `OnboardingStatusBadge` already shows "Active"; the action-menu conditions (line ~517) already resolve to no special item for a plain `ACTIVE` row with no draft/conflict/staging flag — falls through to the table's default empty-action state.
- **Needs Attention / Needs Mapping** (conflict or staging mismatch): already shows the badge rules above, and the action menu already renders **only** "Retry Onboarding" for these rows — `continueHref` and `canResendResumeLink` are both already forced `null`/`false` whenever `pendingSubscriptionConflict` is true (so "Continue"/"Submit Form" can never render alongside it), and a staging row's `onboardingStatus` is always `undefined` (so "Retry Activation" can never render alongside it either). No two action items can ever appear together on one of these rows.
- **Draft** ("Save to Draft" clicked): badge "Draft"; action label is "Continue" → `/onboarding?draftId=<draftId>`, resuming from the last saved step. Already correct, unchanged.
- **Pending Payment** / **Pending Activation** (not covered by the four business rules — explicit decision: leave as-is): `PENDING_PAYMENT` keeps today's plain "Pending payment" badge with no dedicated action; `PENDING_ACTIVATION` keeps its existing "Retry Activation" menu item (`handleRetryActivation` → `POST onboarding/:customerId/activate`), unchanged.

**The one actual change:** **Pending Forms** (payment done, forms not yet submitted) — the action-menu item's label changes from the generic "Continue" to **"Submit Form"**, since the real next action for this specific status is submitting the Forms step, not an ambiguous "continue." The underlying navigation is unchanged (`<Link to="/onboarding?resume=<id>">`, landing in the wizard on the Forms step) — this was deliberately NOT rebuilt as a separate modal/route; the existing wizard-resume mechanism already does the job, and introducing a second form-entry surface alongside it was explicitly rejected as unnecessary scope. Every other status still showing this same `continueHref`-backed item (`DRAFT`'s own "Continue" is a *different* conditional branch, label unaffected) keeps the "Continue" label.

**Not built, explicitly descoped:** a distinct "Payment Error" signal/badge — no such flag exists anywhere in the data model today (only `r.paid: boolean`, the three axes above, and backend-only Stripe failure logs); a payment failure during onboarding today either leaves a row at `PENDING_PAYMENT`/pre-commit (no record at all) or, if payment succeeded but a later step failed, surfaces through the existing `pendingSubscriptionConflict`/staging axes. Building a dedicated payment-error signal was out of scope for this pass — flagged here as a gap, not silently dropped.

## Test plan (deferred to Vitest wiring)

- Schema unit tests per step (invalid inputs rejected)
- Wizard integration: navigating forward + back preserves draft
- Mutation reducer: happy-path activation produces expected client/subscription shape
- Duplicate-email guard rejects and does not mutate mock DB
