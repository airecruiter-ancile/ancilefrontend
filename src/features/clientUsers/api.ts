import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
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
  clientIds?: string[];
  companyId?: number;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ClientUsersPageResult {
  rows: ClientUserPerson[];
  page: number;
  totalPages: number;
  total: number;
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

/** `id` is the ClientUser (person) id. `clientIds` are real `Client.id`
 * uuids (the directory id space — see `directoryApi.ts`'s
 * `getDirectoryClients`), not the onboarding-request ids the rest of this
 * dialog's `clientIds` otherwise use. Replaces the person's ENTIRE
 * assignment set — not a diff — so it's also used for a same-company
 * client-list edit, not just an actual company switch. */
export interface ChangeClientUserCompanyArgs {
  id: string;
  companyId: number;
  clientIds: string[];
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

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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
    getClientUsers: build.query<ClientUsersPageResult, ClientUserFilters | void>({
      query: (filters) => ({
        url: 'client-users',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.status && filters.status !== 'all' && { status: filters.status.toUpperCase() }),
          ...(filters?.clientIds?.length && { clientIds: filters.clientIds.join(',') }),
          ...(filters?.companyId !== undefined && { companyId: filters.companyId }),
          ...(filters?.search && { search: filters.search }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendClientUserListItem>): ClientUsersPageResult => ({
        rows: raw.data.map(toFrontendClientUser),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((u) => ({ type: 'ClientUser' as const, id: u.id })),
              { type: 'ClientUser' as const, id: 'LIST' },
            ]
          : [{ type: 'ClientUser' as const, id: 'LIST' }],
    }),

    /**
     * Minimal, unpaginated client-user list for picker/cross-check UIs —
     * AddClientUserDialog's "map an existing person" tab and CompanyStep's
     * as-you-type email/company duplicate check both need the full set of
     * known people, not one page of 10. Deliberately separate from
     * `getClientUsers` (the Client Users page's own paginated query), same
     * reasoning as getCompaniesDropdown.
     */
    getClientUsersDropdown: build.query<ClientUserPerson[], void>({
      query: () => ({ url: 'client-users', params: { limit: 100 } }),
      transformResponse: (raw: BackendPageResult<BackendClientUserListItem>) =>
        raw.data.map(toFrontendClientUser),
      providesTags: [{ type: 'ClientUser' as const, id: 'LIST' }],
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

    changeClientUserCompany: build.mutation<{ id: string }, ChangeClientUserCompanyArgs>({
      query: ({ id, companyId, clientIds }) => ({
        url: `client-users/${id}/company`,
        method: 'PATCH',
        body: { companyId, clientIds },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'ClientUser', id },
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
      ],
    }),

    /** Removes ONE (person, client) mapping — `id` is the ASSIGNMENT id. The
     * person and their other clients are untouched. (Deactivate/reactivate
     * below are person-level: `id` is the PERSON id.) */
    removeClientUserAssignment: build.mutation<{ id: string }, ActionArgs>({
      query: ({ id }) => ({ url: `client-users/assignments/${id}`, method: 'DELETE' }),
      invalidatesTags: [
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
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
  useGetClientUsersDropdownQuery,
  useUpdateClientUserMutation,
  useChangeClientUserCompanyMutation,
  useRemoveClientUserAssignmentMutation,
  useDeactivateClientUserMutation,
  useReactivateClientUserMutation,
} = clientUsersApi;
