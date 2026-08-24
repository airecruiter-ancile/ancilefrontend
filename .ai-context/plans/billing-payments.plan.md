# Plan: Billing &amp; Payments (invoices + Stripe webhook status)

## Derived From
`.ai-context/specs/billing-payments.spec.md`

## Architecture Approach

- New feature folder `src/features/billing/` owns page + api + schemas + reusable components. `InvoicesTable` and `RefundInvoiceDialog` are shared between `/billing` and the Client 360° Payments card — one component, one behaviour, one cache path.
- Three new baseApi tags: `Invoice`, `WebhookEvent`, `BillingKpis`. KPI invalidation on refund + retry is coarse (single `CURRENT` id) because the KPIs are recomputed server-side in Phase 2 and the frontend never mutates them directly.
- Retry-failed-payment produces two writes: the invoice status flip + a synthetic delivered webhook event. Keeping the fan-out in the mutation body (rather than a separate `dispatch(pushWebhookEvent)`) means the UI can trust cache invalidation instead of doing manual optimistic updates.
- Status-badge additions (`InvoiceStatusBadge`, `WebhookStatusBadge`) live in the shared `StatusBadge.tsx` so the whole app uses the same status vocabulary and colour mapping.

## Data Model

Additions to `src/types/domain.ts`:

- `InvoiceStatus`, `RefundReason` (enum) + label map, `InvoiceRefund`, `Invoice`
- `WebhookEventType`, `WebhookDeliveryStatus`, `WebhookEvent`
- `BillingKpis`
- `payment.refunded` added to `ActivityKind`

Additions to `src/lib/api/mockDb.ts`:

- Seed arrays: `invoices`, `webhookEvents`, `billingKpis`
- Mutation choke-points: `mutateInvoice()`, `mutateWebhookEvent()`, `pushWebhookEvent()`

## Constitution Check

- [x] **No new datastore** — reuses `mockDb.ts`.
- [x] **Testing discipline** — Vitest wiring still open (tracked in status.md). Spec captures the test plan.
- [x] **Security: card details never touch BM** — no card fields anywhere in the billing surface. Refund goes through Stripe-hosted flow on the backend (Phase 2); Phase 1 records the intent.
- [x] **Security: no PII in URLs** — search + status live in component state, not query params. Client-scoped invoice fetch uses opaque `clientId`.
- [x] **Security: no Stripe payment identifiers logged** — `stripePaymentIntentId` is stored + rendered but never `console.log`d. Toasts use invoice ID (BM-owned) only.
- [x] **State: Redux Toolkit only** — all reads/writes via RTK Query; refund modal state is component-local.
- [x] **Forms: React Hook Form + Zod** — refund modal uses `useForm({ resolver: zodResolver(refundInvoiceSchema) })`.
- [x] **UI primitives: shadcn/ui + Radix** — Dialog, Select, Input, Textarea, Label, Card, Tabs, Table all via `src/components/ui/`.
- [x] **Icons: lucide-react only** — `CreditCard`, `AlertTriangle`, `AlertOctagon`, `CheckCircle2`, `CalendarClock`, `Search`, `FileDown`, `Repeat`, `RefreshCcw`, `Zap` — all lucide.
- [x] **No new npm dependency** — everything is on existing deps.
- [x] **Route-level code splitting** — `BillingPage` is `React.lazy` in `router.tsx`.
- [x] **RBAC declarative** — `<RequirePermission permission="billing_payments:view" />` wraps the route element.
- [x] **Empty states are actionable** — `<EmptyState />` with retry callbacks, not bare "No data."

## Explicitly Deferred

- Real PDF generation — Phase 2 (backend serves via signed Stripe URL; PDF button currently toasts a note).
- Chargeback / dispute UI — waits on BRD update.
- `billing_payments:edit` gating on refund + retry actions — pending `<Can />` component work.
- Live Stripe webhook receiver + signature verification — backend responsibility (Phase 2).
- Multi-currency invoice display — BRD §17.

## Sequencing

1. Extend `src/types/domain.ts` with billing / webhook types + `payment.refunded` activity kind.
2. Extend `src/lib/api/mockDb.ts` with seed data + mutation choke-points.
3. Add `Invoice`, `WebhookEvent`, `BillingKpis` tag types on `baseApi`.
4. Author `features/billing/api.ts` (5 endpoints: kpis, invoices, events, refund, retry-payment, retry-webhook).
5. Author `features/billing/schemas.ts` (refund Zod schema).
6. Extend `StatusBadge.tsx` with `InvoiceStatusBadge` + `WebhookStatusBadge`.
7. Build `RefundInvoiceDialog`, `InvoicesTable`, `WebhookStatusPanel`.
8. Build `BillingPage` stitching KPIs + invoice table + webhook panel.
9. Add Payments card to `ClientDetailPage`; add `Activity` invalidation tag on `getClientById` so refund/retry ripple into the account activity feed.
10. Enable `/billing` route in `router.tsx` (drop old `Navigate` redirect); un-disable sidebar link.
11. Register `features/billing/api` in `src/app/store.ts` so RTK Query sees the endpoints.
12. Update `.ai-context/status.md` + append `.ai-context/prompt_history.md`.
