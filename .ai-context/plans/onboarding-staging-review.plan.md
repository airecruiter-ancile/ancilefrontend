# Plan: Onboarding Staging & Review — Retry UI

## Derived From
.ai-context/specs/onboarding-staging-review.spec.md

## Architecture Approach
Mirrors the existing Main-package conflict's file placement exactly:
- `src/features/onboarding/api.ts` — add `getStagingRequests` query + `resolveStagingRequest` mutation, alongside the existing `resolveSubscriptionConflict` mutation.
- `src/features/onboarding/ResolveStagingRequestDialog.tsx` — new file, sibling to `ResolveSubscriptionConflictDialog.tsx`, NOT reusing it.
- `src/features/onboarding/OnboardingRequestsListPage.tsx` — extend the existing row-union logic (which already mixes real requests + drafts into one `OnboardingListRow[]`) with a third source (staging rows), add a `stagingConflict`-equivalent row flag, wire a second local-dialog-open state (`stagingRow`, parallel to the existing `conflictRow`), add the dialog render at the bottom near the existing `ResolveSubscriptionConflictDialog` render.
- `src/components/StatusBadge.tsx` — add a distinct badge for a staging row (`status: PENDING` vs `ERROR` get different variants — `ERROR` should read differently from the existing generic `SubscriptionConflictBadge` "Needs Attention", per spec AC7).

No new route, no new page — same page, same table, additional row source and a second dialog.

## Data Model
No local state beyond component state — this is server state via RTK Query, no Redux slice needed (matches `conflictRow`'s existing pattern: `useState` for "which row's dialog is open", RTK Query cache invalidation handles refetch after resolve).

Company/Client pickers reuse existing hooks verbatim, no new data-fetching code:
- `useGetCompaniesDropdownQuery` (`@/features/clients/directoryApi`)
- `useGetDirectoryClientsDropdownQuery` (`@/features/clients/directoryApi`, `{ companyId }`)
- `useGetPackagesDropdownQuery` (`@/features/products/api`, for the package step)

## Constitution Check
- [x] No new datastore introduced without ADR — server state only, no new Redux slice.
- [x] Testing discipline matches constitution.md — no test runner exists yet (documented gap); plan states exact assertions per spec's Unit Test Cases table, verified by hand (`npm run type-check`, `npm run lint`, manual exercise).
- [x] Security posture matches constitution.md — reuses existing authenticated RTK Query base (`baseApi.ts`'s Bearer-token injection), no new auth surface.

## Explicitly Deferred
- No visual redesign of `OnboardingRequestsListPage.tsx`'s table beyond the minimum needed to add the new row type/button — out of scope.
- `ERROR`-status staging row's retry-with-prefill behavior (AC7) needs the dialog to accept an optional "reopen with existing payload" prop — scoped as part of the dialog's own props interface, not a separate component.

## Sequencing
1. **api.ts** — add `BackendStagingRow` interface + `toFrontendStagingRow()` mapper (matching `BackendPackage`/`toFrontendPackage`'s existing pattern), `getStagingRequests` query (`providesTags: [{ type: 'OnboardingDraft', id: 'LIST' }]` — reuse an existing tag type rather than inventing a new one, since this list refetches alongside the same onboarding-request list already does) and `resolveStagingRequest` mutation (`invalidatesTags` matching `resolveSubscriptionConflict`'s own existing invalidation).
2. **StatusBadge.tsx** — add `StagingRequestBadge({ status })` returning the Needs-Attention-style badge for `PENDING`/`ERROR` with visually distinct variants (e.g. `warning` for `PENDING`, `destructive` for `ERROR`), following `SubscriptionConflictBadge`'s existing minimal-component pattern.
3. **ResolveStagingRequestDialog.tsx** — new two-step dialog:
   - Step 1 (Company/Client): reuses `CompanyStep.tsx`'s existing-company-only picker pattern (Existing Company dropdown → existing-client dropdown scoped to it), explicitly no "New Company" mode per spec's Explicitly Out of Scope.
   - Step 2 (Package): reuses the package/billing-cycle/Main-vs-Addon picker pattern from `PackageStep.tsx`, pre-filled from the staging row's stored payload.
   - Confirm → calls `resolveStagingRequest`, same `parseApiError`/toast pattern as `ResolveSubscriptionConflictDialog.tsx`'s own `handleConfirm`.
   - Props: `{ open, onOpenChange, stagingRequestId, originalPayload, onResolved }` — `originalPayload` pre-fills both steps (covers the AC7 retry-with-prefill case too, since a `PENDING` and an `ERROR` row both carry the same payload shape).
4. **OnboardingRequestsListPage.tsx** — add `useGetStagingRequestsQuery`, fold its rows into the existing combined row list (same spot `drafts` are folded in today), add the `stagingRow` open-state + button + dialog render.
5. **Manual verification** — exercise the live UI against a dev backend once the backend half (or at least a mocked response) is available: trigger the company-mismatch case, confirm the row appears, open the dialog, resolve it, confirm the row disappears and the real request shows up as a normal row.
6. **Docs** — `npm run type-check` + `npm run lint` clean; BRD-001 addendum per `CLAUDE.md`'s documentation-update step.
