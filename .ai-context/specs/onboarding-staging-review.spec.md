# Spec: Onboarding Staging & Review — Retry UI

## Spec ID
onboarding-staging-review

## Status
Approved

## Supersedes
This spec supersedes `external-onboarding-company-mismatch.spec.md` (both repos) — see that file's own superseded notice, and `ancilebackend`'s `onboarding-staging-review.spec.md` for the full backend rationale and what changed from the prior draft.

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | User | 2026-10-11 | Approved | Approved alongside the backend spec's own Gate 1 — same "continue" response, same confirmed decisions (two-dialog separation, no payment step, reuse of existing pickers). |

## Linked BRD
No existing BRD entry covers this. Addended to BRD-001 ("Centralised client onboarding") once Gate 1 passes — see that entry's existing addendum history for the pattern.

## Intent
A new staging-row type lands on `OnboardingRequestsListPage` alongside the existing Main-package conflict: when an external-admin onboarding submission's client email already belongs to a different Company, the backend now returns success (not a 409) and records an `OnboardingStagingRequest` row instead. This page must list those rows the same way it lists real `OnboardingRequest` rows, drafts, and Main-package-conflict rows today, show the same "Retry Onboarding" button pattern already built, but route it to a **new** two-step dialog — distinct from `ResolveSubscriptionConflictDialog` — that lets staff map the request onto a real Company and Client, then confirm (and optionally change) the package. No payment step anywhere in this flow: the client already completed Stripe checkout before this request was ever submitted.

## Context
- Builds on: `OnboardingRequestsListPage.tsx`'s existing row-shell pattern (`isDraft`/`pendingSubscriptionConflict`/"Retry Onboarding" button — see this repo's own `.ai-context/specs/onboarding-internal.spec.md`), and `CompanyStep.tsx`'s existing/new-company + existing-client picker UX (reused here, not reinvented).
- Backend contract: `ancilebackend/.ai-context/specs/onboarding-staging-review.spec.md` — `GET /onboarding/staging-requests`, `POST /onboarding/staging-requests/:id/resolve`.
- Explicitly NOT reusing `ResolveSubscriptionConflictDialog.tsx`'s contents (per the original user decision this carries forward: two conflict types, two distinct dialogs sharing only the row/button shell).

## API Contract
Consumed, not owned by this repo — see the backend spec for full detail. Summary:
- `GET onboarding/staging-requests` → `{ data: StagingRow[], total, page, limit, totalPages }`, `StagingRow = { id, registrationSource, attemptedCompanyName, clientName, clientEmail, packageId, errorNotes, status, createdAt }`.
- `POST onboarding/staging-requests/:id/resolve` with `{ companyId, clientId?, package: { packageId, billingCycle, isMain? } }` → the created request; `clientId` omitted creates a new Client under `companyId` using the staging row's original `clientName`/`clientEmail`.

## Acceptance Criteria
1. onboarding-staging-review.AC1 — Given a pending staging row exists, when `OnboardingRequestsListPage` loads, then a row for it appears (mixed into the same list as real requests/drafts, newest-first) showing the attempted company/client name, its `registrationSource`, and a "Retry Onboarding" button.
2. onboarding-staging-review.AC2 — Given that row, when "Retry Onboarding" is clicked, then a NEW dialog (`ResolveStagingRequestDialog`) opens — not `ResolveSubscriptionConflictDialog` — starting on a company/client mapping step.
3. onboarding-staging-review.AC3 — Given the mapping step, when staff pick an existing Company, then a company dropdown (reusing `useGetCompaniesDropdownQuery`) appears, and selecting one reveals that company's existing clients (`useGetDirectoryClientsDropdownQuery`) to optionally pick from — same interaction shape as `CompanyStep.tsx`'s own existing-company/existing-client pickers.
4. onboarding-staging-review.AC4 — Given a company (and optionally a client) chosen, when staff click Next, then a second step shows a package/billing-cycle picker pre-filled with the staging row's originally-submitted package, editable before confirming.
5. onboarding-staging-review.AC5 — Given the package step, when staff click Confirm, then `POST onboarding/staging-requests/:id/resolve` fires with the chosen company/client/package, a success toast shows, the dialog closes, and the row disappears from the pending list on refetch — with NO payment-related UI anywhere in this flow.
6. onboarding-staging-review.AC6 — Given the resolve call fails (e.g. the newly chosen package still conflicts with an active Main package), when the error returns, then it's parsed via the shared `parseApiError`/toast pattern — the dialog does not silently close or lose the staff's in-progress selections.
7. onboarding-staging-review.AC7 — Given a staging row whose `status` is `ERROR` (a resolve attempt itself failed), when the list renders, then it shows a distinct badge/indicator from a `PENDING` row (e.g. destructive-variant "Needs Attention" badge with the stored `errorNotes` as a tooltip/detail), and "Retry Onboarding" re-opens the same dialog pre-filled with the original payload so staff can retry with corrected inputs.

## Unit Test Cases (spec-derived)
_No test runner exists in this repo yet (`ancilefrontend/CLAUDE.md`'s documented gap) — these are the assertions a future RTL test would make, verified by hand in the interim via `npm run type-check`, `npm run lint`, and manual exercise of the live UI._

| Test ID | Maps to AC | Scenario | Expected |
|---|---|---|---|
| onboarding-staging-review.UT01 | AC1 | Pending staging rows exist | Row renders with correct company/client text + button |
| onboarding-staging-review.UT02 | AC2 | Button clicked | `ResolveStagingRequestDialog` opens, `ResolveSubscriptionConflictDialog` does not |
| onboarding-staging-review.UT03 | AC3 | Existing Company picked | Client dropdown appears scoped to that company |
| onboarding-staging-review.UT04 | AC4 | Next clicked | Package step shows prefilled selection, editable |
| onboarding-staging-review.UT05 | AC5 | Confirm clicked, success | Mutation called with correct body; toast; dialog closes; list invalidated |
| onboarding-staging-review.UT06 | AC6 | Confirm clicked, 409 | Toast shows parsed message; dialog stays open with selections intact |
| onboarding-staging-review.UT07 | AC7 | Row has `status: ERROR` | Distinct badge/tooltip rendered; dialog pre-fills original payload on reopen |

## Explicitly Out of Scope
- No changes to `ResolveSubscriptionConflictDialog.tsx` or the Main-package conflict flow.
- No "New Company" option in the mapping dialog's Company step — per the underlying scenario (the submitted new-company name already failed specifically because the *client* belongs elsewhere; staff are mapping onto something that already exists, not creating another new company here). If staff genuinely need to create a brand-new company for this row, they decline the match and handle it manually outside this flow — not solved by this dialog.
- No bulk-resolve / dismiss-without-resolving action.
- No UI for Cases A/B/C's existing automatic resolution (existing-company+new-client, etc.) — those already work with no staging and no UI change, confirmed out of scope on the backend side too.

## Non-Functional Constraints (from constitution.md)
- Follows the existing `apiError.ts` parse-and-toast pattern for all failure branches — no bespoke error handling.
- Dialog must leave all staff-made selections intact across any error path (same rule `CompanyStep.tsx` already follows for its own duplicate/validation errors).

## Implementation Status
- 2026-10-11 — Implemented per this spec. `api.ts` gained `StagingRequestRow`/`toFrontendStagingRow`/`getStagingRequests` (unpaginated-for-now, `limit: 100`, same padding `OnboardingDraft`'s own list uses)/`resolveStagingRequest` (reuses the existing `OnboardingDraft` RTK Query tag type for list invalidation rather than inventing a new tag type). `StatusBadge.tsx` gained `StagingRequestBadge({status})` — "Needs Mapping" (warning) for `PENDING`, "Retry Failed" (destructive) for `ERROR`, visually distinct per AC7. New `ResolveStagingRequestDialog.tsx`: two-step (Company+optional-existing-Client → Package/billing-cycle/Main-vs-Addon), reusing `useGetCompaniesDropdownQuery`/`useGetDirectoryClientsDropdownQuery`/`useGetPackagesDropdownQuery` verbatim, no "New Company" option per Explicitly Out of Scope, `parseApiError`/toast on failure with selections left intact (no `reset()`), re-seeds from the row's own payload on every open (covers AC7's retry-with-prefill for an `ERROR` row too, since both statuses carry the same payload shape). `OnboardingRequestsListPage.tsx`: staging rows folded into the existing combined row list (real requests + drafts + staging now), filtered to `status !== 'PROCESSED'` (a processed row has already become a real request, shown through the normal path instead), a new `stagingDialogRowId` state parallel to the existing `conflictRow` one, button + dialog wired alongside the Main-package conflict's own.
- `npx tsc -b --noEmit` clean, `npx eslint` clean (zero new warnings) on all 4 touched/added files.
- NOT done this round: an actual browser click-through of the new dialog — no browser-automation tool was connected in this session. Verified instead via a direct `curl` against the live backend confirming `GET onboarding/staging-requests` is registered and correctly 401s without auth (not 404) — confirms the route exists and the guard applies, but does not confirm the dialog's own rendering/interaction logic. Manual UI verification is recommended as a follow-up before calling this fully done.
- Deferred, not done this round (matches the backend spec's own deferral): no UI exists for wiring the self-registration flow's identical `USER_COMPANY_MISMATCH` case into this same staging mechanism, since the backend doesn't stage it either.
