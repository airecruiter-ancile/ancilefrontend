# Spec: Subscription actions (pause / resume / cancel)

- **Slug:** `subscription-actions`
- **Status:** Approved (self-authored, single-implementer session)
- **Version:** v0.1.0
- **BRD source:** BRD-002 (subscription lifecycle management)
- **Owner:** Frontend TL
- **Last updated:** 2026-08-22

## Problem

The subscriptions surface (V1) shipped as read-only. Finance, Renewal, and Sales cannot pause, resume, or cancel a subscription from the UI even though BRD-002 mandates these lifecycle transitions. V2 prototype shows pause + cancel modals with mandatory reasons and a resume affordance for paused subscriptions.

## In scope

- Pause a subscription (mandatory free-text reason, min 6 chars)
- Resume a paused or suspended subscription (no reason required per BRD-002)
- Cancel a subscription (mandatory reason from the four-value enum + optional notes)
- Row-level actions menu on Subscriptions list + Client 360° detail subscriptions table
- Lifecycle history is appended to the subscription record and mirrored as an activity entry
- Toast confirmation on success + destructive-toast on failure
- Cancelled and expired subscriptions surface no lifecycle actions
- Payment-failed subscriptions retain both resume and cancel affordances (pause is disabled — Stripe is already withholding service)

## Out of scope

- Actual Stripe API call (Phase 2 — backend proxies to Stripe)
- Actual push to ATS / Funnel (Phase 2 — backend fan-out)
- Bulk subscription actions
- Undo (cancellation is terminal per BRD-002)
- New subscription creation (separate spec — onboarding wizard)
- Retry-payment button for payment-failed rows (belongs in `billing-payments` spec)

## User stories

1. As a Finance user, I can pause an active subscription with a mandatory reason so services stop but billing history is preserved.
2. As a Renewal Manager, I can resume a previously paused subscription without re-entering a reason.
3. As a Super Admin, I can cancel a subscription with a structured reason (Client request / Non-payment / Breach of terms / Other) and free-text notes so the audit log records the commercial context.
4. As any authenticated staff, I can see that services propagate to ATS + Funnel (via a confirmation toast in Phase 1; via real backend fan-out in Phase 2).

## RBAC

- Requires `subscriptions:edit` (module × action). Phase 1 stubs Super Admin with all permissions, so the actions render for everyone in Phase 1.

## Data contract

Extends `Subscription` domain type (`src/types/domain.ts`):

- `stripeSubscriptionId?: string`
- `pauseReason?: string`
- `cancellation?: { reason: CancelReason; notes?: string; at: string }`
- `lifecycle?: SubscriptionLifecycleEntry[]`

New enum `CancelReason` = `client_request | non_payment | breach_of_terms | other`. Human labels colocated in `CANCEL_REASON_LABEL` for form rendering.

New `SubscriptionStatus` value: `payment_failed` (distinct from `suspended`; V2 prototype uses both).

## API

Three RTK Query mutations on the existing subscriptions api slice:

- `pauseSubscription({ id, reason, actor }) → Subscription`
- `resumeSubscription({ id, actor }) → Subscription`
- `cancelSubscription({ id, reason, notes?, actor }) → Subscription`

All three invalidate `{Subscription: LIST}`, `{Subscription: id}`, `{Client: LIST}`, `{Activity: LIST}` so dashboard, list, and detail all refetch.

## UX

- **(2026-09-08 — superseded)** Actions no longer live behind a row-level `MoreHorizontal` dropdown. `SubscriptionActionsMenu` now renders visible icon buttons directly in the row (Pause/Resume/Cancel, each with a tooltip), matching the Client Users page's established convention (BRD-009: icon buttons with tooltips, no hidden menu) instead of a one-off dropdown pattern. Requested directly — the dropdown's floating position, correct as it was, read as detached from the row it belonged to; a component reused elsewhere in the app was the more consistent fix than tuning that one menu's positioning. The `SubscriptionsListPage.tsx` row's `ID` column (the raw `Subscription.id` UUID) was also removed in the same pass — it's an internal identifier with no user-facing purpose on this list, and nothing links out from it.
- Pause and Cancel open confirmation dialogs (Radix Dialog via `<Dialog />` primitive)
- Resume fires directly (no dialog) and shows a success toast
- Toasts render through the new global `<ToastRegion />` (Redux `toast` slice)
- Amber notice on Pause; red notice on Cancel — pairs colour with an icon, meets accessibility rule
- Zod validation live per field; Escape closes the dialog (Radix behaviour); Enter submits the form

## Non-goals / anti-patterns to avoid

- No optimistic UI in Phase 1 — mock DB writes are synchronous; server latency simulation is 180ms; a spinner is enough. Real optimistic-with-rollback belongs behind real backend.
- No route-level page for the modal — dialogs are portal-mounted, no URL change.
- No global search / bulk actions.

## Success criteria

- TypeScript strict compiles clean
- Pause → status changes to `paused`, `pauseReason` set, lifecycle entry appended, activity feed picks it up
- Resume → status back to `active`, `pauseReason` cleared, lifecycle entry appended
- Cancel → status `cancelled`, `nextBillingDate` cleared, `cancellation` object populated, no further actions offered
- Dialog reason field validates and blocks submission when empty / too short
- ClientDetailPage and SubscriptionsListPage both surface the actions

## Test plan (deferred to Vitest wiring — see status.md follow-up)

- Reducer-level: pause/resume/cancel produce the expected next state
- Component: dialog renders subscription context, disables submit until reason valid, closes on success
- Integration: after mutation, both list and detail queries refetch (mock-DB-backed)
