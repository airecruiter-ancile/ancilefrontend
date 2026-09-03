# External client self-registration

## Problem

`LoginPage.tsx`'s "Register your company" link points at a dead placeholder
URL (`https://ancile.example.com/register`). Prospective clients have no way
to self-register; every customer today is created by internal staff through
the `/onboarding` wizard, which requires a BM session.

## Decision

A public, unauthenticated 5-step wizard at `/register`, outside
`RequireAuth`/`AppShell` (same top-level tier as `/login`). It reuses the
exact same backend business logic as the internal onboarding wizard
(`CustomerService`, `OnboardingService`, `PackageService`, `FormTemplateService`)
through a new, deliberately public `external` module — not by loosening auth
on the existing internal controllers.

**Not in scope:** activation. The flow ends at "Registration Submitted —
under review"; the customer is left in `PENDING_ACTIVATION` status. A BM
staff member later opens the customer from the internal side and activates —
same as today's manual review. This mirrors the pre-existing (currently
unused) `registrations` review-queue concept without duplicating its mock
implementation.

**Revision (2026-09-03):** adding the primary client user IS in scope after
all — see the Revision below. Originally deferred to a BM staff member doing
it manually post-registration, but `CompleteStep.tsx`'s own copy already
promised "your registered primary contact will receive access credentials
... via email invitation," and nothing in the flow ever created that
`ClientUser` row to back the promise. Worse, `OnboardingService.activate()`
hard-requires `clientUsers.length > 0` — without this step, no
self-registered customer could ever be activated by BM staff at all. This
wasn't a scope simplification, it was a gap.

## Backend — `src/modules/external-registration/`

New `ExternalRegistrationController` at `@Controller({ path: 'external', version: '1' })`,
**no** `@UseGuards` — deliberately and permanently public (unlike the
`products`/`form-templates` controllers' auth, which is commented out there
as a temporary, flagged-for-re-enabling hack; this module must not depend on
that). Delegates to the same services the internal `OnboardingController`
uses, passing `'SELF_REGISTRATION'` as the actor/`createdBy` string
(a plain `String` column on `Customer`/`Subscription`/`CardSaveAudit`, not a
FK — safe to use a sentinel with no matching Staff row). The global
`ThrottlerGuard` (`APP_GUARD`) still applies to every route including this
one, same as the rest of the API.

Routes (DTOs and response shapes identical to their internal counterparts —
verbatim reuse of `CreateCustomerDto`, `UpdatePlanDto`, `RecordPaymentDto`,
`UpdateFormsDto`, `GetFormTemplatesQueryDto`):

| Method & path | Delegates to |
|---|---|
| `GET external/products` | `ProductService.getAll()` |
| `GET external/packages?packageIds=&productType=` | `PackageService.listByProductIds` |
| `GET external/form-templates?productId=&status=PUBLISHED` | `FormTemplateService.getAll`, `product` relation stripped (same as internal) |
| `POST external/customers` | `CustomerService.create` |
| `PUT external/:customerId/billing` | `OnboardingService.updatePlan` |
| `POST external/:customerId/payment-intent` | `OnboardingService.createPaymentIntent` |
| `PUT external/:customerId/payment` | `OnboardingService.recordPayment` |
| `PUT external/:customerId/forms` | `OnboardingService.submitForms` |

No new Prisma models, no new business rules — this module is routing +
auth-boundary only.

## Frontend — `src/features/externalRegistration/`

- `api.ts` — RTK Query slice mirroring `onboarding/api.ts`'s arg/response
  shapes, pointed at `external/*` instead of `onboarding/*`.
- `schemas.ts` — zod schemas for the forms this flow has that the internal
  wizard doesn't combine the same way: `externalCompanySchema` (company step,
  industry/companySize omitted — optional server-side and not shown in the
  approved design), `externalPackageSchema` (package + billing cycle,
  mirrors the internal wizard's `planSchema`), and `externalBillingSchema`
  (billing email only — package/cycle already chosen in the prior step).
- `ExternalRegistrationPage.tsx` — owns the 6-step draft state (same pattern
  as `OnboardingWizardPage`, without the Users/Review steps), renders the
  dark-header + progress-bar chrome from the approved design, not the
  internal wizard's `PageHeader`/`WizardStepper`/Card chrome.
- `steps/`: `CompanyDetailsStep`, `SelectProductStep` (one or more products,
  no pricing shown or required to select, see Revision below), `SelectPackageStep`
  (package + billing cycle for the chosen product(s), see Revision below),
  `BillingDetailsStep` (billing email only), `PaymentStep` (Stripe card only —
  no ACH/link/invoice tabs; those need staff judgment this flow shouldn't
  expose to the public), `ProductInfoStep` (same dynamic form-builder
  rendering AND the same cross-product field-merge logic as the internal
  `ProductFormStep` — see Revision below).
- `router.tsx` — new top-level `{ path: '/register', element: <ExternalRegistrationPage /> }`,
  sibling to `/login`.
- `LoginPage.tsx` — "Register your company" now links to `/register`
  in-app instead of the dead placeholder URL.

### Revision (2026-09-03): split Select Product back into two steps

The original decision above folded the internal wizard's separate
Products + Plan steps into one `SelectProductStep` card grid, each card
showing its own resolved price inline. In practice this broke: a product
card is only selectable (`disabled={!found}`) when `GET external/packages?packageIds=<productId>&productType=INDIVIDUAL`
resolves a package with a `MONTHLY` price entry for that single product.
Any product without such an individual package — confirmed live for Manual
Recruitment and Video Interview, which only price as part of bundles/other
packages, not a standalone `INDIVIDUAL` one — renders permanently disabled
with "Pricing unavailable," making that product impossible to self-register
for at all.

**Corrected decision:** mirror the internal onboarding wizard's already-working
split exactly (`ProductsStep.tsx` → `PlanStep.tsx`):

- `SelectProductStep` now does product selection only — no pricing fetch, no
  disabled state, every active product selectable, same as the internal
  wizard's `ProductsStep` card grid (name + description only).
- A new `SelectPackageStep` (between Select Product and Billing Details)
  fetches `useGetExternalPackagesByProductsQuery({ productIds, productType })`
  and renders one selectable card per package/billing-cycle pricing entry —
  the same `role="radiogroup"` card pattern as `PlanStep.tsx`. If no package
  exists at all for the chosen product(s), the step auto-redirects back to
  Select Product with a destructive toast (`redirectedRef` guard against
  double-firing) — identical behavior to `PlanStep.tsx`'s own
  empty-eligible-packages handling, not a dead-end screen requiring a manual
  Back click.
- `BillingDetailsStep` drops its billing-cycle `<Select>` (cycle is now
  chosen in `SelectPackageStep`) and keeps only the billing email input +
  read-only summary of the already-chosen package/cycle/price.
- `getExternalProductPricing`/`useGetExternalProductPricingQuery` (the
  per-product-card pricing lookup this replaces) is removed — it has no
  remaining caller and duplicated `getExternalPackagesByProducts` in a
  narrower, buggier shape.
- `EXTERNAL_STEPS` grows to 6 entries: Company, Select Product, Select
  Package, Billing Details, Payment, Onboarding Form.

### Revision (2026-09-03, same day): allow selecting more than one product

The revision above still assumed external registration stays single-product
(`SelectPackageStep` always queried `productType: 'INDIVIDUAL'` for one
`backendProductId`). This undersold the fix — the external flow should carry
the *same* product-selection capability the internal wizard already has, not
a permanently-narrower one:

- `SelectProductStep` is now multi-select — a toggle-card grid identical to
  the internal wizard's `ProductsStep.tsx` (Controller-bound array,
  checkmark badge on selected cards, zod `min(1)`), not a single-select
  radio-style picker.
- `types.ts`'s `ProductSelection` (singular) is replaced by
  `ProductsSelection { productIds: string[]; backendProductIds: string[] }`
  — the exact shape of the internal wizard's `ProductsSection`. Display
  names are looked up on demand via `useGetExternalProductsQuery()` wherever
  needed (`SelectPackageStep`, `BillingDetailsStep`), same as the internal
  wizard's own steps do — never stored on the selection itself.
- `SelectPackageStep` derives `productType` exactly like `PlanStep.tsx`:
  `backendProductIds.length === 1 ? 'INDIVIDUAL' : 'BUNDLED'`, and gains the
  same Summary block (package/products/price) `PlanStep.tsx` shows once a
  package is selected.
- `ProductInfoStep` (the forms step) now takes `backendProductIds: string[]`
  and applies the exact same cross-product field-merge logic as the internal
  `ProductFormStep.tsx` (`mergeFieldsAcrossProducts`, see
  `onboarding-multi-product-form-merge.spec.md`) — selecting two+ products
  externally hits the identical duplicate-field problem (e.g. one product's
  "Name" vs another's "full name") the internal wizard already solves, so it
  reuses the same fix rather than a parallel one.
- Verified live against the real `external/*` API: selecting AI-Based
  Recruitment + Manual Recruitment resolves the one existing `BUNDLED`
  package ("AI starter Package 1", which prices all three products as a
  superset match — `PackageService.findByProductIds` requires the package to
  cover *at least* the selected products, not an exact set), and the two
  products' real published templates still merge to 3 fields (Name/full name
  merged, company sizes, Email) via the already-unit-verified
  `mergeFieldsAcrossProducts`.

### Revision (2026-09-03, same day): add the primary-user step

`EXTERNAL_STEPS` grows to 7 entries, appending `{ key: 'users', label: 'Add User', title: 'Add Primary User' }` after `forms`. Backend and frontend:

- **Backend:** new `POST external/:customerId/users` on `ExternalRegistrationController`, delegating to `OnboardingService.addSingleUser(customerId, dto, SELF_REGISTRATION_ACTOR)` — the exact same service method the internal wizard's `POST onboarding/:customerId/users` calls, reusing `ClientUserDto` verbatim. No new business logic; this module stays routing-plus-auth-boundary only, per the module's own stated design.
- **Frontend:** new `AddUserStep.tsx`, mirroring the internal wizard's `UsersStep.tsx` mechanically — one primary user, added via a single-user mutation, the add form replaced by a locked confirmation once saved, "Continue" blocked until a user exists. One deliberate deviation: the internal step starts blank (an admin adding someone else's details); this one pre-fills `fullName`/`email` from the company step's own contact info, since the person filling this in *is* that contact — re-typing what they already typed a step earlier would be pure friction with no compensating benefit in a public self-service form.
- **Not changed:** activation stays a BM-staff-only action on the internal side — this step only makes activation *possible* (satisfying `OnboardingService.activate()`'s `clientUsers.length > 0` guard), it doesn't trigger it. `CompleteStep.tsx`'s copy is unchanged and now actually accurate.
- Verified live end-to-end against the real backend: `POST external/:id/users` creates a `ClientUser` row with `createdBy: 'SELF_REGISTRATION'` and `isPrimary` set correctly on the first add; a duplicate-email retry correctly 409s with `USER_ALREADY_EXISTS`, which `AddUserStep.tsx` maps to a toast + red border on the email field per the established API-error-handling rules.

## Out of scope / flagged, not fixed here

`ProductController` and `FormTemplateController` currently have their auth
guards commented out with a `// TODO: auth temporarily disabled per request —
re-enable before merging` note — a pre-existing, unrelated issue. This
feature does not rely on that hole (see above) and does not fix it either;
flagging it here since it's a live gap in the current branch.
