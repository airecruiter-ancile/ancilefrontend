import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import {
  PERMISSION_MODULE_KEYS,
  SUBSCRIPTION_ACTION_KEYS,
  SUBSCRIPTION_ACTION_LABEL,
  type PermissionModuleKey,
  type Role,
  type RoleActionKey,
  type RolePermissionMatrix,
  type RoleType,
  type SubscriptionActionKey,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';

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
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  page?: number;
  pageSize?: number;
}

export interface RoleDropdownItem {
  id: string;
  name: string;
}

export interface BackendPermissionModule {
  id: string;
  resource: string;
  sortOrder: number;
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
  subscriptionActions?: Record<SubscriptionActionKey, boolean>,
): string[] {
  const idFor = new Map(catalog.map((p) => [`${p.resource}:${p.action}`, p.id]));
  const permissionIds: string[] = [];
  for (const module of PERMISSION_MODULE_KEYS) {
    for (const action of ['view', 'add', 'edit', 'delete'] as const) {
      // `subscriptions:edit` no longer exists server-side (replaced by the 6
      // granular SUBSCRIPTION_ACTION_KEYS below) — skip it here even if a
      // stale/unmigrated matrix still has it checked, rather than resolving
      // to nothing silently; the subscriptionActions block covers its
      // replacements.
      if (module === 'subscriptions' && action === 'edit') continue;
      if (matrix[module][action]) {
        const permId = idFor.get(`${module}:${action}`);
        if (permId) permissionIds.push(permId);
      }
    }
  }
  if (subscriptionActions) {
    for (const action of SUBSCRIPTION_ACTION_KEYS) {
      if (subscriptionActions[action]) {
        const permId = idFor.get(`subscriptions:${action}`);
        if (permId) permissionIds.push(permId);
      }
    }
  }
  return permissionIds;
}

/** Checked subscription actions with no matching permission in the catalog
 * (a server whose catalog predates them) — saving would silently drop
 * them, so the save is refused instead. */
export function unresolvedSubscriptionActions(
  catalog: readonly BackendPermission[],
  subscriptionActions: Record<SubscriptionActionKey, boolean>,
): SubscriptionActionKey[] {
  const known = new Set(catalog.map((p) => `${p.resource}:${p.action}`));
  return SUBSCRIPTION_ACTION_KEYS.filter(
    (action) => subscriptionActions[action] && !known.has(`subscriptions:${action}`),
  );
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

function emptySubscriptionActions(): Record<SubscriptionActionKey, boolean> {
  const out = {} as Record<SubscriptionActionKey, boolean>;
  for (const action of SUBSCRIPTION_ACTION_KEYS) {
    out[action] = false;
  }
  return out;
}

function fullSubscriptionActions(): Record<SubscriptionActionKey, boolean> {
  const out = {} as Record<SubscriptionActionKey, boolean>;
  for (const action of SUBSCRIPTION_ACTION_KEYS) {
    out[action] = true;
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
// anything not granted defaults to false (rbac-admin.AC28). `subscriptions`
// module grants under the 6 granular action names are NOT written here
// (they're not valid RoleActionKey values) — see toFrontendSubscriptionActions
// for their own, parallel extraction.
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

/** Mirrors toFrontendMatrix, scoped to the 6 subscriptions-only granular
 * actions that replaced the single `subscriptions:edit` cell. */
export function toFrontendSubscriptionActions(
  rolePermissions: BackendRolePermission[],
): Record<SubscriptionActionKey, boolean> {
  const actions = emptySubscriptionActions();
  for (const { permission } of rolePermissions) {
    if (permission.resource !== 'subscriptions') continue;
    const action = permission.action as SubscriptionActionKey;
    if (action in actions) {
      actions[action] = true;
    }
  }
  return actions;
}

export function toFrontendRole(
  r: BackendRole,
  matrix: RolePermissionMatrix,
  subscriptionActions: Record<SubscriptionActionKey, boolean>,
): Role {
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
    subscriptionActions,
  };
}

/**
 * The Role editor matrix's module row order (rbac-admin drag-to-reorder,
 * 2026-10-06) — persisted server-side via `PermissionModule.sortOrder`.
 * Falls back to `PERMISSION_MODULE_KEYS`'s own built-in order for any
 * resource missing from the backend list (a fresh deploy before the first
 * reorder, or a resource added to the taxonomy after the last reorder) so
 * every module still renders exactly once, in a stable order, even with an
 * incomplete or empty `modules` list.
 */
export function resolveModuleOrder(
  modules: readonly BackendPermissionModule[],
): PermissionModuleKey[] {
  const known = new Set(modules.map((m) => m.resource));
  const ordered = [...modules]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m) => m.resource)
    .filter((resource): resource is PermissionModuleKey =>
      PERMISSION_MODULE_KEYS.includes(resource as PermissionModuleKey),
    );
  const missing = PERMISSION_MODULE_KEYS.filter((key) => !known.has(key));
  return [...ordered, ...missing];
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
  subscriptionActions?: Record<SubscriptionActionKey, boolean>;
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
      query: (filters) => ({ url: 'roles', params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendRole>): RolesPageResult => ({
        rows: raw.data.map((r) => toFrontendRole(r, emptyMatrix(), emptySubscriptionActions())),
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
     * "Assigned roles" checklist, AddTriggerDialog/EditTriggerDialog's target-roles
     * multi-select) — deliberately separate from `getRoles` (the Roles Admin
     * page's paginated query), same reasoning as getCompaniesDropdown. */
    getRolesDropdown: build.query<RoleDropdownItem[], void>({
      query: () => ({ url: 'roles', params: { limit: 10 } }),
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
          roleType(raw.roleCode) === 'system'
            ? fullSubscriptionActions()
            : toFrontendSubscriptionActions(raw.rolePermissions),
        ),
      providesTags: (_r, _e, id) => [{ type: 'Role', id }],
    }),

    createRole: build.mutation<Role, CreateRoleArgs>({
      query: ({ name, description }) => ({
        url: 'roles',
        method: 'POST',
        body: { roleCode: toRoleCode(name), roleName: name, description },
      }),
      transformResponse: (raw: BackendRole) =>
        toFrontendRole(raw, emptyMatrix(), emptySubscriptionActions()),
      invalidatesTags: [{ type: 'Role', id: 'LIST' }],
    }),

    // Bulk-replace semantics for permissions (matches the backend's PUT
    // .../permissions contract) — up to 3 sequential calls: rename/describe,
    // resolve the matrix's checked cells (plus subscriptionActions', the 6
    // subscriptions-only granular actions rendered as their own section —
    // see RoleEditor.tsx) to real permission UUIDs (fetched from the shared
    // catalog) and replace the grant set, then re-fetch the role so the
    // response reflects everything just written.
    updateRole: build.mutation<Role, UpdateRoleArgs>({
      queryFn: async (
        { id, name, description, permissions, subscriptionActions },
        _api,
        _extra,
        fetchWithBQ,
      ) => {
        if (name !== undefined || description !== undefined) {
          const patchResult = await fetchWithBQ({
            url: `roles/${id}`,
            method: 'PATCH',
            body: { ...(name !== undefined && { roleName: name }), ...(description !== undefined && { description }) },
          });
          if (patchResult.error) return { error: patchResult.error };
        }

        if (permissions !== undefined) {
          // The full RBAC catalog must come back in one call — a truncated
          // result here means every resource past the cutoff silently can't
          // be looked up below, so any of its checked cells get dropped
          // from the PUT payload (and then cleared by the backend's
          // replace-semantics DELETE, regardless of what was actually
          // checked in the UI). Real unpaginated backend route (`GET
          // permissions/dropdown`, 2026-09-22), not this API's own shared
          // `limit` hard `@Max(100)`.
          //
          // `subscriptionActions` always accompanies `permissions` in
          // practice (RoleEditor.tsx's one save button writes both
          // together) — PUT .../permissions is a full replace, so omitting
          // subscriptionActions here while permissions is present would
          // silently wipe any granted subscriptions:* granular actions.
          const catalogResult = await fetchWithBQ('permissions/dropdown');
          if (catalogResult.error) return { error: catalogResult.error };
          const catalog = catalogResult.data as BackendPermission[];
          const actions = subscriptionActions ?? emptySubscriptionActions();
          const unresolved = unresolvedSubscriptionActions(catalog, actions);
          if (unresolved.length > 0) {
            return {
              error: {
                status: 400,
                data: {
                  message: `These subscription permissions aren't set up on the server yet: ${unresolved
                    .map((a) => SUBSCRIPTION_ACTION_LABEL[a])
                    .join(', ')}. Restart the backend to add them, then save again.`,
                },
              },
            };
          }
          const permissionIds = resolvePermissionIds(permissions, catalog, actions);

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
        return {
          data: toFrontendRole(
            raw,
            toFrontendMatrix(raw.rolePermissions),
            toFrontendSubscriptionActions(raw.rolePermissions),
          ),
        };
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

    getPermissionModules: build.query<BackendPermissionModule[], void>({
      query: () => 'permissions/modules',
      providesTags: [{ type: 'PermissionModule', id: 'LIST' }],
    }),

    reorderPermissionModules: build.mutation<void, { resources: string[] }>({
      query: (body) => ({ url: 'permissions/modules/reorder', method: 'PATCH', body }),
      invalidatesTags: [{ type: 'PermissionModule', id: 'LIST' }],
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
  useGetPermissionModulesQuery,
  useReorderPermissionModulesMutation,
} = rolesApi;
