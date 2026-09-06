import { baseApi } from '@/lib/api/baseApi';
import type { ClientUser, ClientUserStatus } from '@/types/domain';

/**
 * Client Users page (BRD §13) — every ClientUser across every customer.
 * Real backend endpoints (`ancilebackend`'s ClientUsersController):
 * list/resend-invite/deactivate/reactivate all mutate real rows. Actual
 * Funnel invitation email dispatch is still Phase 1 scope-deferred
 * (BRD-013) — these calls re-stamp timestamps/status honestly without
 * pretending an email went out.
 */

export interface ClientUserFilters {
  status?: ClientUserStatus | 'all';
  clientId?: string;
  search?: string;
}

interface ActionArgs {
  id: string;
}

// --- Backend response shape ---------------------------------------------

interface BackendClientUserListItem {
  id: string;
  clientUserId: number;
  clientId: string;
  clientName: string;
  companyName: string;
  name: string;
  email: string;
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  isPrimary: boolean;
  invitedAt: string | null;
  activatedAt: string | null;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
}

function toFrontendClientUser(u: BackendClientUserListItem): ClientUser {
  return {
    id: u.id,
    fullName: u.name,
    email: u.email,
    clientId: u.clientId,
    clientName: u.clientName,
    companyName: u.companyName,
    status: u.status.toLowerCase() as ClientUserStatus,
    invitedAt: u.invitedAt ?? u.createdAt,
    activatedAt: u.activatedAt ?? undefined,
    createdBy: u.createdBy,
    createdByName: u.createdByName,
    isPrimary: u.isPrimary,
    // No real Funnel integration data exists yet (BRD-014 is push-only,
    // status-derived) — 'pending' is a display placeholder, not a claim
    // about real Funnel state.
    funnelAccess: 'pending',
  };
}

const clientUsersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getClientUsers: build.query<ClientUser[], ClientUserFilters | void>({
      query: (filters) => ({
        url: 'client-users',
        params: {
          ...(filters?.status && filters.status !== 'all' && { status: filters.status.toUpperCase() }),
          ...(filters?.clientId && { clientId: filters.clientId }),
          ...(filters?.search && { search: filters.search }),
        },
      }),
      transformResponse: (raw: BackendClientUserListItem[]) => raw.map(toFrontendClientUser),
      providesTags: (result) =>
        result
          ? [
              ...result.map((u) => ({ type: 'ClientUser' as const, id: u.id })),
              { type: 'ClientUser' as const, id: 'LIST' },
            ]
          : [{ type: 'ClientUser' as const, id: 'LIST' }],
    }),

    resendClientUserInvite: build.mutation<{ id: string }, ActionArgs>({
      query: ({ id }) => ({ url: `client-users/${id}/resend-invite`, method: 'PATCH' }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'ClientUser', id },
        { type: 'ClientUser', id: 'LIST' },
      ],
    }),

    deactivateClientUser: build.mutation<{ id: string }, ActionArgs>({
      query: ({ id }) => ({ url: `client-users/${id}/deactivate`, method: 'PATCH' }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'ClientUser', id },
        { type: 'ClientUser', id: 'LIST' },
      ],
    }),

    reactivateClientUser: build.mutation<{ id: string }, ActionArgs>({
      query: ({ id }) => ({ url: `client-users/${id}/reactivate`, method: 'PATCH' }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'ClientUser', id },
        { type: 'ClientUser', id: 'LIST' },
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
