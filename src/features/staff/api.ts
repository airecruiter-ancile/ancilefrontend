import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type { StaffDepartment, StaffStatus, StaffUser } from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import { auditStamp } from '@/lib/auditStamp';

/**
 * Internal (BM) staff users. Backed by Microsoft Entra SSO — record must exist
 * in BM before the first login is permitted. Roles are assigned by name here;
 * matrix-level permissions live on the Role entity.
 *
 * Migrated from the mock DB to real HTTP against the `bm-users` backend module
 * (staff-admin.spec.md). Role assignment still goes through the existing
 * `PUT /api/v1/users/:id/roles` endpoint (rbac/user-role) — not reimplemented
 * here.
 */

// --- Backend response shapes -------------------------------------------------

interface BackendStaffRole {
  id: string;
  roleCode: string;
  roleName: string;
}

interface BackendStaffClient {
  id: string;
  clientId: number;
  clientName: string;
}

interface BackendStaffUser {
  createdAt?: string;
  updatedAt?: string;
  createdByName?: string | null;
  id: string;
  email: string;
  displayName: string;
  department: string; // Prisma enum member, e.g. "SALES"
  status: 'ACTIVE' | 'INACTIVE';
  azureAdStatus: 'verified' | 'pending' | 'not_linked';
  // Backend-computed display label (2026-10-14) — "not_linked" -> "Not Linked".
  azureAdStatusLabel: string;
  lastLoginAt: string | null;
  roles: BackendStaffRole[];
  assignedClients: BackendStaffClient[];
}

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const DEPARTMENT_TO_FRONTEND: Record<string, StaffDepartment> = {
  SALES: 'Sales',
  FINANCE: 'Finance',
  OPERATIONS: 'Operations',
  PRODUCT: 'Product',
  IT: 'IT',
  HR: 'HR',
};

const DEPARTMENT_TO_BACKEND: Record<StaffDepartment, string> = {
  Sales: 'SALES',
  Finance: 'FINANCE',
  Operations: 'OPERATIONS',
  Product: 'PRODUCT',
  IT: 'IT',
  HR: 'HR',
};

// 2026-10-12 — Status always reflects the real stored value now, never
// derived from Azure AD verification. A brand-new staff member is ACTIVE
// the moment they're created (StaffFormDialog always submits status:
// 'active') regardless of whether they've signed in via SSO yet — that's
// what the separate `azureAdStatus`/"Azure AD" column is for; conflating
// the two under one "Pending" label in the Status column made a perfectly
// active new account look inactive/unavailable.
function toFrontendStatus(status: BackendStaffUser['status']): StaffStatus {
  return status === 'INACTIVE' ? 'suspended' : 'active';
}

export function toFrontendStaffUser(u: BackendStaffUser): StaffUser {
  return {
    id: u.id,
    fullName: u.displayName,
    email: u.email,
    department: DEPARTMENT_TO_FRONTEND[u.department] ?? 'Sales',
    roles: u.roles.map((r) => r.roleName),
    azureAd: u.azureAdStatus,
    azureAdLabel: u.azureAdStatusLabel,
    status: toFrontendStatus(u.status),
    assignedClientIds: u.assignedClients.map((c) => c.id),
    ...(u.lastLoginAt !== null && { lastLoginAt: u.lastLoginAt }),
    ...auditStamp(u),
  };
}

// --- Arg types ---------------------------------------------------------------

export interface StaffFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  status?: StaffStatus | 'all';
  department?: StaffDepartment | 'all';
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface StaffPageResult {
  rows: StaffUser[];
  page: number;
  totalPages: number;
  total: number;
}

export interface StaffInput {
  fullName: string;
  email: string;
  department: StaffDepartment;
  roles: string[];
  status: StaffStatus;
  /** Real Client UUIDs — empty means unscoped (sees every client). */
  assignedClientIds: string[];
}

interface UpsertStaffArgs extends StaffInput {
  id?: string;
  actor: string;
}

interface StaffStatusArgs {
  id: string;
  status: StaffStatus;
  actor: string;
}

// --- API slice ---------------------------------------------------------------

const staffApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getStaff: build.query<StaffPageResult, StaffFilters | void>({
      query: (filters) => ({
        url: 'users',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status === 'suspended' ? 'INACTIVE' : 'ACTIVE' }),
          ...(filters?.department && filters.department !== 'all' && { department: DEPARTMENT_TO_BACKEND[filters.department] }),
          ...(filters?.search && { search: filters.search }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendStaffUser>): StaffPageResult => ({
        rows: raw.data.map(toFrontendStaffUser),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((s) => ({ type: 'BmUser' as const, id: s.id })),
              { type: 'BmUser' as const, id: 'LIST' },
            ]
          : [{ type: 'BmUser' as const, id: 'LIST' }],
    }),

    // Multi-call sequence: (1) create/update the base user record, (2) set
    // status if it differs from the default, (3) resolve role names -> real
    // backend role UUIDs (fetched directly from GET /roles — this endpoint
    // doesn't depend on the separate, still-mock-backed roles/api.ts) and
    // PUT /users/:id/roles, (4) PUT /users/:id/clients with the already-real
    // Client UUIDs from the Assigned Clients picker (staff-client-scope.spec.md).
    // staff-admin.spec.md AC7 — no StaffPage changes required for any of this.
    upsertStaff: build.mutation<StaffUser, UpsertStaffArgs>({
      queryFn: async ({ id, ...input }, _api, _extra, fetchWithBQ) => {
        const body = { displayName: input.fullName, department: DEPARTMENT_TO_BACKEND[input.department] };
        const baseResult = id
          ? await fetchWithBQ({ url: `users/${id}`, method: 'PATCH', body: { ...body, email: input.email } })
          : await fetchWithBQ({ url: 'users', method: 'POST', body: { ...body, email: input.email } });
        if (baseResult.error) return { error: baseResult.error };

        let staff = baseResult.data as BackendStaffUser;
        const backendStatus = input.status === 'suspended' ? 'INACTIVE' : 'ACTIVE';
        if (staff.status !== backendStatus) {
          const statusResult = await fetchWithBQ({
            url: `users/${staff.id}/status`,
            method: 'PATCH',
            body: { status: backendStatus },
          });
          if (statusResult.error) return { error: statusResult.error };
          staff = statusResult.data as BackendStaffUser;
        }

        const rolesResult = await fetchWithBQ('roles?limit=10');
        if (rolesResult.error) return { error: rolesResult.error };
        const roleIdByName = new Map(
          (rolesResult.data as BackendPageResult<{ id: string; roleName: string }>).data.map((r) => [r.roleName, r.id]),
        );
        const roleIds = input.roles.map((name) => roleIdByName.get(name)).filter((v): v is string => v !== undefined);

        const rolesAssignResult = await fetchWithBQ({
          url: `users/${staff.id}/roles`,
          method: 'PUT',
          body: { roleIds },
        });
        if (rolesAssignResult.error) return { error: rolesAssignResult.error };

        // staff-client-scope.spec.md — bulk-replace assigned clients. Already
        // real Client UUIDs from the picker, so no name->id resolution step
        // is needed here (unlike roles above).
        const clientsAssignResult = await fetchWithBQ({
          url: `users/${staff.id}/clients`,
          method: 'PUT',
          body: { clientIds: input.assignedClientIds },
        });
        if (clientsAssignResult.error) return { error: clientsAssignResult.error };

        // Re-fetch the staff record so the response reflects the roles/clients just assigned.
        const finalResult = await fetchWithBQ(`users/${staff.id}`);
        if (finalResult.error) return { error: finalResult.error };
        return { data: toFrontendStaffUser(finalResult.data as BackendStaffUser) };
      },
      invalidatesTags: (_r, _e, arg) =>
        arg.id
          ? [
              { type: 'BmUser', id: arg.id },
              { type: 'BmUser', id: 'LIST' },
            ]
          : [{ type: 'BmUser', id: 'LIST' }],
    }),

    setStaffStatus: build.mutation<StaffUser, StaffStatusArgs>({
      query: ({ id, status }) => ({
        url: `users/${id}/status`,
        method: 'PATCH',
        body: { status: status === 'suspended' ? 'INACTIVE' : 'ACTIVE' },
      }),
      transformResponse: (raw: BackendStaffUser) => toFrontendStaffUser(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'BmUser', id: arg.id },
        { type: 'BmUser', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetStaffQuery,
  useUpsertStaffMutation,
  useSetStaffStatusMutation,
} = staffApi;
