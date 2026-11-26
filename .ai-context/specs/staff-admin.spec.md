# Spec: Internal Staff — Backend CRUD

## Spec ID
staff-admin

## Status
In QA

## Linked BRD
.ai-context/BRD.md#BRD-004 (extension) · cross-ref BRD-005 (SSO pre-provisioning) · mirrored note: `ancilebackend/.ai-context/BRD.md#BRD-003`

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | User | 2026-09-03 | Approved | "Approved as drafted." |
| Gate 1 (AC3_REV1 — remove hardcoded email-domain restriction) | User | 2026-09-03 | Approved | "Remove the domain restriction entirely." |
| Gate 1 (AC3_REV2 — restrict to @ancile.services) | User | 2026-09-10 | Approved | Confirmed the real staff domain is `ancile.services`; restriction reinstated against that confirmed value (AC3_REV1's rejection was of the unconfirmed `ancile.com` guess, not of domain restriction in principle). |
| Gate 1 (AC3_REV3 — configurable allowlist alongside the domain) | User | 2026-09-10 | Approved | Real case surfaced: `ancile.one@outlook.com` (an approved external/personal account, also cited in AC3_REV1's original history) needs to sign in but can't be pre-provisioned under the strict `@ancile.services`-only rule. Chose "allow a specific allowlist of extra emails/domains" over reverting AC3_REV2 outright or a one-off code exception. |
| Gate 2 (Code Review) | _pending_ | — | — | — |

## Intent
Give the `/staff` admin page a real backend behind it. Today `ancilefrontend/src/features/staff/` is fully mock-DB-backed — there is no way to actually create or persist an internal staff member. This Spec adds CRUD (create, edit, suspend/reactivate — no hard delete) to the existing `bm-users` backend module, which already anticipated this exact deliverable, and migrates the frontend off the mock DB onto real HTTP without changing the existing UI's shape.

## Context
- Builds on: the already-Approved `ancilebackend/.ai-context/specs/rbac-permissions.spec.md` (v1.0) — role assignment reuses its `PUT /api/v1/users/:id/roles` endpoint unchanged, rather than reimplementing it here.
- Related: `.ai-context/specs/rbac-admin.spec.md` (companion Spec, same change set) — that Spec covers making role-based *UI visibility* actually work; this one only covers the staff record itself existing.
- First-ever Spec for this feature — `staff-admin` shipped (per `status.md`, "Released v0.5.1") without ever having one.
- BRD delta record: `.ai-context/brd-change-log.md` (CHG-002)

## API Contract

### staff-admin.API01 — `POST /api/v1/users`
**Request payload:**
```json
{ "email": "jane@ancile.com", "displayName": "Jane Doe", "department": "SALES" }
```
**Success response (201):** the created staff record — `{ id, email, displayName, department, status: "ACTIVE", azureAdStatus: "pending", lastLoginAt: null }`.
**Exceptions:**
| Code | Condition | Response body |
|---|---|---|
| 409 | `email` already exists | `{ code: 'CONFLICT', message: 'A user with this email already exists.' }` |
| 400 | `email` is not a structurally valid email address | standard validation error shape |
| 400 | `email` is not `@ancile.services` | standard validation error shape (see AC3_REV4) |

**AC3_REV2 note:** the domain-suffix check is back, scoped to the confirmed real domain `ancile.services`. **AC3_REV3 note:** the check moved from `CreateStaffDto`'s `@Matches` decorator into `BmUserService.createStaff()` (`@shared/staff-email`'s `isAllowedStaffEmail`), since it now also consults a runtime-configured allowlist (`STAFF_EMAIL_ALLOWLIST` env var) — something a static decorator can't see. `StaffFormDialog`'s matching client-side `.refine()` was removed for the same reason (the frontend has no way to know the allowlist); the domain/allowlist rule is now enforced server-side only, surfaced to the form via the existing `isFieldValidationError`/`setError('email', …)` 400-handling path. `email` is still validated for shape (`@IsEmail()`) at the DTO layer.

### staff-admin.API02 — `GET /api/v1/users`
Query params: `status?`, `department?`, `search?`, plus existing `PaginationQueryDto` fields. Response: paginated list, same shape as API01's success object.

### staff-admin.API03 — `GET /api/v1/users/:id`
Single record, same shape. 404 if not found.

### staff-admin.API04 — `PATCH /api/v1/users/:id`
Body: any of `displayName`, `department` (email is immutable after create). Same response shape.

### staff-admin.API05 — `PATCH /api/v1/users/:id/status`
Body: `{ "status": "ACTIVE" | "INACTIVE" }`. Same response shape, `status`/`azureAdStatus` reflect the change.

## Acceptance Criteria
1. **staff-admin.AC1** — Given valid `email`/`displayName`/`department`, when `POST /users` is called, then a new staff record is created (201) and appears in `GET /users`.
2. **staff-admin.AC2** — Given an email already in use, when `POST /users` is called, then it returns 409, no duplicate row is created.
3. ~~**staff-admin.AC3** — Given an email outside the configured staff domain, when `POST /users` is called, then it returns 400.~~ **Superseded by AC3_REV1, then restored by AC3_REV2, then extended by AC3_REV3.**
4. **staff-admin.AC4** — Given an existing staff record, when `PATCH /users/:id` changes `displayName`/`department`, then the change persists and is reflected on the next `GET`.
5. **staff-admin.AC5** — Given an active staff record, when `PATCH /users/:id/status` sets `INACTIVE` then `ACTIVE` again, then `status` toggles accordingly on each read (suspend/reactivate).
6. **staff-admin.AC6** — Given a staff record, when its `azureAdStatus` is read, then it is *derived*, never accepted as request input: `oidcUserId != null` → `verified`; `oidcUserId == null && status == ACTIVE` → `pending`; `oidcUserId == null && status == INACTIVE` → `not_linked`.
7. **staff-admin.AC7** — Given the existing `StaffFormDialog`/`StaffPage` components, when they submit a create/edit with roles selected, then no component-shape change is required — `staff/api.ts` resolves role names to ids (via the already-fetched `useGetRolesQuery()` data) and issues `PUT /users/:id/roles` as a second call after the base record is created/updated.
8. **staff-admin.AC8** — Given a newly created staff record with `status: ACTIVE`, when that person completes Microsoft SSO for the first time, then login succeeds immediately (pre-provisioned, no separate activation step) — matching BRD-005's existing model.

### Revision — remove hardcoded email-domain restriction (2026-09-03)
Client feedback (screenshot: `ancile.one@outlook.com` rejected with "Must be an @ancile.com address"): `ancile.com` was an assumption made while drafting this Spec, not a confirmed real domain, and it wrongly hard-blocks legitimate staff whose email lives on a different domain. What actually gates access is Azure AD pre-provisioning + first SSO login (BRD-005) — a domain-suffix string check adds nothing beyond that and actively rejects valid staff.

9. ~~**staff-admin.AC3_REV1** — Given any structurally valid email address (any domain), when `POST /users` is called, then it is accepted — no domain-suffix check, backend or frontend. Uniqueness (AC2) and structural email validity (`@IsEmail()`) still apply.~~ **Superseded by AC3_REV2.**

### Revision — restrict to @ancile.services (2026-09-10)
The real staff email domain has now been confirmed as `ancile.services`. AC3_REV1's removal was of the *unconfirmed* `ancile.com` guess specifically, not a rejection of domain restriction as a concept — with the real domain now known, the check is reinstated against it.

10. ~~**staff-admin.AC3_REV2** — Given an email that is not a structurally valid address, when `POST /users` is called, then it returns 400 (unchanged from AC1). Given a structurally valid email whose domain is not `ancile.services`, when `POST /users` is called, then it returns 400. Given a structurally valid `@ancile.services` email, when `POST /users` is called, then it is accepted (subject to AC2's uniqueness check). Enforced at both the backend DTO (`CreateStaffDto`) and the frontend form (`StaffFormDialog`'s zod schema), case-insensitively.~~ **Extended by AC3_REV3.**

### Revision — configurable allowlist alongside the domain (2026-09-10)
A real, legitimate case hit the AC3_REV2 wall: `ancile.one@outlook.com` — the exact same account AC3_REV1's original revision (above) already once had to unblock — needed to be added as staff (to sign in via the local dev-SSO bypass, matching how other personal-account staff already do) but couldn't be, since `outlook.com` isn't `ancile.services`. Reverting AC3_REV2 outright would reopen it to *any* domain again, which the user didn't want; the chosen fix keeps `@ancile.services` as the default and adds an operator-controlled allowlist of specific approved exceptions on top, rather than either extreme.

11. ~~ **staff-admin.AC3_REV3** — Given a structurally valid email whose domain is `ancile.services`, when `POST /users` is called, then it is accepted (unchanged from AC3_REV2). Given a structurally valid email that instead exactly matches an entry in the `STAFF_EMAIL_ALLOWLIST` env var, or whose domain matches a `@`-prefixed entry in that list, when `POST /users` is called, then it is also accepted. Given a structurally valid email matching neither, when `POST /users` is called, then it returns 400 with the same `{ message, fields: [{ field: 'email', message }] }` shape AC3_REV2 used. `STAFF_EMAIL_ALLOWLIST` is comma-separated, case-insensitive, optional (empty = no exceptions) — see `ancilebackend/.env.example`. Enforced only in `BmUserService.createStaff()` now, not `CreateStaffDto` — see the AC3_REV3 note under API01's Exceptions table for why the check moved off the DTO.~~ **Superseded by AC3_REV4.**
12. **staff-admin.AC3_REV4** (2026-11-26) — The `STAFF_EMAIL_ALLOWLIST` exception list is removed: a new staff member's email must be `@ancile.services` (case-insensitive), with no exceptions; anything else returns 400 in the same `{ message, fields: [{ field: 'email', message }] }` shape. Checked in `BmUserService.createStaff()` (`isAllowedStaffEmail`) and, on create only, in `StaffFormDialog` before the request. The email can be changed on edit; a changed email follows the same rule (checked in `BmUserService.updateStaff()` and the form), 409 on a duplicate, and is audited. Staff sign in by email, so they use the new address afterwards. Existing accounts created under an earlier exception are untouched — the rule applies at creation only.

## Unit Test Cases (spec-derived)
| Test ID | Maps to AC | Scenario | Expected |
|---|---|---|---|
| staff-admin.UT01 | AC1 | `BmUserRepository.create` with valid input | Builds correct Prisma `create` payload, returns the row |
| staff-admin.UT02 | AC2 | `BmUserService.createStaff` when repo throws Prisma `P2002` on email | Maps to `ConflictException` |
| staff-admin.UT03 | AC1 | `CreateStaffDto` shape validation with a structurally invalid string vs. any structurally valid email | Invalid string fails `@IsEmail()`; any structurally valid email passes at the DTO layer (domain/allowlist enforcement moved to the service — see UT03b/c) |
| staff-admin.UT03b | AC3_REV2/REV3 | `shared/staff-email.isAllowedStaffEmail` with an `@ancile.services` address, an allowlisted exact address, an allowlisted whole-domain address, and an address matching neither | First three return `true`; the last returns `false` |
| staff-admin.UT03c | AC3_REV3 | `BmUserService.createStaff` with an email matching neither the domain nor `STAFF_EMAIL_ALLOWLIST` | Throws `BadRequestException` with `fields: [{ field: 'email', ... }]`, before `repo.create` is ever called |
| staff-admin.UT04 | AC4 | `BmUserService.updateStaff` on unknown id | Throws `NotFoundException` |
| staff-admin.UT05 | AC5 | `BmUserRepository.setStatus` | Sets/clears `deactivatedAt` alongside `status` |
| staff-admin.UT06 | AC6 | `toAzureAdStatus()` helper, all 3 `oidcUserId`×`status` combinations | Returns `verified`/`pending`/`not_linked` correctly |
| staff-admin.UT07 | AC7 | Frontend `staff/api.ts` `upsertStaff` queryFn | Issues base-record call, then `PUT users/:id/roles`, in that order; role names resolved to ids from `useGetRolesQuery` cache |
| staff-admin.UT08 | AC1-AC5 | `bm-user.controller` guard wiring | Each endpoint requires the correct `SystemPermissions.STAFF_*` value |

## Explicitly Out of Scope
- Hard delete of a staff record — only suspend/reactivate exists today (matches the current frontend UI, which has no delete action); not extended by this Spec.
- Server-side audit logging of staff create/status-change actions — no `audit_log` table exists yet; same documented gap as `rbac-permissions.spec.md`. Deferred, not silently dropped.
- `department` as free text — stays a fixed 6-value enum (Sales/Finance/Operations/Product/IT/HR), matching the existing frontend dropdown; adding new departments requires a future migration, not a runtime-configurable list.
- A third, persisted `pending` status value on the backend — `UserStatus` stays binary (`ACTIVE`/`INACTIVE`); the frontend's "pending" display state is derived from `status` + `azureAdStatus`, not stored.
- Anything covered by `rbac-admin.spec.md` (permissions taxonomy, `/auth/me` changes, sidebar gating) — this Spec is the staff *record* only.

## Non-Functional Constraints (from constitution.md)
- **Backend module boundary:** extends `ancilebackend/src/modules/bm-users/` in place (its own doc comment already earmarks this) — does not create a new `staff` module, avoiding a duplicate repository over the same `User` table.
- **No new module cycle:** role assignment stays in `rbac/user-role/`, called by the frontend as a second request, not imported into `bm-users` — `RbacModule` already imports `BmUserModule`, so the reverse import would cycle.
- **Migration convention:** hand-written `migration.sql`, applied via `prisma migrate deploy` (this repo's established convention per prior migrations' own notes on migration-history drift), additive-only (new `department` column, `DEFAULT 'sales'`).
- **Frontend:** RTK Query only, real HTTP (`query:`/`transformResponse:`) following the `products/api.ts` `BackendXxx`/`toFrontendXxx` mapper pattern already established in this codebase; feature-folder layout preserved (`src/features/staff/`).
- **Testing discipline:** Jest test-first on the backend (repository/service/controller, mocked per the `form-template.service.spec.ts` precedent), Vitest/RTL test-first on the frontend (per the harness wired earlier this session, `ancilefrontend/src/test/setup.ts`).
