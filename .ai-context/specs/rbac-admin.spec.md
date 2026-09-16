# Spec: Role-Based UI Gating

## Spec ID
rbac-admin

## Status
In QA

## Linked BRD
.ai-context/BRD.md#BRD-004 (extension) · mirrored note: `ancilebackend/.ai-context/BRD.md#BRD-003`

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | User | 2026-09-03 | Approved | "Approved as drafted." |
| Gate 1 (Roles Admin persistence revision — bring forward the roles/api.ts real-HTTP migration + select-all UX, using this Spec's already-approved 13-resource collapse) | User | 2026-09-03 | Approved | Confirmed via live-app "permissions not saved" bug report + follow-up. |
| Gate 2 (Code Review) | _pending_ | — | — | — |

### Revision — Roles Admin real HTTP + select-all (2026-09-03)
Triggered by a live bug report: `roles/api.ts` was still 100% mock-DB, so nothing saved in the Role editor ever persisted past a page refresh. Fix requires the 13-resource collapse (already designed in B2 above) since the backend's real permission catalog only has 12/13 resources, not the frontend's old 15/14-key lists. Brought forward from the general Part B sequencing since it's a prerequisite for this fix to be genuine, not just a smaller patch.

28. **rbac-admin.AC28** — Given the Role editor, when a permission checkbox is toggled and "Save role" is clicked, then the change is persisted via `PUT /api/v1/roles/:id/permissions` (bulk-replace, resolving matrix cells to real permission UUIDs) and survives a page reload.
29. **rbac-admin.AC29** — Given the Roles list/detail, `roleCode/roleName/description` round-trip via `POST/GET/PATCH /api/v1/roles`; `userCount` reflects real active `UserRole` assignments (not a mock field); `type` (`system`/`standard`/`custom`) is derived client-side from `roleCode` (`SUPER_ADMIN` → system; the 5 seeded role codes → standard; anything else → custom) since the backend has no such column; `status` always displays `active` since the backend has no role-deactivation concept yet.
30. **rbac-admin.AC30** — Given the Role editor's permission matrix, a "select all" control lets the user check (and uncheck) every cell in one action, and per-column "select all for this action" controls do the same for a single action across all modules.
31. ~~**rbac-admin.AC31** (explicit non-goal)~~ — **Superseded 2026-09-03, same day:** B1/B3/B4 are now built (see below). A role's saved permissions genuinely govern UI access as of this revision.

### Revision — B1/B3/B4 implemented (2026-09-03, same day as the persistence revision above)
Triggered live: a Sales+Finance user with every module checked in the Role editor still hit "Permission required" on `/products` — because `/auth/me` never returned real permissions and the route guard was still checking the pre-collapse `products_plans:view` string. This is the Spec's original core Intent (B1/B3/B4), built now rather than deferred further.

32. **rbac-admin.AC32** — `GET /api/v1/auth/me` (internal-auth-sso.spec.md API03) returns `permissions: string[]` (the live union across all the user's roles, computed via the same `EffectivePermissionsService` `PermissionsGuard` uses) and `isSuperAdmin: boolean`. Super Admin gets the full 13-resource x 4-action catalog materialized server-side (`ALL_PERMISSION_CODES`), not an empty stored set.
33. **rbac-admin.AC33** — `getSession()` (frontend) passes `raw.permissions` through unchanged — no client-side derivation, no hardcoded role-name check.
34. **rbac-admin.AC34** — Every `RequirePermission` call site in `router.tsx` (16 routes) is repointed at the 13-resource taxonomy, matching exactly what the Role editor's matrix and `/auth/me` now use — `registration_requests`/`onboarding_wizard` collapse onto `customer`, `internal_staff_roles` onto `staff`, etc., per the B2 mapping table.
35. **rbac-admin.AC35** — `Sidebar.tsx` filters `navGroups` by the session's real permission set (`selectPermissionSet`); a `NavGroup` left with zero visible items doesn't render its heading. Each item's `permission` matches its route's `RequirePermission` grant exactly.

### Revision — Form Builder action-level gating (2026-09-03, same day)
Found live: a Finance user with only `forms:view` checked could still see and click "Add Form", "+ Add Field", Publish, Archive, and Edit — page-level `view` gating (AC34) says nothing about the individual action buttons inside a page. The original Spec explicitly scoped this out ("a full audit of every button in the app is not [in scope]"); this revision narrows that to Form Builder only, per user decision — every other page's action buttons remain ungated, unchanged from before.

36. **rbac-admin.AC36** — On Form Builder (`FormBuilderPage.tsx`/`FormEditor.tsx`), every *mutating* action is wrapped in the existing (previously unused) `<Can>` component: "Add Form", the canvas "+" add-field icon, and the empty-state "Add Field" button require `forms:add`; row-level Publish and "Publish new version" require `forms:edit`; Archive and "Delete field" require `forms:delete`. The field panel's Save/Update button does double duty as both create and edit, so it is gated per which action it's currently performing: `forms:add` while adding a new field (`isAddingNew`), `forms:edit` while editing an existing one — not a single fixed permission for both. Opening the editor itself (the row-level Edit icon) is deliberately NOT gated beyond page-level `forms:view` — it's a navigation/view action, not a mutation; a `view`-only user can still open and look at a form's fields, they just see no mutating controls once inside.

### Revision — Super Admin's Role editor matrix displays as fully checked (2026-09-15)
User feedback viewing the Role editor for Super Admin: every checkbox rendered unchecked, which "doesn't look good" and misrepresents the role. Root cause: per `seed-rbac.ts`'s documented design, Super Admin stores **zero** real `RolePermission` rows and instead bypasses RBAC entirely at runtime via the `isSuperAdmin` flag (AC2/AC32) — `toFrontendMatrix` over an empty grant list correctly produces an all-false matrix. That's the right behavior for storage/enforcement but a misleading one for display, since the role does have full access. Fixed display-only, in `getRoleById`'s `transformResponse`: when `roleType(raw.roleCode) === 'system'`, use a synthetic all-true matrix instead of deriving one from `raw.rolePermissions`. No backend/DB change — `RoleEditor` already treats this role as `readOnly` (`role.type === 'system'`, pre-existing), so there is no save path that could ever persist the synthetic matrix as real grants.

37. **rbac-admin.AC37** — Given the Role editor open on the Super Admin role, when its permission matrix renders, then every cell displays checked — a display-only fact (the role has no real stored grants and enforces via the `isSuperAdmin` bypass, unchanged) that does not affect what `PUT .../permissions` would ever write, since the editor is already read-only for this role.

## Intent
Make role-based access control actually control what a staff member sees. Today the sidebar shows every module to every authenticated user regardless of role, and any non-Super-Admin user gets an empty permission set client-side — a hardcoded shortcut in `getSession()`, not a deliberate design (`ancilefrontend/src/features/auth/api.ts`: "Other roles get no client-side permissions until the backend exposes a granular permissions endpoint"). This Spec closes that gap: `GET /auth/me` starts returning real effective permissions (reusing the already-built, already-Approved `EffectivePermissionsService`), and the sidebar filters its nav items by them, so a role's granted modules are the only ones a staff member sees.

## Context
- Builds on: `ancilebackend/.ai-context/specs/rbac-permissions.spec.md` (Approved v1.0) — reuses `EffectivePermissionsService`/`PermissionsGuard` unchanged; this Spec only changes what `/auth/me` exposes and how the frontend consumes it.
- Related: `.ai-context/specs/staff-admin.spec.md` (companion Spec, same change set) — that Spec covers the staff record existing; this one covers permissions actually gating the UI once it does.
- First-ever Spec for this feature — `rbac-admin` (the `/roles` admin page) shipped (per `status.md`, "Released v0.5.1") without ever having one, and the cross-cutting "gate the UI by role" requirement it implies was never specified anywhere either.
- BRD delta record: `.ai-context/brd-change-log.md` (CHG-002)
- **Taxonomy finding (not previously documented anywhere):** three permission-module lists exist today and disagree with each other — the backend's 12-entry `PermissionResource` enum, `authSlice.ts`'s 14-entry `PERMISSION_MODULES`, and `domain.ts`'s 15-entry `PERMISSION_MODULE_KEYS` (the Role editor's matrix columns). E.g. `router.tsx` gates `/staff` on `internal_staff_roles:view`, but the Role editor a Super Admin uses to grant that toggles a matrix key literally named `internal_staff` — neither backend resource nor route ever checks that exact key. This was never exercised because non-Super-Admins got zero permissions regardless (the bug this Spec fixes) — real per-role gating makes the mismatch immediately load-bearing, so it must be resolved as part of this change, not after.

## API Contract

### rbac-admin.API01 — `GET /api/v1/auth/me` (existing endpoint, response extended)
**Success response (200), delta only:**
```json
{
  "id": "...", "email": "...", "displayName": "...", "status": "ACTIVE",
  "roles": [{ "roleCode": "SALES", "roleName": "Sales" }],
  "lastLoginAt": "...",
  "permissions": ["customer:view", "products:view", "..."],
  "isSuperAdmin": false
}
```
`permissions` is the live union across all the user's roles (same computation `PermissionsGuard` already performs server-side for every API request) — for a Super Admin, the full 13-resource × 4-action set is returned rather than a client-side "if super admin, assume everything" special case.

## Acceptance Criteria
1. **rbac-admin.AC1** — Given a non-Super-Admin user whose role(s) grant permission set P, when `GET /auth/me` is called, then `permissions` equals exactly P (union across all their roles) — never an empty array by default.
2. **rbac-admin.AC2** — Given a Super-Admin user, when `GET /auth/me` is called, then `permissions` contains the full known permission set and `isSuperAdmin` is `true`.
3. **rbac-admin.AC3** — Given the session's `permissions`, when the Sidebar renders, then only nav items whose declared `permission` is present in that set are shown; items with no `permission` field (e.g. Dashboard) always render.
4. **rbac-admin.AC4** — Given a `NavGroup` whose every item is filtered out by AC3, when the Sidebar renders, then that group's heading does not render either (no empty section headers).
5. **rbac-admin.AC5** — Given any nav item with a `permission`, when compared against `router.tsx`'s `RequirePermission` guard for the same route, then they reference the identical permission string, sourced from one shared constant — never two independently-typed lists that can drift.
6. **rbac-admin.AC6** — Given the collapsed 13-resource taxonomy (backend's 12 + new `settings`), when a role is granted `settings:view` in the Role editor, then `/settings` becomes reachable for that role (previously ungoverned — Super-Admin-only with no way to grant it).
7. **rbac-admin.AC7** — Given the Role editor (`/roles` `RoleEditor` matrix), when its columns are rendered, then they are the same 13-resource list the sidebar and backend use — not the old independent 15-entry `PERMISSION_MODULE_KEYS`.

## Unit Test Cases (spec-derived)
| Test ID | Maps to AC | Scenario | Expected |
|---|---|---|---|
| rbac-admin.UT01 | AC1 | `AuthController.me()` with a mocked `EffectivePermissionsService` returning a scoped set | Response `permissions` matches exactly, not empty |
| rbac-admin.UT02 | AC2 | Same, for a super-admin user | Full permission set + `isSuperAdmin: true` |
| rbac-admin.UT03 | AC1-AC2 | Full existing RBAC Jest suite (`permissions.guard.spec.ts`, `effective-permissions.*.spec.ts`) after extracting `EffectivePermissionsModule` | All still pass — pure regression check on the module-cycle fix |
| rbac-admin.UT04 | AC3 | `getSession()` (frontend) given a fixture `/auth/me` response | Returns `raw.permissions` directly, no role-based branching |
| rbac-admin.UT05 | AC3, AC4 | `Sidebar` rendered with a mocked Redux store holding only `['customer:view']` | Only Dashboard + Customers nav items render; "Administration" group heading does not render at all |
| rbac-admin.UT06 | AC3 | `Sidebar` rendered with an empty permission set | Only permission-less items (Dashboard) render |

Note: unlike `form-builder`'s properties panel (which needed the full Redux+RTK-Query store), `Sidebar.tsx` only reads plain Redux state (no RTK Query hooks) — so UT05/UT06 are genuine, full RTL render tests with a minimal mock `Provider`, not a disclosed coverage gap.

## Explicitly Out of Scope
- Row-level/data-level authorization (e.g. "can see Customer A but not Customer B") — matches the existing backend Spec's own scoping (`rbac-permissions.spec.md`).
- Any change to `PermissionsGuard`'s server-side enforcement — it already works correctly; this Spec only changes what `/auth/me` exposes and how the frontend reads it.
- Finer-than-13-resource permission granularity — several current frontend "modules" (e.g. `registration_requests`, `onboarding_wizard`) collapse onto one backend resource (`customer`); a role can no longer grant one without the other. Accepted trade-off per this Spec, not a future promise to restore finer granularity.
- Audit logging of role/permission-taxonomy changes — same pre-existing gap already documented in `rbac-permissions.spec.md`.
- Migrating every other one-off UI permission check to `<Can>` — only the Sidebar (data-driven, needs array filtering, not `<Can>`'s JSX-wrapping shape) and one flagged example (`StaffPage`'s "Add Internal Staff" button) are in scope; a full audit of every button in the app is not.

## Non-Functional Constraints (from constitution.md)
- **RBAC checked declaratively, not imperatively** — the constitution's rule is satisfied via a `selectPermissionSet` selector + declared `permission` field per nav item (data, not imperative store-reads scattered through render logic); `<Can>` itself is reserved for wrapping fixed JSX subtrees (e.g. a single button), not for filtering an array — this is a deliberate, documented deviation from "always use `<Can>`," justified because `<Can>`'s shape doesn't fit a data-driven list with group-collapse behavior (AC4).
- **No new module cycle (backend):** `EffectivePermissionsRepository`/`Service` extracted into their own module, imported independently by both `AuthModule` and `RbacModule` — neither imports the other.
- **No stale permissions:** matches the existing guard design — `/auth/me` always live-queries `EffectivePermissionsService`, never embeds permissions in the JWT.
- **Testing discipline:** Vitest/RTL for `Sidebar`/`getSession()`, Jest for the backend `auth.controller` change plus a full regression run of the existing RBAC suite after the module extraction.
