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

**Not in scope:** adding client users, and activation. The flow ends at
"Registration Submitted — under review"; the customer is left in
`PENDING_ACTIVATION` status. A BM staff member later opens the customer from
the internal side, adds the primary user via the existing Users step (using
the contact info captured in step 1), and activates — same as today's manual
review. This mirrors the pre-existing (currently unused) `registrations`
review-queue concept without duplicating its mock implementation.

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
- `schemas.ts` — zod schemas for the two forms this flow has that the
  internal wizard doesn't combine the same way: `externalCompanySchema`
  (company step, industry/companySize omitted — optional server-side and not
  shown in the approved design) and `externalBillingSchema` (billing cycle +
  billing email only; plan/product already chosen in step 2).
- `ExternalRegistrationPage.tsx` — owns the 5-step draft state (same pattern
  as `OnboardingWizardPage`, without the Users/Review steps), renders the
  dark-header + progress-bar chrome from the approved design, not the
  internal wizard's `PageHeader`/`WizardStepper`/Card chrome.
- `steps/`: `CompanyDetailsStep`, `SelectProductStep` (products-with-pricing
  cards, folding the internal wizard's separate Products+Plan steps into
  one, per the approved design), `BillingDetailsStep`, `PaymentStep`
  (Stripe card only — no ACH/link/invoice tabs; those need staff judgment
  this flow shouldn't expose to the public), `ProductInfoStep` (same dynamic
  form-builder rendering as the internal `ProductFormStep`, including the
  shared `groupFieldsIntoRows` layout).
- `router.tsx` — new top-level `{ path: '/register', element: <ExternalRegistrationPage /> }`,
  sibling to `/login`.
- `LoginPage.tsx` — "Register your company" now links to `/register`
  in-app instead of the dead placeholder URL.

## Out of scope / flagged, not fixed here

`ProductController` and `FormTemplateController` currently have their auth
guards commented out with a `// TODO: auth temporarily disabled per request —
re-enable before merging` note — a pre-existing, unrelated issue. This
feature does not rely on that hole (see above) and does not fix it either;
flagging it here since it's a live gap in the current branch.
