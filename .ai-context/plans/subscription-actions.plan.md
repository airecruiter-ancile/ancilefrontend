# Plan: Subscription actions (pause / resume / cancel)

## Derived From
`.ai-context/specs/subscription-actions.spec.md`

## Architecture Approach

- Extend the existing `subscriptions/api.ts` RTK Query slice with three mutations. No new slice. No new store keys.
- Introduce a small `toast` Redux slice + `<ToastRegion />` component mounted once in `AppShell` so mutation success / failure feedback lives at the app level rather than being threaded through props.
- Reason validation via Zod schema in `features/subscriptions/schemas.ts` — colocated per constitution "Zod schema lives in `<feature>/schemas.ts`."
- Row-level actions render through `SubscriptionActionsMenu` (Radix DropdownMenu wrapped in `src/components/ui/`). Dialog state is owned by the parent surface (list page and client-detail page), not inside the menu — keeps a single dialog instance regardless of row count.
- Mock-DB writes go through a single `mutateSubscription()` choke-point in `mockDb.ts` and `pushActivity()` so what needs to move to a real backend in Phase 2 is obvious.

## Data Model

- `Subscription`: add `stripeSubscriptionId?`, `pauseReason?`, `cancellation?`, `lifecycle?`
- `SubscriptionStatus`: add `payment_failed`
- New enum `CancelReason` + `CANCEL_REASON_LABEL` map + `SubscriptionLifecycleEntry`

No new backing store; the existing mock-DB arrays are mutated in place.

## New shadcn primitives added (wrap Radix, no direct feature imports)

- `src/components/ui/dialog.tsx`
- `src/components/ui/dropdown-menu.tsx`
- `src/components/ui/label.tsx`
- `src/components/ui/select.tsx`
- `src/components/ui/textarea.tsx`

All wrap `@radix-ui/*` packages already in `package.json` — no new npm dependencies.

## Constitution Check

- [x] **No new datastore introduced without ADR** — reuses `mockDb.ts`. `toast` slice is a plain Redux slice, not a new datastore.
- [x] **Testing discipline matches constitution.md** — Vitest wiring is a separate deferred follow-up (see status.md). Test _plan_ is captured in the spec.
- [x] **Security posture matches constitution.md** — no PII logged; actor recorded in lifecycle entry uses `session.displayName`; reason free-text is stored but not surfaced in URLs.
- [x] **State: Redux Toolkit only** — mutations via RTK Query; ephemeral toast state via a dedicated slice; no Zustand/Jotai/Context.
- [x] **Forms: React Hook Form + Zod resolvers** — both dialogs use `useForm({ resolver: zodResolver(schema) })`.
- [x] **UI primitives: shadcn/ui + Radix** — Dialog / DropdownMenu / Select / Label / Textarea all added under `src/components/ui/`, no direct `@radix-ui/*` imports in feature code.
- [x] **Icons: lucide-react only** — `MoreHorizontal`, `PauseCircle`, `PlayCircle`, `XCircle`, `AlertTriangle`, `AlertOctagon`, `Check`, `Circle`, `ChevronDown`, `ChevronUp`, `ChevronRight`, `Compass`, `ArrowLeft`, `CheckCircle2`, `Info`, `X`, `XCircle` — all lucide.
- [x] **No new npm dependency** — Radix packages, Zod, React Hook Form, `@hookform/resolvers` were all already declared in `package.json`.
- [x] **RBAC declarative** — no imperative `state.auth.session?.permissions.includes(...)` inside the components; row visibility of actions is controlled by subscription status (business rule), not by permission literal.

## Explicitly Deferred

- Optimistic UI + rollback — Phase 2, when real HTTP round-trip makes it worthwhile.
- Vitest test wiring — added to status.md as a follow-up; test plan is captured in the spec for when the runner is wired.
- Real Stripe API + ATS / Funnel fan-out — Phase 2 backend.

## Sequencing

1. Add shadcn primitives (dialog, dropdown-menu, label, textarea, select).
2. Add `toast` slice + `<ToastRegion />` + mount in AppShell + register in store.
3. Reseed `mockDb.ts` to V2 prototype values (USD, V2 customer names, `payment_failed`) — done in this pass so old INR seed doesn't clash with V2 pricing on new screens.
4. Extend `Subscription` type + add `CancelReason` enum + `SubscriptionLifecycleEntry`.
5. Add `pauseSubscription` / `resumeSubscription` / `cancelSubscription` mutations to `features/subscriptions/api.ts`.
6. Add `schemas.ts` with Zod.
7. Build `PauseSubscriptionDialog`, `CancelSubscriptionDialog`, `SubscriptionActionsMenu`.
8. Wire into `SubscriptionsListPage` and `ClientDetailPage`.
9. Fix missing `NotFoundPage` referenced by `router.tsx` (pre-existing broken import surfaced by first type-check).
10. Update `.ai-context/status.md` + append `.ai-context/prompt_history.md`.

## Follow-ups filed against status.md

- `subscriptions:edit` guard via `<Can permission="subscriptions:edit" />` once the RBAC wrapper is factored out of `<RequirePermission />`.
- Vitest + RTL wiring across the repo — currently absent (`npm scripts` has no `test`).
- ESLint config missing (v9 flat-config migration) — surfaced but not fixed here.
