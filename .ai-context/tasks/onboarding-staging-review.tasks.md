# Tasks: Onboarding Staging & Review — Retry UI

## Derived From
.ai-context/plans/onboarding-staging-review.plan.md

## Sequence
- [x] onboarding-staging-review.T01 — `api.ts`: `BackendStagingRow` interface, `toFrontendStagingRow()` mapper, `getStagingRequests` query, `resolveStagingRequest` mutation. — Acceptance: AC1, AC5
- [x] onboarding-staging-review.T02 — `StatusBadge.tsx`: `StagingRequestBadge({ status })` — distinct `warning`/`destructive` variants for `PENDING`/`ERROR`. — Acceptance: AC7
- [x] onboarding-staging-review.T03 — `ResolveStagingRequestDialog.tsx`: Step 1 (existing-Company-only + scoped existing-Client picker, no New Company mode), Step 2 (package/billing-cycle/Main-vs-Addon, prefilled from `originalPayload`), Confirm → `resolveStagingRequest`, `parseApiError`/toast on failure, selections preserved across errors. — Acceptance: AC2, AC3, AC4, AC5, AC6
- [x] onboarding-staging-review.T04 — `OnboardingRequestsListPage.tsx`: fold staging rows into the combined row list, add button + dialog-open state + dialog render. — Acceptance: AC1, AC2
- [~] onboarding-staging-review.T05 — Manual verification against a live/mocked backend: trigger the mismatch case end-to-end, confirm row appearance → dialog → resolve → row disappears → real request now shows normally. **Partial**: no browser-automation tool was available this session — verified the route is live/auth-guarded via direct `curl` instead, not a real click-through. Recommend a manual pass before considering this fully done.
- [x] onboarding-staging-review.T06 — `npm run type-check` + `npm run lint` clean. BRD-001 addendum. Log to session history per this repo's own convention.
