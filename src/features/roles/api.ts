import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addRole,
  mutateRole,
  nextRoleId,
  pushAuditEntry,
  removeRole,
  roles,
} from '@/lib/api/mockDb';
import {
  PERMISSION_MODULE_KEYS,
  type Role,
  type RolePermissionMatrix,
} from '@/types/domain';

/** Full permission matrix, initialised to all-false — safe default for new roles. */
function emptyMatrix(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: false, add: false, edit: false, delete: false };
  }
  return out;
}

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

const rolesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getRoles: build.query<Role[], void>({
      queryFn: () => withLatency([...roles]),
      providesTags: (result) =>
        result
          ? [
              ...result.map((r) => ({ type: 'Role' as const, id: r.id })),
              { type: 'Role' as const, id: 'LIST' },
            ]
          : [{ type: 'Role' as const, id: 'LIST' }],
    }),

    createRole: build.mutation<Role, CreateRoleArgs>({
      queryFn: ({ name, description, actor }) => {
        const role: Role = {
          id: nextRoleId(name),
          name,
          description,
          type: 'custom',
          userCount: 0,
          status: 'active',
          permissions: emptyMatrix(),
        };
        addRole(role);
        pushAuditEntry({
          id: crypto.randomUUID(),
          action: 'role.created',
          entity: role.id,
          summary: `Custom role "${role.name}" created`,
          actor,
          actorKind: 'staff',
          occurredAt: new Date().toISOString(),
        });
        return withLatency(role);
      },
      invalidatesTags: [
        { type: 'Role', id: 'LIST' },
        { type: 'AuditLog', id: 'LIST' },
      ],
    }),

    updateRole: build.mutation<Role, UpdateRoleArgs>({
      queryFn: ({ id, actor, ...patch }) => {
        const updated = mutateRole(id, (r) => ({
          ...r,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.description !== undefined
            ? { description: patch.description }
            : {}),
          ...(patch.permissions ? { permissions: patch.permissions } : {}),
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Role ${id} not found` } },
          });
        }
        if (patch.permissions) {
          pushAuditEntry({
            id: crypto.randomUUID(),
            action: 'role.permission_changed',
            entity: updated.id,
            summary: `Permissions updated for ${updated.name}`,
            actor,
            actorKind: 'staff',
            occurredAt: new Date().toISOString(),
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Role', id: arg.id },
        { type: 'Role', id: 'LIST' },
        { type: 'AuditLog', id: 'LIST' },
      ],
    }),

    deleteRole: build.mutation<{ ok: true }, DeleteRoleArgs>({
      queryFn: ({ id }) => {
        const ok = removeRole(id);
        if (!ok) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Role ${id} not found` } },
          });
        }
        return withLatency({ ok: true as const });
      },
      invalidatesTags: [{ type: 'Role', id: 'LIST' }],
    }),
  }),
});

export const {
  useGetRolesQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
} = rolesApi;
