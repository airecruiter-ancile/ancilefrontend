# Business Requirements Document — Ancile Business Manager

_The BRD entries below are numbered per INT SDD §7. Each entry is the source a spec pulls from. The full BRD PDF (`Ancile_BM_BRD.pdf`, V1.0, 19 Aug 2026) is the authoritative source; this file is the working index engineers author specs against._

Format per SDD §7: `BRD-NNN: <title>` · Raised by · Business need · Sponsor · Priority · Decided (at BRD stage) · Open (deferred to spec) · Notes.

---

### BRD-001: Centralised client onboarding
**Raised by:** Ancile Product · **Sponsor:** Head of Product · **Priority:** High (foundational)
**Business need:** Onboarding is manual and inconsistent today. Sales, Finance, and Ops each hold partial state. Every new commercial relationship starts from ambiguity.
**Decided:** Both an **internal path** (BM staff onboards client) and a **self-service path** (client registers via public portal) must exist from day one. Default Customer:Tenant ratio is 1:1. Onboarding is resumable via email link if abandoned.
**Open at BRD stage:** Whether self-service portal is same repo or a separate marketing-adjacent app — deferred to architecture (`architecture.md`).
**Notes:** BRD §7. Onboarding status model has 6 states (draft, pending_payment, pending_forms, pending_activation, active, suspended).

**Frontend implementation (v0.9.x — 2026-09-03):**

Self-service portal decided as **same repo** — new public route `/register` (`src/features/externalRegistration/`), outside `RequireAuth`/`AppShell` entirely, same tier as `/login`. Reachable from the login page's "Register your company" link (previously a dead placeholder URL). Five steps (company details, product/package selection, billing, Stripe card payment, product-specific onboarding form) against the backend's new unauthenticated `/api/v1/external/*` API — see `ancilebackend` BRD-006 for what that flow does and does not cover yet (no email verification, not resumable, no BM Admin visibility into abandoned attempts).

Backend added a `registrationSource` (`INTERNAL` / `EXTERNAL`) field on the customer record; surfaced as a "Registration Source" column (badges: "Internal" / "Self-Registered") on the Customers list (`ClientsListPage.tsx`) so BM staff can tell which path a given customer came through.

### BRD-002: Subscription lifecycle management
**Raised by:** Finance · **Sponsor:** CFO · **Priority:** High
**Business need:** No formal subscription lifecycle system exists. Pausing, resuming, cancelling, and renewal follow-up are ad hoc, which creates billing disputes and revenue leakage.
**Decided:** States: `pending`, `active`, `paused`, `suspended`, `cancelled`, `expired`. Pause and cancellation both require a reason (mandatory field). All lifecycle changes propagate to ATS + Funnel via API and are audit-logged.
**Notes:** BRD §10. A Customer may hold multiple active subscriptions simultaneously.

### BRD-003: Stripe-based recurring billing
**Raised by:** Finance · **Sponsor:** CFO · **Priority:** High
**Business need:** No integrated recurring billing exists. Manual invoicing at scale is unsustainable.
**Decided:** Stripe is the sole processor. One Stripe Customer per BM Customer; multiple subscriptions share the Stripe Customer. BM listens to `invoice.payment_succeeded`, `invoice.payment_failed`, `customer.subscription.deleted`, `customer.subscription.updated`. Stripe built-in dunning drives retries; on exhaustion BM sets subscription → `suspended`.
**Notes:** BRD §11. PCI: card details never enter BM.

### BRD-004: Dynamic RBAC for internal staff
**Raised by:** Security + Ops · **Sponsor:** CISO · **Priority:** High
**Business need:** No unified RBAC across BM functions. Different teams need different views, and roles cannot be hardcoded — Ancile team composition evolves.
**Decided:** Fully dynamic RBAC. No hardcoded roles. Admin defines role names + assigns module-level permissions (View / Add / Edit / Delete). Users can hold multiple roles; permissions are additive. Only Super Admin can create/edit/delete roles. Roles cannot be deleted while users are assigned. All changes audit-logged.
**Notes:** BRD §6.3. Suggested default roles (Super Admin, Ops, Sales, Finance, Renewal Manager, Product Manager, Support) are starting templates only.

### BRD-005: Microsoft SSO for internal auth
**Raised by:** Security · **Sponsor:** CISO · **Priority:** High
**Business need:** Ancile staff already live in Microsoft Entra ID. Local passwords would create a second identity surface and duplicate MFA policy.
**Decided:** OIDC over OAuth 2.0 against Azure AD / Entra ID. Multiple Azure AD tenants supported. Users must be pre-provisioned in BM before first login. MFA enforced at Microsoft, not in BM.
**Open at BRD stage:** JIT provisioning — **deferred to phase 2** (BRD §17). Phase 1 requires pre-provisioning.
**Notes:** BRD §6.1.

### BRD-006: Product, plan, and package catalogue
**Raised by:** Product · **Sponsor:** Head of Product · **Priority:** High
**Business need:** No commercial catalogue exists. Products (Manual, AI, Video Interview) are treated as separate offerings but Sales has no consistent way to bundle them.
**Decided:** Three initial products. Plans define price + billing cycle + usage limits per product. Packages bundle two or more products. Funnel is always bundled — never separately purchasable.
**Notes:** BRD §9.

**Frontend implementation (v0.6.x — 2026-08-28):**
- UI terminology: the Plans page is labelled **"Packages"** throughout (breadcrumb, page title, button labels, dialog title). The domain entity is still `Plan` internally; UI-facing label is Package.
- **Create/Edit Package dialog** fields: Package Name · Product Name (multi-select with per-product feature checkboxes) · Description · Billing Cycle Options (`monthly | annual | both`) · Currency (USD, read-only) · Monthly Price (USD) · Annual Price (USD) · Metric Name · Limit per Month · Overage Policy · Status.
- Overage policy enum: `notify_80_block_100` | `notify_only` | `allow_overage` | `block_at_limit`.
- Status values — **create**: `ACTIVE | INACTIVE`; **edit**: `ACTIVE | INACTIVE | ARCHIVED`.
- On create, frontend fans out: one `POST /products/{backendId}/plans` per (selected product × billing cycle). Multiple products + "both" billing = up to N×2 plan records per form submit.
- Feature selection is per-product; feature checkboxes auto-clear when a product row is removed or replaced.
- Products page button label: **"Add Product"**. Plans (Packages) page button: **"Add Package"**.

**Backend API contract (required — packages not yet real HTTP):**

| Method | URL | Purpose |
|---|---|---|
| `GET` | `/packages` | List packages (supports `search`, `include_inactive`, `page`, `limit`) |
| `POST` | `/packages` | Create package (returns 201 + full Package object) |
| `PATCH` | `/packages/:id` | Update package metadata or status |
| `DELETE` | `/packages/:id` | Soft delete preferred; hard delete returns 409 if FK constraint violated |

Package response shape must include `activeSubscriptions: number` so the UI can show "In Use" guards.

`DELETE` hard-delete: catch Postgres FK error `23503` (subscription references package) → return `409 Conflict` with message: _"Cannot delete package because it is currently assigned to active subscriptions. Deactivate it instead."_

Plans (real HTTP today — `GET /products/plans`, `POST /products/{id}/plans`, `PATCH /products/{id}/plans/{planId}`) are already integrated against the backend. Packages (`GET /packages`) are still mocked client-side; the backend module scaffold (`src/modules/packages/`) is in place pending Prisma migration and service implementation.

**Backend cross-references:** Full API spec → `ancilebackend/.ai-context/specs/packages-api.spec.md`. Backend implementation notes → `ancilebackend/.ai-context/BRD.md` (BRD-008). Frontend-derived OpenAPI contract → `.ai-context/specs/packages-api.swagger.yaml` (this repo).

### BRD-007: Usage tracking against plan entitlements
**Raised by:** Ops · **Sponsor:** Head of Ops · **Priority:** Medium
**Business need:** No consolidated view of client consumption vs plan limits. Ops can't proactively warn clients before they hit ceilings; Renewal can't see who's growing.
**Decided:** BM consumes usage events from ATS (event-driven or periodic sync). Tracks per-metric usage against plan-defined limits. Alerts at 80% (internal Ops) and 100% (per-product overage policy). Reset monthly, aligned to billing cycle.
**Open at BRD stage:** Overage policy (Block / Notify / Grace) per product — deferred to product-specific spec.
**Notes:** BRD §12.

### BRD-008: Dynamic form builder for onboarding
**Raised by:** Product · **Sponsor:** Head of Product · **Priority:** Medium
**Business need:** Products may require different onboarding information over time. Hardcoding forms per product creates ongoing frontend release friction.
**Decided:** Internal-only BM tool. Named forms, associated with products. Field types (text, number, email, phone, date, dropdown, multi-select, checkbox, file upload, textarea) with per-field validation. Conditional logic, drag-and-drop reorder, versioning (existing onboarding records reference the version used). Draft / Published / Archived states.
**Notes:** BRD §8. Not client-facing.

### BRD-009: Client user management via BM + Funnel invitation
**Raised by:** Ops · **Sponsor:** Head of Ops · **Priority:** Medium
**Business need:** Client users need Funnel access without giving them BM access. Invitations must be centrally trackable.
**Decided:** BM Admin creates client user records → email invitation (time-limited activation token) → user activates via Funnel → status updated in both systems. Client-side additional user creation happens in Funnel directly; BM stores the Funnel User ID for cross-reference. Clients themselves never access BM.
**Notes:** BRD §13.

**Frontend implementation (v0.6.x — 2026-08-28):**
- `isPrimary: boolean` flag on `ClientUser` domain type. Primary contacts shown with a filled amber star icon (tooltip: "Primary contact") inline with the user name.
- Row actions are icon buttons with tooltips (no text labels): `ShieldMinus` = Deactivate (red tint) · `Undo2` = Resend invitation · `ShieldCheck` = Reactivate (green tint).
- User cell: name (+ primary star) on first line; email on second line.
- Backend must expose `isPrimary` on the client user response and accept it on create/update.

**Backend cross-reference:** Implementation note → `ancilebackend/.ai-context/BRD.md` (BRD-012). Backend must add `isPrimary Boolean @default(false)` to the `ClientUser` Prisma model.

### BRD-010: Notifications (email-only in Phase 1)
**Raised by:** Ops · **Sponsor:** Head of Ops · **Priority:** Medium
**Business need:** Events (payment failed, usage at 80%, renewal in 7 days, user invited) need reliable outbound notification without hand-triggering.
**Decided:** Phase 1 = email only. In-app notification centre is Phase 2 (BRD §17). Email templates configurable by Admin. Internal alerts respect RBAC (only sent to users with the relevant module permission). All notifications logged.
**Notes:** BRD §14.

### BRD-011: Audit log
**Raised by:** Security + Compliance · **Sponsor:** CISO · **Priority:** High
**Business need:** Regulatory + internal-trust requirement to reconstruct who did what and when across every commercial and access-control action.
**Decided:** Tamper-proof. Records timestamp (UTC, ms), actor (BM User ID + display name), action (structured event code), entity, before/after state for edits, IP, notes (e.g., pause/cancellation reason). Non-editable, non-deletable — even by Super Admin. Filterable by date/actor/entity/action. Minimum retention 2 years, configurable.
**Notes:** BRD §16.

### BRD-012: Integrations (ATS, Funnel, Stripe)
**Raised by:** Architecture · **Sponsor:** Tech Lead · **Priority:** High
**Business need:** BM must be the source of truth for commercial state but must propagate that state to ATS and Funnel without duplicating operational data.
**Decided:** REST APIs. BM → ATS and BM → Funnel for customer/tenant records, entitlements, subscription status, and relevant form data. ATS → BM for usage events. Stripe → BM via webhooks for payment lifecycle. Failed API calls retried with exponential backoff and logged.
**Notes:** BRD §15. First Advantage stays ATS-only.

---

## Explicitly out of scope (per BRD §17)

Recorded here so no spec accidentally scopes them in:

- Self-Service AI Recruitment product — future phase; architecture must not preclude
- Full subscription/payment management in Funnel — Funnel gets read-only view in future
- ATS redesign or replacement
- First Advantage replacement or new BM integration
- New recruitment engine
- In-app notifications (Phase 2)
- Funnel Web/Mobile UX redesign (separate workstream)
- JIT SSO user provisioning (Phase 2)
- Multi-currency billing (future)
- Customer self-service subscription management (future)
- Per-Tenant billing (future — Phase 1 is Customer-level only)
