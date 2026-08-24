# Spec: Billing &amp; Payments (invoices + Stripe webhook status)

- **Slug:** `billing-payments`
- **Status:** Approved (self-authored, single-implementer session)
- **Version:** v0.4.0
- **BRD source:** BRD-003 (Stripe billing), BRD-012 (integrations — Stripe webhooks)
- **Owner:** Frontend TL
- **Last updated:** 2026-08-22

## Problem

Finance has no BM-side view of invoice history, refunds, or webhook health. When a Stripe webhook fails silently, dunning falls out of sync and no one notices until a client escalates. Refunds today are issued in the Stripe Dashboard with no audit trail in BM.

V2 prototype defines a Billing screen with four KPIs, an invoice table, and a webhook health surface. This spec covers that page plus a client-scoped Payments section on the Client 360°.

## In scope

- New `/billing` route guarded by `billing_payments:view`
- Four KPIs: MRR (+delta), payment success rate, failed payments count, upcoming renewals (7 days)
- Invoice history table: search + status filter, per-row actions (PDF, Refund for paid, Retry for failed)
- Refund modal (Radix Dialog + Zod): amount ≤ invoice total, reason enum, optional notes
- Retry-failed-payment action (single-click); success writes a synthetic `invoice.payment_succeeded` webhook event
- Webhook status panel: alert banner if any recent event is `failed`, retry action per failed event, chronological delivery log with attempt counts
- New client-detail Payments card that reuses the invoice table (client-scoped, no client column)
- Reused across billing + client-detail: `InvoicesTable`, `RefundInvoiceDialog`, `InvoiceStatusBadge`, `WebhookStatusBadge`

## Out of scope

- Live Stripe webhook receiver (backend concern)
- Real PDF generation (button toasts a Phase 2 note; production serves via signed Stripe URL)
- Card handling in BM (constitution — never)
- Dunning schedule configuration (BRD §11.4 — configured in Stripe Dashboard, not BM)
- Invoice creation UI (invoices are created by Stripe on the billing cycle; BM only observes)
- Chargeback / dispute UI (separate spec if BRD raises it)

## User stories

1. As a Finance user, I can see current MRR, success rate, failed count, and upcoming renewals at a glance.
2. As a Finance user, I can filter or search invoices and issue a refund with a mandatory reason.
3. As a Finance user, I can retry a failed payment and see the resulting webhook delivery in the log.
4. As a Super Admin, I get an immediate red banner + one-click retry when a Stripe webhook delivery fails.
5. As a Sales user viewing a client, I can see that client's full invoice history without leaving the customer page.

## RBAC

- `/billing` requires `billing_payments:view`.
- Refund + retry-payment actions currently render for anyone with view; a follow-up will gate them on `billing_payments:edit` when `<Can />` lands.

## Data contract

New domain types (`src/types/domain.ts`):

- `InvoiceStatus` = `paid | open | failed | refunded | void`
- `RefundReason` enum + `REFUND_REASON_LABEL` map
- `Invoice`, `InvoiceRefund`
- `WebhookEventType` = `invoice.payment_succeeded | invoice.payment_failed | customer.subscription.deleted | customer.subscription.updated`
- `WebhookDeliveryStatus` = `delivered | failed | retrying`
- `WebhookEvent`
- `BillingKpis`
- Added `payment.refunded` to `ActivityKind`

New tag types on `baseApi`: `Invoice`, `WebhookEvent`, `BillingKpis`.

## API

`features/billing/api.ts` extends the baseApi with:

- `getBillingKpis()`
- `getInvoices({ status?, clientId?, search? })`
- `getWebhookEvents({ status?, limit? })`
- `refundInvoice({ invoiceId, amount, reason, notes?, actor })` — status must be `paid`, amount ≤ invoice total
- `retryFailedPayment({ invoiceId, actor })` — status must be `failed`; on success pushes synthetic delivered webhook + `payment.succeeded` activity
- `retryWebhookDelivery({ eventId })` — flips a failed event to delivered, bumps `attemptCount`

## UX

- Layout: 4 KPIs top, then 2-column grid — invoice history (2/3) + webhook panel (1/3)
- Refund modal defaults amount to full invoice total so single-click flow is fast for the common case
- Failed rows expose Retry; paid rows expose PDF + Refund; refunded rows show refunded amount underneath and expose PDF only
- Webhook panel shows red banner when any recent event failed, green ack when all delivered
- Toast on every mutation success + destructive-toast on failure via the shared `<ToastRegion />`

## Non-goals / anti-patterns

- No raw Stripe API calls from the browser — the constitution forbids this and it would leak the secret key. Phase 2 backend proxies.
- No inline invoice editing — invoices are Stripe-owned artefacts; BM cannot legally mutate them beyond refund.
- No client data in the URL — filters live in component state (search/status), not query params, until the review of the query-param policy in the Clients list PR.

## Success criteria

- TypeScript strict clean
- Refund a paid invoice → status flips to `refunded`, activity feed shows `payment.refunded`, MRR unaffected (Stripe handles proration server-side in Phase 2)
- Retry a failed invoice → status flips to `paid`, new delivered webhook appears, activity feed shows `payment.succeeded`
- Retry a failed webhook → status flips to `delivered`, attempt count increments, red banner disappears
- Client-detail Payments section renders only invoices for that client

## Test plan (deferred to Vitest wiring)

- Refund schema: amount &gt; invoice total rejected; wrong status rejected
- Retry-payment mutation: status guard, activity + webhook side-effects
- Webhook retry mutation: already-delivered guard
- Component: `InvoicesTable` renders the right actions per status
