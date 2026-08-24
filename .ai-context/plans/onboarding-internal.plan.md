# Plan: Internal client onboarding wizard

## Derived From
`.ai-context/specs/onboarding-internal.spec.md`

## Architecture Approach

- New feature folder `src/features/onboarding/` owns all wizard code + `api.ts` + `schemas.ts` + `types.ts` + step components under `steps/`. No leakage of onboarding types into shared domain.
- Wizard state lives in a single `useState<OnboardingDraft>` at the page level. Each step is a self-contained component with its own `useForm` + Zod resolver; on submit it hands validated data to the parent, which merges it into the draft and advances the current step.
- Stepper is a stateless presentational component (`WizardStepper`). It renders the eight steps + connectors based on `currentStep` + `completedSteps` props.
- Activation is a single RTK Query mutation (`activateOnboarding`) whose `queryFn` mutates mockDb through the existing choke-points (`addClient`, `addSubscription`, `pushActivity`). Payload matches the eventual REST body so Phase 2 replaces the queryFn with `query: { url, method, body }` without touching call sites.
- Success is a component swap inside the same `<Card />`, not a route change — keeps navigation stable and lets the user reset the wizard without a page reload.

## Data Model

New feature-local types (`src/features/onboarding/types.ts`) — none polluting `src/types/domain.ts`:

- `OnboardingDraft` (composite optional sections)
- `CompanySection`, `ProductsSection`, `PlanSection`, `BillingSection`, `PaymentSection`, `ProductFormSection`, `UserInvite`
- `WIZARD_STEPS` const + `WizardStepKey`
- `PaymentMethod` = `'stripe_link' | 'test_paid'`

Mock DB additions (`src/lib/api/mockDb.ts`):

- `nextClientId()`, `nextSubscriptionId()`, `nextStripeSubscriptionId()` — deterministic ID minting
- `addClient()`, `addSubscription()` — mutation choke-points paired with the existing `pushActivity()` / `mutateSubscription()`

## Constitution Check

- [x] **No new datastore** — reuses `mockDb.ts` only.
- [x] **Testing discipline** — Vitest wiring still open (tracked in status.md follow-ups). Spec captures the test plan.
- [x] **Security: card details never touch BM** — payment step deliberately offers only `stripe_link` / `test_paid`. No card input fields. Comment in `PaymentStep.tsx` cross-references the constitution rule.
- [x] **Security: PII never in URLs** — wizard state is component-local; no draft data ever leaves through the URL bar. Route path is a flat `/onboarding`.
- [x] **State: Redux Toolkit only** — mutation via RTK Query; wizard draft is per-page local state (not form state, not persisted across routes). No Zustand / Jotai / Context added.
- [x] **Forms: React Hook Form + Zod resolvers** — every step form uses `useForm({ resolver: zodResolver(schema) })`.
- [x] **UI primitives: shadcn/ui + Radix** — Select, Textarea, Label, Input, Button, Card, Badge all via `src/components/ui/`.
- [x] **Icons: lucide-react only** — `Check`, `Info`, `Send`, `Lock`, `CheckCircle2`, `Trash2`, `Plus`, `ClipboardCheck` — all lucide.
- [x] **No new npm dependency** — everything landed on existing deps.
- [x] **Route-level code splitting** — `OnboardingWizardPage` is `React.lazy` in `router.tsx`.
- [x] **RBAC declarative** — `<RequirePermission permission="customer_management:add" />` wraps the route element.

## Explicitly Deferred

- Resumable draft (backend token persistence) — Phase 2, tracked against `onboarding-internal` v0.4.
- Dynamic product forms (waits on `form-builder` spec) — until then, `ProductFormStep` is hardcoded to AI Recruitment fields.
- Stripe Elements iframe — waits on `stripe-payment-embed` spec.
- Self-service registration path — separate spec (`onboarding-self-service`), reuses the mutation.
- Optimistic UI on activation — nothing to optimise until real HTTP round-trip.

## Sequencing

1. `types.ts` + `schemas.ts` — the contract every step depends on.
2. Extend `mockDb.ts` with ID minting + `addClient` / `addSubscription`.
3. `api.ts` — activation mutation with duplicate-email guard + tag invalidation.
4. `WizardStepper.tsx` — presentational.
5. Step components in order: `CompanyStep`, `ProductsStep`, `PlanStep`, `BillingStep`, `PaymentStep`, `ProductFormStep`, `UsersStep`, `ReviewStep`, `SuccessStep`.
6. `OnboardingWizardPage.tsx` — stitches steps + owns draft + calls mutation.
7. `router.tsx` — swap `Navigate` redirect for the real page behind `<RequirePermission />`.
8. `Sidebar.tsx` — un-disable Onboarding link.
9. Repoint Dashboard + Clients "Onboard client" CTAs from `/clients` to `/onboarding`.
10. Update `.ai-context/status.md` + append `.ai-context/prompt_history.md`.
