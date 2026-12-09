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

Self-service portal decided as **same repo** — new public route `/register` (`src/features/externalRegistration/`), outside `RequireAuth`/`AppShell` entirely, same tier as `/login`. Reachable from the login page's "Register your company" link (previously a dead placeholder URL). Seven steps (company details, product selection, package selection, billing, Stripe card payment, product-specific onboarding form, add primary user) against the backend's new unauthenticated `/api/v1/external/*` API — see `ancilebackend` BRD-006 for what that flow does and does not cover yet (no email verification, not resumable, no BM Admin visibility into abandoned attempts). Activation stays a BM-staff-only action on the internal side; self-registration ends at "Registration Submitted — under review," `PENDING_ACTIVATION`.

Backend added a `registrationSource` (`INTERNAL` / `EXTERNAL`) field on the customer record; surfaced as a "Registration Source" column (badges: "Internal" / "Self-Registered") on the Customers list (`ClientsListPage.tsx`) so BM staff can tell which path a given customer came through.

**Addendum (2026-09-03):** Product selection and package/pricing selection split into two separate steps, mirroring the internal wizard's `ProductsStep` → `PlanStep`. The original single-step design (a product card grid showing each product's own resolved price inline) made any product with no directly-resolvable `INDIVIDUAL` package permanently unselectable — confirmed live for Manual Recruitment and Video Interview, which have zero individual packages configured today (`AI-Based Recruitment` has one: "AI starter Package", weekly/monthly priced). The new `SelectProductStep` no longer fetches or gates on pricing; the new `SelectPackageStep` fetches packages for the chosen product and shows an explicit "no packages available for this product yet" message with a way back when none exist, rather than a silently-disabled card. **This is a data gap, not just a code fix** — Manual Recruitment and Video Interview remain unpurchasable through self-registration until a BM Admin creates an `INDIVIDUAL`-type package with real pricing for each, via the existing Packages admin UI.

**Addendum (2026-09-08):** The Clients directory (`/client-contacts`, `ClientsPage.tsx` — a lightweight `GET /clients` listing, distinct from the onboarding-request-backed Customer detail page at `/clients/:onboardingRequestId`) now links each row's client name to that same Customer detail page, resolved via a new `onboardingRequestId` field the backend attaches to each `GET /clients` row (the most recent non-deleted `OnboardingRequest` for that `Client`, since the two are keyed by different ids and weren't previously joined anywhere). A client with no onboarding request on file (not reachable via any current create flow) renders as plain, non-clickable text instead.

**Addendum (2026-09-07):** For the **internal path**, "resumable via email link" now works differently depending on payment method. Card and ACH (the default, in-wizard-completed methods) no longer create any backend record until the Forms step is submitted — the whole request is created and activated in one atomic commit at that point. Nothing is written to `ancile_client`/`ancile_onboarding_request` for these two methods before then, so there's no in-progress record to resume via email until the wizard is already finished. Resumability for an abandoned Card/ACH attempt is now via an explicit "Save Draft" button (any step), which persists to a new lightweight draft table and emails a staff-only resume link — not automatic. Payment Link and Manual Invoice (the two methods where a client or staff member needs to act independently, later) still create the real record immediately and remain resumable via the original automatic email-link mechanism, unchanged. See `.ai-context/specs/onboarding-internal.spec.md`'s 2026-09-07 addendum for the full design.

**Addendum (2026-09-03, same day):** External registration now supports selecting more than one product (previously artificially capped at one), with package resolution following the internal wizard's INDIVIDUAL-vs-BUNDLED logic exactly, and multi-product form templates deduplicated via the same field-merge fix as the internal wizard's Forms step (see BRD-008 addendum). Also added the missing primary-user step (`POST external/:customerId/users`, new — delegates to the same `OnboardingService.addSingleUser` the internal wizard uses): the flow previously never created any `ClientUser` record for a self-registered customer, which meant BM staff could never actually activate one (`OnboardingService.activate()` requires at least one client user) despite the success screen promising a Funnel invitation email. This was a functional gap, not an enhancement — self-registration was silently unable to reach an activatable state before this fix.

**Addendum (2026-10-11):** External-admin onboarding (`POST /external-admin/onboarding`) can hit a genuine entity-mapping ambiguity today — the submitted primary-contact email already belongs to a Client under a DIFFERENT Company than the one targeted — which used to hard-reject the call (409) even though the client had typically already completed Stripe checkout. This is now staged instead: the Onboarding Requests list (`OnboardingRequestsListPage.tsx`) shows a new row type (badge: "Needs Mapping" / "Retry Failed") alongside the existing Main-package-conflict rows, with its own "Retry Onboarding" button opening a NEW, separate dialog (`ResolveStagingRequestDialog.tsx` — deliberately not the existing `ResolveSubscriptionConflictDialog`) that lets staff map the request onto the real Company (existing companies only — no "New Company" option, since the whole scenario is "the client belongs elsewhere") and optionally an existing Client under it, then confirm/adjust the package. No payment step — the client already paid. See `ancilebackend`'s own BRD/spec for the backend half (`onboarding-staging-review.spec.md`, both repos) — this supersedes a prior unbuilt draft of the same name that was never implemented. `npm run type-check`/`npm run lint` both clean; full browser click-through of the new dialog was NOT performed this round (no browser-automation tool was available in-session) — verified instead via direct API calls confirming the new routes are live and auth-guarded correctly. Manual UI verification is still recommended before this is considered fully done.

**Addendum (2026-10-09):** "Activation stays a BM-staff-only action," above, is now out of date for the resume-via-email-link path specifically. The backend (`ancilebackend`'s `OnboardingService.submitForms()`) now auto-activates a self-registered or external-admin-adopted request the moment its Forms step is submitted — there is no staff "Activate" button these flows ever reach, so this was always the intended end state; what changed this round is that `submitForms()`'s own response now correctly reports `ACTIVE` when that auto-activation succeeds, instead of a stale `PENDING_ACTIVATION` snapshot taken before it ran. `ClientResumePage.tsx` (the public, unauthenticated "continue your onboarding" email-link landing page) now renders off that real returned status — a client who submits the Forms step sees "Your account is active" immediately when activation succeeds, rather than always being told "An Ancile team member will activate your account shortly" even when nothing further was actually pending. This is a bug fix (the UI was telling clients to wait on a step that had already completed), not a new capability — see `ancilebackend`'s own prompt history (2026-10-09) for the backend half of this fix.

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

**Requested extension — pending Gate 1 (2026-09-03):**
Two gaps found while implementing this decision: (1) there is no way to actually create/manage the individual staff user accounts a role gets assigned to — the `/staff` page exists but is mock-data-only, no backend module backs it; (2) "different teams need different views" (this entry's own business need) has never been enforced — the sidebar shows every module to every authenticated user regardless of role, and non-Super-Admin users get zero permissions client-side today (a hardcoded gap in `getSession()`, not a deliberate design). This extension: (a) real backend CRUD for internal staff (create/edit/suspend/reactivate, role assignment via the existing `PUT /users/:id/roles`); (b) `GET /auth/me` starts returning the user's real effective permissions (reusing the already-built `EffectivePermissionsService`); (c) the frontend sidebar filters its nav items by those permissions, so a role's grants determine which modules actually show. Also collapses three currently-disagreeing frontend permission-module lists (14 in `authSlice.ts`, 15 in the Role editor) down to the backend's 12-resource taxonomy plus one addition (`settings`, previously ungoverned). Tracked in `.ai-context/specs/staff-admin.spec.md` and `.ai-context/specs/rbac-admin.spec.md` (both new — neither `staff-admin` nor `rbac-admin` ever had a Spec despite being marked "Released" in `status.md`, the same pre-existing traceability gap pattern already flagged and fixed once for `form-builder`). See `.ai-context/brd-change-log.md` CHG-002.

**Implementation update (2026-09-10):** Staff creation now enforces an `@ancile.services` work-email domain (backend `CreateStaffDto` + frontend `StaffFormDialog` zod schema). This reverses an earlier, since-superseded decision (`staff-admin.spec.md` AC3_REV1, 2026-09-03) that removed a domain check entirely — that removal was of an *unconfirmed* `@ancile.com` guess specifically, not a rejection of domain restriction as a concept. See `staff-admin.spec.md` AC3_REV2.

**Implementation update (2026-09-10, later same day):** The strict domain-only rule above immediately blocked a real, legitimate case (`ancile.one@outlook.com`, an approved external/personal account) — the exact email AC3_REV1's original story was about. Rather than reopening the domain entirely, added an operator-controlled allowlist (`STAFF_EMAIL_ALLOWLIST` env var, `ancilebackend/.env.example`) of specific approved exceptions on top of the `@ancile.services` default. The check moved from a DTO decorator to `BmUserService.createStaff()`, since the allowlist is runtime config. See `staff-admin.spec.md` AC3_REV3.

**Implementation update (2026-11-26):** The `STAFF_EMAIL_ALLOWLIST` exception list was removed at the client's request — new staff must use an `@ancile.services` work email, no exceptions (checked in the backend and, on create, in the staff form). The work email can also be changed when editing, with the same @ancile.services rule. Existing accounts are unaffected. See `staff-admin.spec.md` AC3_REV4.

**Requested extension — Gate 1 approved (2026-09-11): per-client staff access scoping.** This entry's RBAC (role → permission → *what* a staff member can do) is a different axis from *which clients* they can see — nothing in BM scoped a staff member's visible client data until now; any staff with `customer:view` saw every client. The "Add/Edit Internal Staff" dialog (`StaffFormDialog.tsx`) gains an "Assigned Clients" checkbox list (cloned from the existing "Assigned roles" pattern, sourced from `useGetDirectoryClientsQuery`) — leaving it empty (the default, and every pre-existing staff account's current state) means unscoped, unchanged behavior. Once a staff member has at least one assigned client, the Clients, Companies, Client Users, Subscriptions, and Billing/Invoices pages all narrow to their assigned client(s) automatically — pure backend filtering, no changes needed on those pages themselves. Super Admin is always unaffected. Stripe webhook-events, the audit log, and the dashboard are explicitly not scoped by this change (each needs separate foundational backend work first — no DB path from those tables to a client id today). Backend contract: `ancilebackend/.ai-context/specs/staff-client-scope.spec.md`.

### BRD-005: Microsoft SSO for internal auth
**Raised by:** Security · **Sponsor:** CISO · **Priority:** High
**Business need:** Ancile staff already live in Microsoft Entra ID. Local passwords would create a second identity surface and duplicate MFA policy.
**Decided:** OIDC over OAuth 2.0 against Azure AD / Entra ID. Multiple Azure AD tenants supported. Users must be pre-provisioned in BM before first login. MFA enforced at Microsoft, not in BM.
**Open at BRD stage:** JIT provisioning — **deferred to phase 2** (BRD §17). Phase 1 requires pre-provisioning.
**Notes:** BRD §6.1.

**Cross-reference (2026-09-03):** "Pre-provisioned" has had no concrete mechanism until now — see the BRD-004 extension above (Internal Staff CRUD) for how a staff record actually gets created ahead of a person's first SSO login.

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

**Correction (2026-09-08):** the line above ("Plans are real HTTP today... Packages are still mocked") was stale and backwards by this date. `POST/PATCH /products/{id}/plans` was **never built** on the backend — those frontend calls 404'd in practice. The `/packages` endpoints are the real, fully-implemented, Stripe-synced catalogue (see `ancilebackend/.ai-context/specs/packages-api.spec.md`'s 2026-09-07 addendum) — the `Plan` Prisma model *is* the Package (mapped to `ancile_package`), not a separate per-product entity. The dead `getPlans`/`createPlan`/`updatePlan` frontend calls (and the unused `Plan` domain type) were removed; the one real consumer, `AddSubscriptionDialog.tsx`'s Plan picker, was rewired onto `useGetPackagesQuery` — a "plan" there is now a Package that bundles the selected product, priced for the selected billing cycle.

**Addendum (2026-10-09):** The Packages page's existing "Cannot edit — has active subscriptions" guard now extends to Products too: a Product bundled into any Package (INDIVIDUAL or BUNDLED) that currently has an active Subscription locks the Product's own Edit action the same way, since its name/status/category are part of what an active subscriber is billed against. `ProductsPage.tsx`'s row menu now disables Edit with the same label Packages uses, driven by `activeSubscriberCount` on the `Product` domain type — a field that already existed but had silently been hardcoded to `0` everywhere (never actually wired to the backend) before this fix; `GET /products`'s list response now carries the real count. Enforced server-side in `ancilebackend`'s `ProductService.update()` too (same 409 `ConflictException` shape `PackageService.update()` already throws), not just a client-side disable. Scoped to Edit only — Products have no Delete action in the UI today, and none was added as part of this change (not requested).

**Addendum (2026-10-09, same day):** "Status values — edit: `ACTIVE | INACTIVE | ARCHIVED`," above, is now out of date — per user request, `CreateEditPlanDialog.tsx`'s Status dropdown no longer offers "Archived" as a selectable option in Edit mode (staff can no longer manually archive a package from this form). `ARCHIVED` itself is unchanged as a real backend status (still set by the package Delete flow's soft-delete, still explicitly excluded from "still blocks Product deletion" counts via `ancilebackend`'s `status: { not: 'ARCHIVED' }`, still shown as a badge/"Already archived" on the Packages list) — only the ability to pick it manually via Edit was removed. Because `PlansPage.tsx`'s own `canEdit` gate was never actually tied to archived status (only to zero active subscriptions), reopening Edit on an already-archived package would otherwise show a blank/unselected Status field with no valid option to save back to — `canEdit` now also excludes `pkg.status === 'archived'` (Edit disabled, "Already archived" label), matching the Delete button's own long-standing guard exactly. Frontend-only change; `PackageService.update()` has no matching server-side check for this, same as before.

**Backend cross-references:** Full API spec → `ancilebackend/.ai-context/specs/packages-api.spec.md`. Backend implementation notes → `ancilebackend/.ai-context/BRD.md` (BRD-008). Frontend-derived OpenAPI contract → `.ai-context/specs/packages-api.swagger.yaml` (this repo).

**Implementation update (2026-09-10):** the Create/Edit Package dialog gained an optional "Setup Fee (USD)" field — a one-time fee charged alongside the recurring price on a client's first billing cycle only, applied automatically by the onboarding wizard's Card tab whenever that package is selected. Never repeated on renewal. See `ancilebackend/.ai-context/specs/recurring-subscription-billing.spec.md`'s "one-time setup fee" revision for the billing-side design.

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
**Addendum (2026-09-03):** When a Sales user selects 2+ products during onboarding, each selected product's published form is combined into one Forms step. Fields asking the same real-world question across independently-authored templates (e.g. one product's "Name" and another's "full name") are deduplicated to a single input rather than shown twice — matched via the field's `dataRequirementId`/`requirementCode` when an admin has explicitly linked one, else via a fixed synonym table for the small set of near-universal contact/identity concepts (name, email, phone, company, address). See `.ai-context/specs/onboarding-multi-product-form-merge.spec.md`. Known limitation: the synonym table is fixed and label-exact (no fuzzy matching) — a product needing two genuinely distinct "name"-shaped fields on the same combined form should differentiate them via an explicit shared `dataRequirementId` rather than relying on label text, since two same-labeled fields across products always merge.

**Requested extension — pending Gate 1 (2026-09-03):**
Client feedback (screenshot of the Form Builder FIELD TYPES palette, Products → Form Builder editor) requests three new layout/display field types: **Heading**, **Sub heading**, **Paragraph**. Unlike the field types decided above, these are presentational rows only — no value captured, no validation, no "Required" toggle, no Data Requirement mapping. Not yet approved — routed through Gate 1 spec review before implementation. Tracked in `.ai-context/specs/form-builder.spec.md` (new — no prior Spec existed for this feature; `status.md` marks form-builder "Released (v0.5.1)" with no backing Spec, a pre-existing traceability gap noted here for visibility, not addressed by this change). See `.ai-context/brd-change-log.md` for the delta record.

**Implementation addendum (2026-12-09 — form-builder-field-enhancements.spec.md):** Preview is now a real, fillable form with the client form's validation — Next stays disabled until the page's visible required fields are valid, and the last page has a "Submit (preview)" check (nothing saved). The palette shows a tick on the selected field's type. Long text gained Min characters. Phone fields gained a Country code (saved in front of the number) and Min/Max digits (7–15 when unset; existing phone fields migrated to +1, exactly 10). New **Image upload** field: named documents, each with an optional example image respondents open with an "i" button, JPG/JPEG/PNG only, per-image size cap 1–25 MB (default 5). Respondent images are stored privately on the API server; staff view them from Client detail.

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

**Implementation addendum (2026-09-15) — Phase 2 delivered:** The in-app notification centre described above as Phase 2 is now built: a real-time notification log + WebSocket push (built same-day, prior session pass) plus, this pass, per-trigger `channel` selection (Email / Internal / Both, editable from the Notification Triggers table — previously seed-only data) and a notification-bell dropdown (unread badge, 5 latest unread, per-item mark-read, mark-all-read, "view all" → this page), backed by a new per-user read-receipt table. Whether an event reaches the in-app centre at all is now governed by its trigger's `channel`/`enabled` state server-side. Real email dispatch for `Email`/`Both`-channel triggers remains unbuilt (no SMTP-trigger wiring exists anywhere in this codebase) — an existing, unchanged gap, not part of this delivery. See `.ai-context/specs/notification-center.spec.md` and `ancilebackend/.ai-context/specs/realtime-notifications.spec.md`.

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
