import { baseApi } from '@/lib/api/baseApi';
import type { ClientUserAssignment, ClientUserPerson, ClientUserStatus } from '@/types/domain';

/**
 * Client Users page (BRD §13) — every ClientUser (person) across every
 * customer, each with every client they're mapped to (2026-09-09:
 * client-user-multi-client — one person, several clients, was one row per
 * (client, person) before). Real backend endpoints (`ancilebackend`'s
 * ClientUsersController): list/resend-invite/deactivate/reactivate all
 * mutate real rows — the three PATCH ones take an *assignment* id now, not
 * the person's, since status/role are per-client. Actual Funnel invitation
 * email dispatch is still Phase 1 scope-deferred (BRD-013) — these calls
 * re-stamp timestamps/status honestly without pretending an email went out.
 */

export interface ClientUserFilters {
  status?: ClientUserStatus | 'all';
  clientId?: string;
  search?: string;
}

interface ActionArgs {
  id: string;
}

/** `id` is the ClientUser (person) id — same `ClientUserPerson.id` the list
 * already returns — unlike the assignment-id actions above/below, since
 * name/email/phone apply across every client this person is mapped to. */
export interface UpdateClientUserArgs {
  id: string;
  fullName?: string;
  email?: string;
  phone?: string;
}

// --- Backend response shape ---------------------------------------------

interface BackendClientUserAssignmentItem {
  assignmentId: string;
  clientId: string;
  clientName: string;
  companyName: string;
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  isPrimary: boolean;
  invitedAt: string | null;
  activatedAt: string | null;
}

interface BackendClientUserListItem {
  id: string;
  clientUserId: number;
  name: string;
  email: string;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
  assignments: BackendClientUserAssignmentItem[];
}

function toFrontendAssignment(a: BackendClientUserAssignmentItem): ClientUserAssignment {
  return {
    assignmentId: a.assignmentId,
    clientId: a.clientId,
    clientName: a.clientName,
    companyName: a.companyName,
    status: a.status.toLowerCase() as ClientUserStatus,
    isPrimary: a.isPrimary,
    invitedAt: a.invitedAt ?? '',
    activatedAt: a.activatedAt ?? undefined,
  };
}

export function toFrontendClientUser(u: BackendClientUserListItem): ClientUserPerson {
  return {
    id: u.id,
    fullName: u.name,
    email: u.email,
    createdBy: u.createdBy,
    createdByName: u.createdByName,
    createdAt: u.createdAt,
    assignments: u.assignments.map(toFrontendAssignment),
  };
}

const clientUsersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getClientUsers: build.query<ClientUserPerson[], ClientUserFilters | void>({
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

    updateClientUser: build.mutation<{ id: string }, UpdateClientUserArgs>({
      query: ({ id, fullName, email, phone }) => ({
        url: `client-users/${id}`,
        method: 'PATCH',
        body: {
          ...(fullName !== undefined && { name: fullName }),
          ...(email !== undefined && { email }),
          ...(phone !== undefined && { phone }),
        },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'ClientUser', id },
        { type: 'ClientUser', id: 'LIST' },
      ],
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
  useUpdateClientUserMutation,
  useResendClientUserInviteMutation,
  useDeactivateClientUserMutation,
  useReactivateClientUserMutation,
} = clientUsersApi;
