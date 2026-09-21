import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import {
  PERMISSION_MODULE_KEYS,
  type PermissionModuleKey,
  type Role,
  type RoleActionKey,
  type RolePermissionMatrix,
  type RoleType,
} from '@/types/domain';

/**
 * Roles & Permissions admin. Migrated from the mock DB to real HTTP against
 * the already-built, already-Approved `rbac` backend module
 * (rbac-permissions.spec.md) — rbac-admin.spec.md's "Roles Admin real HTTP"
 * revision. `PERMISSION_MODULE_KEYS` (domain.ts) now matches the backend's
 * `PermissionResource` values exactly, so a matrix cell maps straight onto a
 * real `resource:action` permission with no translation table.
 */

// --- Backend response shapes -------------------------------------------------

interface BackendRole {
  id: string;
  roleCode: string;
  roleName: string;
  description: string | null;
  userCount?: number; // only present on the enriched list/detail responses
}

interface BackendRolePermission {
  permission: { id: string; resource: string; action: string };
}

interface BackendRoleWithPermissions extends BackendRole {
  rolePermissions: BackendRolePermission[];
}

export interface BackendPermission {
  id: string;
  resource: string;
  action: string;
}

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RolesPageResult {
  rows: Role[];
  page: number;
  totalPages: number;
  total: number;
}

export interface RolesListFilters {
  page?: number;
  pageSize?: number;
}

export interface RoleDropdownItem {
  id: string;
  name: string;
}

/**
 * Resolves a checked `RolePermissionMatrix` cell-by-cell against the real
 * permission catalog into the flat `permissionIds[]` the backend's PUT
 * .../permissions bulk-replace expects. Extracted as its own pure function
 * (2026-09-08, live bug: a truncated catalog page silently dropped every
 * resource past the cutoff from ever being resolvable here — checked cells
 * for those resources were then never included in a save, and the
 * backend's replace-semantics DELETE cleared them regardless of what was
 * actually checked in the UI) so the "does this resolve every checked cell,
 * even ones near/past a catalog page boundary" contract is testable on its
 * own, independent of the real HTTP call.
 */
export function resolvePermissionIds(
  matrix: RolePermissionMatrix,
  catalog: readonly BackendPermission[],
): string[] {
  const idFor = new Map(catalog.map((p) => [`${p.resource}:${p.action}`, p.id]));
  const permissionIds: string[] = [];
  for (const module of PERMISSION_MODULE_KEYS) {
    for (const action of ['view', 'add', 'edit', 'delete'] as const) {
      if (matrix[module][action]) {
        const permId = idFor.get(`${module}:${action}`);
        if (permId) permissionIds.push(permId);
      }
    }
  }
  return permissionIds;
}

// Roles seeded by seed-rbac.ts's DEFAULT_ROLE_GRANTS — everything else
// (including SUPER_ADMIN, handled separately) is a runtime-created custom role.
const SEEDED_STANDARD_ROLE_CODES = new Set([
  'SALES',
  'FINANCE',
  'OPERATIONS',
  'RENEWAL_MANAGER',
  'PRODUCT_MANAGER',
]);

// `Role.type` has no backend column — derived from roleCode (rbac-admin.AC29).
export function roleType(roleCode: string): RoleType {
  if (roleCode === 'SUPER_ADMIN') return 'system';
  if (SEEDED_STANDARD_ROLE_CODES.has(roleCode)) return 'standard';
  return 'custom';
}

/** Full permission matrix, initialised to all-false — safe default for new roles. */
function emptyMatrix(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: false, add: false, edit: false, delete: false };
  }
  return out;
}

/**
 * Super Admin stores zero real `RolePermission` rows by design — it bypasses
 * RBAC entirely at runtime via the backend's `isSuperAdmin` flag
 * (`EffectivePermissionsService`), not by being granted every permission
 * individually (see `seed-rbac.ts`'s `DEFAULT_ROLE_GRANTS` doc comment).
 * `toFrontendMatrix` on an empty grant list would render every checkbox
 * unchecked, visually misrepresenting a role that actually has full access.
 * Used only for display — `RoleEditor` already treats this role as
 * `readOnly` (`role.type === 'system'`), so there's no save path that could
 * write this synthetic all-true matrix back as real grants.
 */
function fullMatrix(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: true, add: true, edit: true, delete: true };
  }
  return out;
}

// Builds a full matrix from a role's granted (resource, action) pairs —
// anything not granted defaults to false (rbac-admin.AC28).
export function toFrontendMatrix(rolePermissions: BackendRolePermission[]): RolePermissionMatrix {
  const matrix = emptyMatrix();
  for (const { permission } of rolePermissions) {
    const module = permission.resource as PermissionModuleKey;
    const action = permission.action as RoleActionKey;
    if (module in matrix && action in matrix[module]) {
      matrix[module][action] = true;
    }
  }
  return matrix;
}

export function toFrontendRole(r: BackendRole, matrix: RolePermissionMatrix): Role {
  return {
    id: r.id,
    name: r.roleName,
    description: r.description ?? '',
    type: roleType(r.roleCode),
    userCount: r.userCount ?? 0,
    // `Role.status` has no backend column either — the backend has no
    // role-deactivation concept yet, so every role reads as active
    // (rbac-admin.AC29).
    status: 'active',
    permissions: matrix,
  };
}

function toRoleCode(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// --- Arg types ---------------------------------------------------------------

interface CreateRoleArgs {
  name: string;
  description: string;
  actor: string;
}

interface UpdateRoleArgs {
  id: string;
  name?: string;
  description?: string;
  permissions?: RolePermissionMatrix;
  actor: string;
}

interface DeleteRoleArgs {
  id: string;
  actor: string;
}

// --- API slice ---------------------------------------------------------------

const rolesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getRoles: build.query<RolesPageResult, RolesListFilters | void>({
      // List endpoint doesn't include permission grants (a role's matrix is
      // only fetched, per role, by getRoleById) — list rows carry an empty
      // matrix; RoleEditor loads the real one for whichever role is selected.
      query: (filters) => ({ url: 'roles', params: { limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE, page: filters?.page ?? 1 } }),
      transformResponse: (raw: BackendPageResult<BackendRole>): RolesPageResult => ({
        rows: raw.data.map((r) => toFrontendRole(r, emptyMatrix())),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((r) => ({ type: 'Role' as const, id: r.id })),
              { type: 'Role' as const, id: 'LIST' },
            ]
          : [{ type: 'Role' as const, id: 'LIST' }],
    }),

    /** Minimal, unpaginated role list for picker UIs (StaffFormDialog's
     * "Assigned roles" checklist, EditTriggerRolesDialog's role checklist) —
     * deliberately separate from `getRoles` (the Roles Admin page's paginated
     * query), same reasoning as getCompaniesDropdown. */
    getRolesDropdown: build.query<RoleDropdownItem[], void>({
      query: () => ({ url: 'roles', params: { limit: 100 } }),
      transformResponse: (raw: BackendPageResult<BackendRole>) =>
        raw.data.map((r) => ({ id: r.id, name: r.roleName })),
      providesTags: [{ type: 'Role' as const, id: 'LIST' }],
    }),

    getRoleById: build.query<Role, string>({
      query: (id) => `roles/${id}`,
      transformResponse: (raw: BackendRoleWithPermissions) =>
        toFrontendRole(
          raw,
          roleType(raw.roleCode) === 'system' ? fullMatrix() : toFrontendMatrix(raw.rolePermissions),
        ),
      providesTags: (_r, _e, id) => [{ type: 'Role', id }],
    }),

    createRole: build.mutation<Role, CreateRoleArgs>({
      query: ({ name, description }) => ({
        url: 'roles',
        method: 'POST',
        body: { roleCode: toRoleCode(name), roleName: name, description },
      }),
      transformResponse: (raw: BackendRole) => toFrontendRole(raw, emptyMatrix()),
      invalidatesTags: [{ type: 'Role', id: 'LIST' }],
    }),

    // Bulk-replace semantics for permissions (matches the backend's PUT
    // .../permissions contract) — up to 3 sequential calls: rename/describe,
    // resolve the matrix's checked cells to real permission UUIDs (fetched
    // from the shared catalog) and replace the grant set, then re-fetch the
    // role so the response reflects everything just written.
    updateRole: build.mutation<Role, UpdateRoleArgs>({
      queryFn: async ({ id, name, description, permissions }, _api, _extra, fetchWithBQ) => {
        if (name !== undefined || description !== undefined) {
          const patchResult = await fetchWithBQ({
            url: `roles/${id}`,
            method: 'PATCH',
            body: { ...(name !== undefined && { roleName: name }), ...(description !== undefined && { description }) },
          });
          if (patchResult.error) return { error: patchResult.error };
        }

        if (permissions !== undefined) {
          // The full RBAC catalog (13 resources × 4 actions = 52 rows today)
          // must come back in one page — a truncated page here means every
          // resource past the cutoff silently can't be looked up below,
          // so any of its checked cells get dropped from the PUT payload
          // (and then cleared by the backend's replace-semantics DELETE,
          // regardless of what was actually checked in the UI). 100 is this
          // API's own hard @Max on `limit` (pagination-query.dto.ts) — safe
          // headroom for a catalog that only grows a few rows per new
          // resource, well past what 52 needs today.
          const catalogResult = await fetchWithBQ('permissions?limit=100');
          if (catalogResult.error) return { error: catalogResult.error };
          const catalog = (catalogResult.data as BackendPageResult<BackendPermission>).data;
          const permissionIds = resolvePermissionIds(permissions, catalog);

          const putResult = await fetchWithBQ({
            url: `roles/${id}/permissions`,
            method: 'PUT',
            body: { permissionIds },
          });
          if (putResult.error) return { error: putResult.error };
        }

        const finalResult = await fetchWithBQ(`roles/${id}`);
        if (finalResult.error) return { error: finalResult.error };
        const raw = finalResult.data as BackendRoleWithPermissions;
        return { data: toFrontendRole(raw, toFrontendMatrix(raw.rolePermissions)) };
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Role', id: arg.id },
        { type: 'Role', id: 'LIST' },
      ],
    }),

    deleteRole: build.mutation<{ ok: true }, DeleteRoleArgs>({
      query: ({ id }) => ({ url: `roles/${id}`, method: 'DELETE' }),
      transformResponse: () => ({ ok: true as const }),
      invalidatesTags: [{ type: 'Role', id: 'LIST' }],
    }),
  }),
});

export const {
  useGetRolesQuery,
  useGetRolesDropdownQuery,
  useGetRoleByIdQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
} = rolesApi;
