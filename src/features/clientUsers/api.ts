import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  clientUsers,
  mutateClientUser,
  pushActivity,
} from '@/lib/api/mockDb';
import type { ClientUser, ClientUserStatus } from '@/types/domain';

/**
 * Funnel users across all customers (BRD §13). Read model = filtered list;
 * writes = resend invite (bump `invitedAt`) or deactivate. Real invitation
 * dispatch happens on the backend in Phase 2 — Phase 1 just moves state and
 * fires an activity entry.
 */

export interface ClientUserFilters {
  status?: ClientUserStatus | 'all';
  clientId?: string;
  search?: string;
}

interface ResendInviteArgs {
  id: string;
  actor: string;
}

interface DeactivateUserArgs {
  id: string;
  actor: string;
}

const clientUsersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getClientUsers: build.query<ClientUser[], ClientUserFilters | void>({
      queryFn: (filters) => {
        const status = filters?.status;
        const clientId = filters?.clientId;
        const search = filters?.search?.trim().toLowerCase() ?? '';
        const rows = clientUsers.filter((u) => {
          if (status && status !== 'all' && u.status !== status) return false;
          if (clientId && u.clientId !== clientId) return false;
          if (search) {
            return (
              u.fullName.toLowerCase().includes(search) ||
              u.email.toLowerCase().includes(search) ||
              u.clientName.toLowerCase().includes(search)
            );
          }
          return true;
        });
        return withLatency([...rows]);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((u) => ({ type: 'ClientUser' as const, id: u.id })),
              { type: 'ClientUser' as const, id: 'LIST' },
            ]
          : [{ type: 'ClientUser' as const, id: 'LIST' }],
    }),

    resendClientUserInvite: build.mutation<ClientUser, ResendInviteArgs>({
      queryFn: ({ id, actor }) => {
        const updated = mutateClientUser(id, (u) => ({
          ...u,
          invitedAt: new Date().toISOString(),
          status: u.status === 'inactive' ? 'invited' : u.status,
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `User ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: updated.invitedAt,
          actor,
          kind: 'client.user.invited',
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: `Resent invitation to ${updated.email}`,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'ClientUser', id: arg.id },
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    deactivateClientUser: build.mutation<ClientUser, DeactivateUserArgs>({
      queryFn: ({ id, actor }) => {
        const updated = mutateClientUser(id, (u) => ({
          ...u,
          status: 'inactive',
          funnelAccess: 'none',
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `User ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          actor,
          kind: 'client.user.deactivated',
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: `Deactivated ${updated.email}`,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'ClientUser', id: arg.id },
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    reactivateClientUser: build.mutation<ClientUser, ResendInviteArgs>({
      queryFn: ({ id, actor }) => {
        const updated = mutateClientUser(id, (u) => ({
          ...u,
          status: 'invited',
          funnelAccess: 'pending',
          invitedAt: new Date().toISOString(),
          activatedAt: undefined,
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `User ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          actor,
          kind: 'client.user.invited',
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: `Reactivated ${updated.email} — invitation resent`,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'ClientUser', id: arg.id },
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetClientUsersQuery,
  useResendClientUserInviteMutation,
  useDeactivateClientUserMutation,
  useReactivateClientUserMutation,
} = clientUsersApi;
