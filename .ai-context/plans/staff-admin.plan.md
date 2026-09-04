# Plan: Internal Staff — Backend CRUD

## Derived From
.ai-context/specs/staff-admin.spec.md (Approved, Gate 1: 2026-09-03)

## Architecture Approach
Extends `ancilebackend/src/modules/bm-users/` in place — no new module. That module is currently read-only (`getByEmail`, `getById`, `recordLogin`, `getForSession`, no controller); this adds a controller + the write-side repository/service methods it needs. Role assignment is **not** reimplemented — the frontend calls the existing, already-tested `PUT /api/v1/users/:id/roles` (`src/modules/rbac/user-role/`) as a second request, avoiding a `RbacModule`↔`BmUserModule` import cycle (`RbacModule` already imports `BmUserModule`).

Frontend: `ancilefrontend/src/features/staff/api.ts` migrates from mock-DB `queryFn`s to real HTTP, following the `BackendXxx`/`toFrontendXxx` mapper pattern already established in `src/features/products/api.ts`. `StaffFormDialog.tsx`/`StaffPage.tsx` are untouched — the mapper keeps today's `StaffUser` shape stable.

## Data Model
New Prisma migration (hand-written, `prisma migrate deploy` — this repo's convention per `20260903000000_add_layout_field_types`'s own notes on migration-history drift):
```sql
CREATE TYPE "staff_department" AS ENUM ('sales', 'finance', 'operations', 'product', 'it', 'hr');
ALTER TABLE "ancile_user" ADD COLUMN "department" "staff_department" NOT NULL DEFAULT 'sales';
```
`schema.prisma`: new `StaffDepartment` enum (`SALES @map("sales")`, etc.) + `department StaffDepartment @default(SALES)` on `User`. No column for `azureAdStatus` (derived from `oidcUserId`/`status`) or a third `pending` status (derived from `status`+`azureAdStatus` on the frontend read side).

## Constitution Check
- [x] No new datastore — extends the existing `User` table.
- [x] Testing discipline — Jest test-first (backend), Vitest/RTL test-first (frontend), matching the `form-template.service.spec.ts` precedent from this session.
- [x] Security posture — email-domain check added server-side (not just frontend Zod), duplicate-email → 409, no PII logged.

## Explicitly Deferred
- Hard delete, server-side audit logging, free-text department, third `pending` backend status — all per the Spec's Explicitly Out of Scope.

## Sequencing
1. **Backend DTOs + migration** — `create-staff.dto.ts`, `update-staff.dto.ts`, `set-staff-status.dto.ts`, `list-staff-query.dto.ts`; Prisma migration + `schema.prisma` enum/column.
2. **Repository** — `bm-user.repository.ts`: `create`, `update`, `setStatus`, `findMany`.
3. **Service** — `bm-user.service.ts`: `createStaff` (409 on duplicate email), `updateStaff` (404 on missing), `setStaffStatus`, `listStaff`, `toAzureAdStatus()` helper.
4. **Controller** — new `bm-user.controller.ts`, wired into `bm-user.module.ts`, guarded per `SystemPermissions.STAFF_*`.
5. **Frontend `staff/api.ts`** — real HTTP endpoints + `BackendStaffUser`/`toFrontendStaffUser` mapper; `upsertStaff` becomes a two-call `queryFn` (base record, then roles).
6. **Verify** — full round trip against the local dev DB; existing `StaffFormDialog`/`StaffPage` work unchanged against real data.
