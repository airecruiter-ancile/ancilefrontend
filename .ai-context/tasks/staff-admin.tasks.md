# Tasks: Internal Staff — Backend CRUD

## Derived From
.ai-context/plans/staff-admin.plan.md

## Sequence
- [x] staff-admin.T01 — Backend: Prisma migration + `schema.prisma` (`StaffDepartment` enum, `department` column on `User`), applied via `prisma migrate deploy` — Acceptance: prerequisite for AC1/AC4 — **Done.**
- [x] staff-admin.T02 — Backend: DTOs (`create-staff`, `update-staff`, `set-staff-status`, `list-staff-query`) — Jest test-first (UT03: email-domain validation) — Acceptance: staff-admin.AC3 — **Done.** New `STAFF_EMAIL_DOMAIN` config key (schema+`.env.example`), domain check enforced in the service layer (DTO does structural `@IsEmail()` only).
- [x] staff-admin.T03 — Backend: `bm-user.repository.ts` — `create`/`update`/`setStatus`/`findMany` — Jest test-first (UT01, UT05) — Acceptance: staff-admin.AC1, AC5 — **Done**, 5 tests GREEN.
- [x] staff-admin.T04 — Backend: `bm-user.service.ts` — `createStaff`/`updateStaff`/`setStaffStatus`/`listStaff`/`toAzureAdStatus()` — Jest test-first (UT02, UT04, UT06) — Acceptance: staff-admin.AC2, AC4, AC6 — **Done**, plus a `StaffView`/`toStaffView` response shape (roles + derived azureAdStatus) so every endpoint returns consistent data — 12 tests GREEN.
- [x] staff-admin.T05 — Backend: new `bm-user.controller.ts` + wire into `bm-user.module.ts` — Jest test-first (UT08: guard/permission wiring) — Acceptance: staff-admin.AC1-AC5 — **Done**, 5 tests GREEN. Required extracting `EffectivePermissionsModule` out of `RbacModule` (PermissionsGuard's own deps weren't reachable from BmUserModule otherwise) plus `forwardRef` + direct (non-barrel) imports to resolve a genuine `BmUserModule`<->`AuthModule` circular dependency — see `bm-user.module.ts`/`auth.module.ts` doc comments.
- [x] staff-admin.T06 — Frontend: `staff/api.ts` migrated to real HTTP (`BackendStaffUser`/`toFrontendStaffUser` mapper, two-call `upsertStaff`) — Vitest test-first (UT07) — Acceptance: staff-admin.AC7 — **Done**, 3 tests GREEN. `StaffFormDialog.tsx`/`StaffPage.tsx` needed zero changes, confirmed via type-check. Role-name→UUID resolution fetches `GET /roles` directly (not via the still-mock-backed `roles/api.ts`) — self-contained, doesn't wait on rbac-admin's roles-page migration.
- [x] staff-admin.T07 — Verify: full create → edit → suspend → reactivate → role-assign round trip against the local dev DB; confirm `StaffFormDialog`/`StaffPage` need no changes — Acceptance: staff-admin.AC1-AC8 — **Done, verified live** via curl against the running backend: create (201) → duplicate email (409) → wrong domain (400) → update → suspend → reactivate (azureAdStatus flips pending↔not_linked correctly) → list (filters+pagination) → get-by-id → role assignment via the existing `PUT /users/:id/roles` → confirmed on the record. Found and fixed 2 real bugs during verification: `listStaff` wasn't using the project's standard `paginate()` envelope, and `GET /:id` was returning the raw Prisma row instead of the same `StaffView` shape as every other endpoint.
- [x] staff-admin.T08 — Update Spec status (`Under Development` → `In QA`), sync `status.md`, request Gate 2 review — **Done.**

### Task Execution Rules (per int-sdd-lifecycle)
Implement one task at a time; each task's tests go RED before the task's implementation makes them GREEN. Do not batch multiple tasks into a single unattended diff.
