# BRD Change Log — Ancile BM Frontend

Captures change history and impact traceability for revisions to `.ai-context/BRD.md`. This file is a log, not a baseline — `.ai-context/BRD.md` remains the sole authoritative requirement source. Existing BRD IDs are never renumbered; changes are appended to the affected entry and logged here.

---

## CHG-002 — 2026-09-03 — Internal Staff CRUD + role-based UI gating

**Trigger:** Direct feature request — "create internal staff, role-based access, so a role's granted modules are the only ones shown to that staff member."

**Affected BRD entries:** BRD-004 (frontend, Dynamic RBAC) + cross-reference on BRD-005 (frontend, SSO pre-provisioning) · BRD-003 (backend, RBAC) mirrored note.

### Delta analysis

| | Before | After |
|---|---|---|
| Added | — | Backend CRUD for `User`/staff records (`POST/GET/PATCH /users`, `PATCH /users/:id/status`); `GET /auth/me` returns real effective permissions; frontend sidebar filters nav items by permission; permission taxonomy collapsed to 13 resources (backend's 12 + new `settings`) |
| Modified | BRD-004/BRD-003 "Decided" lines scoped to role/permission CRUD only | Unchanged in place (appended dated sub-section instead, per no-silent-edit discipline) |
| Removed | Frontend's two independent 14/15-entry permission-module lists (`authSlice.PERMISSION_MODULES`, `domain.ts` `PERMISSION_MODULE_KEYS`) | Replaced by one shared 13-entry constant matching the backend |
| Unchanged | RBAC guard/effective-permissions computation logic (`rbac-permissions.spec.md`, Approved v1.0) | Reused as-is, only its consumption surface (`/auth/me`) changes |

### Impact analysis

- **No existing Spec for either affected feature** — `staff-admin` and `rbac-admin` (the `/roles` UI) are both marked "Released (v0.5.1)" in `status.md` with zero Spec/Plan/Tasks artifact in either repo, same gap pattern as `form-builder` before this session fixed it.
- **Frontend:** `src/features/staff/api.ts` migrates from mock-DB `queryFn` to real HTTP (pattern already established in `products/api.ts`). `Sidebar.tsx` gains per-item permission gating. `authSlice`/`auth/api.ts` stop hardcoding "Super Admin = everything, everyone else = nothing."
- **Backend:** `bm-users` module gains its first controller (additive — the module's own doc comment already anticipated this). `EffectivePermissionsService` is reused, not reimplemented, extracted into its own module to avoid a `RbacModule`↔`AuthModule` cycle. One Prisma migration (`department` column on `User`).
- **Out of scope for this change:** hard-delete of staff (only suspend/reactivate exists today, not extended); server-side audit logging of staff actions (explicit, matches the pre-existing `rbac-permissions.spec.md` audit-log gap); finer-than-12/13-resource permission granularity (explicitly traded for simplicity — see Spec).
- **Pre-existing gaps surfaced, not fixed here:** neither `staff-admin` nor `rbac-admin` ever had a Spec; the two frontend permission-taxonomy lists never agreed with each other or with the backend even before this change (silently masked because non-Super-Admins got zero permissions regardless).

### Status

BRD.md updated (BRD-004/BRD-005 frontend, BRD-003 backend) — **pending Gate 1 change approval**. New Spec drafts (`staff-admin.spec.md`, `rbac-admin.spec.md`) to follow. No implementation may begin until Gate 1 approves both.

---

## CHG-001 — 2026-09-03 — Layout/display field types for Form Builder

**Trigger:** Client feedback via screenshot (Products → Form Builder editor), circling the FIELD TYPES palette and requesting three new entries: Heading, Sub heading, Paragraph.

**Affected BRD entry:** BRD-008 (Dynamic form builder for onboarding) — mirrored note added to `ancilebackend/.ai-context/BRD.md` BRD-007, since the field-type enum is a Postgres native enum owned by that repo's Prisma schema.

### Delta analysis

| | Before | After |
|---|---|---|
| Added | — | 3 new field types: `heading`, `subheading`, `paragraph` — presentational rows only (no captured value, no validation, no `required`, no Data Requirement mapping) |
| Modified | BRD-008 "Decided" line scoped to 10 data-capture field types | Unchanged (not edited in place, per no-silent-renumber/no-silent-edit discipline) — new scope appended as a dated sub-section instead |
| Removed | — | none |
| Unchanged | Versioning, Draft/Published/Archived states, conditional logic, drag-and-drop reorder | still apply as-is; new types plug into the same field-list model |

### Impact analysis

- **No existing Spec to re-review** — Form Builder has never had a `form-builder.spec.md` in either repo (confirmed via repo-wide search). This is the first Spec being authored for the feature; it is scoped to this change, not a retroactive write-up of the whole feature.
- **Frontend:** `FormField` (`src/types/domain.ts:564-588`) needs a `kind: 'input' | 'display'` discriminator (new types default to `'display'`; all 10 existing types default to `'input'`, preserving current behavior). Palette (`FormEditor.tsx:85-96`), field-properties panel (hide Required/Data-Requirement controls for `kind: 'display'`), and preview renderer (`FormEditor.tsx:859-924`) all need new-type handling.
- **Backend:** `form_field_type` is a genuine Postgres native enum (`prisma/schema.prisma:397-410`) validated via `@IsEnum` in `add-field.dto.ts` — adding these types requires a Prisma migration, not just a frontend-side change. `DEFAULT_LABEL` map (`form-template.service.ts:10-20`) needs the three new entries.
- **Out of scope for this change:** rich-text formatting (plain text only, v1); candidate-facing rendering (no public form-fill renderer exists yet in either repo — `ProductFormStep.tsx` is still hardcoded per its own TODO).
- **Pre-existing gap surfaced, not fixed here:** `status.md` marks `form-builder` as "Released (v0.5.1)" with no Spec ever having backed that release. Flagged for visibility; a full retroactive Spec for the already-shipped 10 field types is a separate, later effort if the team chooses to close it.

### Status

BRD.md updated (BRD-008 frontend, BRD-007 backend) — **pending Gate 1 change approval**. New Spec draft (`.ai-context/specs/form-builder.spec.md`) to follow, covering only this change. No implementation may begin until Gate 1 approves both.
