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

## Addendum (2026-09-11) — list page polls so a Stripe-dashboard change shows up unattended

**Trigger:** user request that pause/cancel stay in sync regardless of which side the action happens on — the app, or Stripe's own dashboard. The backend side (`ancilebackend`'s webhook processor now detects a Stripe-dashboard pause too, not just cancel — see that repo's `recurring-subscription-billing.spec.md` 2026-09-11 addendum) keeps the database itself correct in real time, but this page had no live-refresh mechanism at all — confirmed no polling/`refetchOnFocus` exists anywhere in this app (`keepUnusedDataFor: 300` in `baseApi.ts` was deliberately set to avoid refetching on tab switches). A staff member already looking at this page when a webhook updated the DB in the background wouldn't see it without taking some action or reloading.

**Decided (via `AskUserQuestion`):** poll every ~20s while the page is open, over the lighter refetch-on-focus-only or manual-only alternatives — a Stripe-side change should appear within seconds of an already-open page, not only after switching tabs away and back.

## Addendum (2026-09-11, later) — prorated client credit when pausing mid-cycle

**Trigger:** looking at Stripe's own dashboard pause dialog (which offers crediting unused time), the user asked whether that needed to be replicated here. After confirming none of Stripe's own credit/invoice-timing options apply to how this app pauses (`pause_collection: {behavior:'void'}` — no invoice, nothing to credit), the user confirmed a real requirement: pausing mid-cycle should credit the client for their unused remaining time via an **immediate Stripe refund**, with **staff reviewing/confirming the amount first** (both confirmed via `AskUserQuestion` against the alternatives — a balance-credit-for-later, and a fully-automatic no-review flow).

**`PauseSubscriptionDialog.tsx`:** on open, fires a new `useGetPausePreviewQuery` (`GET subscriptions/:id/pause-preview`, deliberately uncached — the suggested amount decays every second the dialog sits open). When the backend reports `eligible: true`, a new "Credit to client for unused time (optional)" amount field appears, defaulted to the suggested prorated amount (via `setValue`, not `reset`, so it never clobbers a reason staff already started typing), editable, with a short explanatory line. When not eligible — no paid invoice yet, the period's already elapsed, or (see backend section) the only invoice on file is a synthetic first-cycle charge with no real Stripe Invoice to refund against — the dialog is unchanged from before this addendum, reason-only. The existing required Reason field is untouched either way; clearing the amount to 0 pauses with no credit exactly as before.

`pauseSubscriptionSchema` gained an optional `refundAmount` (dollars, `min(0)`; the real cap against the invoice total is enforced server-side — this is UX assistance only). `pauseSubscription`'s mutation body omits `refundAmountCents` entirely unless a positive amount was actually set.

**Backend** (`ancilebackend`): new `GET subscriptions/:id/pause-preview` and an optional `refundAmountCents` on `PATCH subscriptions/:id/pause`'s body. `SubscriptionService.pause()` now issues the refund (via `BillingService.refundForPause`, reusing the exact validation/Stripe-call shape the Billing page's own Refund feature already uses) *before* the Stripe pause call — if the refund fails, the whole pause aborts and the subscription is left untouched, same "money-affecting call first" ordering `pause()` already used for its own Stripe call.

**Real gap caught before shipping, not by live-triggering it:** the proration source is the subscription's latest `PAID` `SubscriptionInvoice` row — but a subscription's very first billing cycle is charged directly via a raw PaymentIntent at onboarding (`BillingService.recordFirstCycleInvoice`), stamped with a synthetic `stripeInvoiceId` (`first-cycle-<subscriptionId>`) that was never a real Stripe Invoice object. Confirmed live against this dev environment: **100% of its current paid invoices (6/6) are this synthetic kind** — meaning, unguarded, the preview would have claimed every current subscription eligible for a credit that would then 502 the instant staff actually confirmed it (`stripe.invoices.retrieve('first-cycle-87')` has nothing to resolve). Fixed with a new `isSyntheticFirstCycleInvoice()` check in both `getPausePreviewForSubscription` (reports not-eligible, no error) and `refundForPause` (a clean 400 instead of a Stripe 502, as a defensive second layer) — this is a pre-existing limitation the original Billing-page Refund feature already silently had for the same reason, just newly surfaced by pulling this invoice into a preview shown proactively on every pause rather than only when staff picks a specific invoice to refund.

18 new backend unit tests across `proration.util.spec.ts`, `billing.pause-refund.service.spec.ts`, `billing.repository.spec.ts`, `subscription.service.spec.ts` (proration math incl. clamping/rounding, preview eligibility incl. the synthetic-invoice guard, refund-before-pause ordering, pause aborts entirely if the refund throws, unchanged behavior when no amount is given); 8 new frontend `pauseSubscriptionSchema` tests. Full backend suite 626/630 (same 4 pre-existing unrelated failures); backend `build`/lint clean. Frontend `type-check`/lint clean; full suite 61/69 (same pre-existing 8-test jsdom-gap baseline).

**Not yet live-verified end-to-end** (flagged honestly rather than skipped silently): every subscription in this dev environment is still on its first billing cycle, so there's no real Stripe Invoice anywhere yet to actually exercise the refund call itself against — the guard above was confirmed live to correctly prevent the 502 for every one of them, but the happy-path refund (a subscription that's renewed at least once) needs a real second-cycle invoice to exist first, which none currently do.

`SubscriptionsListPage.tsx`'s `useGetSubscriptionsQuery({ status: 'all' })` gained `{ pollingInterval: 20000 }` — RTK Query stops polling automatically on unmount, so this is scoped to this one page and doesn't touch the app-wide `keepUnusedDataFor` convention. No other change — `SubscriptionActionsMenu.tsx`, the pause/cancel dialogs, and the three mutations were already correct (Stripe-first, then DB).
