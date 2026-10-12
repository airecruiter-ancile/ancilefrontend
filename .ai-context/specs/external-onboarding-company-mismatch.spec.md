# Spec: External Onboarding Company/Client Mismatch — Retry UI

## Spec ID
external-onboarding-company-mismatch

## Status
Superseded by `onboarding-staging-review` (2026-10-11) — never implemented, Gate 1 was never granted. Kept in place for its design-rationale prose; do not implement from this file. See `onboarding-staging-review.spec.md` for the current, revised design.

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | _pending_ | — | Superseded | Superseded by `onboarding-staging-review.spec.md` before Gate 1 review ever occurred. |

## Linked BRD
No existing BRD entry covers external-admin onboarding's conflict-deferral behavior — this is new scope, addended to BRD.md under a new entry once Gate 1 passes (see ancilebackend's own spec for the backend half of this work: `.ai-context/specs/external-onboarding-company-mismatch.spec.md` in that repo).

## Intent
A second deferred-conflict type lands on `OnboardingRequestsListPage` alongside the existing Main-package conflict: when an external-admin onboarding submission's client email already belongs to a different Company, the backend now returns success (not a 409) and records an `ExternalOnboardingConflict` row instead. This page must list those rows the same way it lists real `OnboardingRequest` rows and drafts today, show the same "Retry Onboarding" button already built for the Main-package case, but route it to a **new** two-step dialog — distinct from `ResolveSubscriptionConflictDialog` — that lets staff map the request onto a real Company and Client, then confirm (and optionally change) the package. No payment step anywhere in this flow: the client already completed Stripe checkout before this request was ever submitted.

## Context
- Builds on: `OnboardingRequestsListPage.tsx`'s existing row-shell pattern (`isDraft`/`pendingSubscriptionConflict`/"Retry Onboarding" button — see this repo's own `.ai-context/specs/onboarding-internal.spec.md`), and `CompanyStep.tsx`'s existing/new-company + existing-client picker UX (reused here, not reinvented).
- Backend contract: `ancilebackend/.ai-context/specs/external-onboarding-company-mismatch.spec.md` — `GET /onboarding/external-conflicts`, `POST /onboarding/external-conflicts/:id/resolve`.
- Explicitly NOT reusing `ResolveSubscriptionConflictDialog.tsx`'s contents (per user decision: two conflict types, two distinct dialogs sharing only the row/button shell).

## API Contract
Consumed, not owned by this repo — see the backend spec for full detail. Summary:
- `GET onboarding/external-conflicts` → `{ data: ConflictRow[], total, page, limit, totalPages }`, `ConflictRow = { id, attemptedCompanyName, clientName, clientEmail, packageId, reason, createdAt }`.
- `POST onboarding/external-conflicts/:id/resolve` with `{ companyId, clientId?, package: { packageId, billingCycle, isMain? } }` → the created request; `clientId` omitted creates a new Client under `companyId` using the conflict's original `clientName`/`clientEmail`.

## Acceptance Criteria
1. external-onboarding-company-mismatch.AC1 — Given a pending company/client-mismatch conflict exists, when `OnboardingRequestsListPage` loads, then a row for it appears (mixed into the same list as real requests/drafts, newest-first) showing the attempted company/client name and a "Retry Onboarding" button.
2. external-onboarding-company-mismatch.AC2 — Given that row, when "Retry Onboarding" is clicked, then a NEW dialog (`ResolveCompanyMismatchDialog`) opens — not `ResolveSubscriptionConflictDialog` — starting on a company/client mapping step.
3. external-onboarding-company-mismatch.AC3 — Given the mapping step, when staff pick "Existing Company", then a company dropdown (reusing `useGetCompaniesDropdownQuery`) appears, and selecting one reveals that company's existing clients (`useGetDirectoryClientsDropdownQuery`) to optionally pick from — same interaction shape as `CompanyStep.tsx`'s own existing-company/existing-client pickers.
4. external-onboarding-company-mismatch.AC4 — Given a company (and optionally a client) chosen, when staff click Next, then a second step shows a package/billing-cycle picker pre-filled with the conflict's originally-submitted package, editable before confirming.
5. external-onboarding-company-mismatch.AC5 — Given the package step, when staff click Confirm, then `POST onboarding/external-conflicts/:id/resolve` fires with the chosen company/client/package, a success toast shows, the dialog closes, and the row disappears from the pending list on refetch — with NO payment-related UI anywhere in this flow.
6. external-onboarding-company-mismatch.AC6 — Given the resolve call fails (e.g. the newly chosen package still conflicts with an active Main package), when the error returns, then it's parsed via the shared `parseApiError`/toast pattern — the dialog does not silently closeor lose the staff's in-progress selections.

## Unit Test Cases (spec-derived)
_No test runner exists in this repo yet (`ancilefrontend/CLAUDE.md`'s documented gap) — these are the assertions a future RTL test would make, verified by hand in the interim via `npm run type-check`, `npm run lint`, and manual exercise of the live UI._

| Test ID | Maps to AC | Scenario | Expected |
|---|---|---|---|
| external-onboarding-company-mismatch.UT01 | AC1 | Pending conflicts exist | Row renders with correct company/client text + button |
| external-onboarding-company-mismatch.UT02 | AC2 | Button clicked | `ResolveCompanyMismatchDialog` opens, `ResolveSubscriptionConflictDialog` does not |
| external-onboarding-company-mismatch.UT03 | AC3 | Existing Company picked | Client dropdown appears scoped to that company |
| external-onboarding-company-mismatch.UT04 | AC4 | Next clicked | Package step shows prefilled selection, editable |
| external-onboarding-company-mismatch.UT05 | AC5 | Confirm clicked, success | Mutation called with correct body; toast; dialog closes; list invalidated |
| external-onboarding-company-mismatch.UT06 | AC6 | Confirm clicked, 409 | Toast shows parsed message; dialog stays open with selections intact |

## Explicitly Out of Scope
- No changes to `ResolveSubscriptionConflictDialog.tsx` or the Main-package conflict flow.
- No "New Company" option in the mapping dialog's Company step — per the underlying scenario (the submitted `newCompanyName` already failed specifically because the *client* belongs elsewhere; staff are mapping onto something that already exists, not creating another new company here). If staff genuinely need to create a brand-new company for this row, they can decline the match and handle it manually outside this flow — not solved by this dialog.
- No bulk-resolve / dismiss-without-resolving action.

## Non-Functional Constraints (from constitution.md)
- Follows the existing `apiError.ts` parse-and-toast pattern for all failure branches — no bespoke error handling.
- Dialog must leave all staff-made selections intact across any error path (same rule `CompanyStep.tsx` already follows for its own duplicate/validation errors).
