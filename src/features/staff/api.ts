import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addStaffUser,
  mutateStaffUser,
  nextStaffId,
  pushAuditEntry,
  staffUsers,
} from '@/lib/api/mockDb';
import type { StaffDepartment, StaffStatus, StaffUser } from '@/types/domain';

/**
 * Internal (BM) staff users. Backed by Microsoft Entra SSO — record must exist
 * in BM before the first login is permitted (V2 prototype note). Roles are
 * assigned by name here; matrix-level permissions live on the Role entity.
 */

export interface StaffFilters {
  status?: StaffStatus | 'all';
  department?: StaffDepartment | 'all';
  search?: string;
}

export interface StaffInput {
  fullName: string;
  email: string;
  department: StaffDepartment;
  roles: string[];
  status: StaffStatus;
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

const staffApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getStaff: build.query<StaffUser[], StaffFilters | void>({
      queryFn: (filters) => {
        const status = filters?.status;
        const department = filters?.department;
        const search = filters?.search?.trim().toLowerCase() ?? '';
        const rows = staffUsers.filter((s) => {
          if (status && status !== 'all' && s.status !== status) return false;
          if (department && department !== 'all' && s.department !== department) {
            return false;
          }
          if (search) {
            return (
              s.fullName.toLowerCase().includes(search) ||
              s.email.toLowerCase().includes(search) ||
              s.department.toLowerCase().includes(search)
            );
          }
          return true;
        });
        return withLatency([...rows]);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((s) => ({ type: 'BmUser' as const, id: s.id })),
              { type: 'BmUser' as const, id: 'LIST' },
            ]
          : [{ type: 'BmUser' as const, id: 'LIST' }],
    }),

    upsertStaff: build.mutation<StaffUser, UpsertStaffArgs>({
      queryFn: ({ id, actor, ...input }) => {
        if (id) {
          const updated = mutateStaffUser(id, (s) => ({ ...s, ...input }));
          if (!updated) {
            return Promise.resolve({
              error: { status: 404, data: { message: `Staff ${id} not found` } },
            });
          }
          return withLatency(updated);
        }
        const created: StaffUser = {
          id: nextStaffId(),
          ...input,
          azureAd: 'pending',
        };
        addStaffUser(created);
        pushAuditEntry({
          id: crypto.randomUUID(),
          action: 'staff.created',
          entity: created.id,
          summary: `${created.fullName} added to ${created.department}`,
          actor,
          actorKind: 'staff',
          occurredAt: new Date().toISOString(),
        });
        return withLatency(created);
      },
      invalidatesTags: (_r, _e, arg) =>
        arg.id
          ? [
              { type: 'BmUser', id: arg.id },
              { type: 'BmUser', id: 'LIST' },
            ]
          : [
              { type: 'BmUser', id: 'LIST' },
              { type: 'AuditLog', id: 'LIST' },
            ],
    }),

    setStaffStatus: build.mutation<StaffUser, StaffStatusArgs>({
      queryFn: ({ id, status, actor }) => {
        const updated = mutateStaffUser(id, (s) => ({ ...s, status }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Staff ${id} not found` } },
          });
        }
        if (status === 'suspended') {
          pushAuditEntry({
            id: crypto.randomUUID(),
            action: 'staff.suspended',
            entity: updated.id,
            summary: `${updated.fullName} · ${updated.department} suspended`,
            actor,
            actorKind: 'staff',
            occurredAt: new Date().toISOString(),
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'BmUser', id: arg.id },
        { type: 'BmUser', id: 'LIST' },
        { type: 'AuditLog', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetStaffQuery,
  useUpsertStaffMutation,
  useSetStaffStatusMutation,
} = staffApi;
