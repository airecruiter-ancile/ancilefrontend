import type { FilterOption } from '@/components/OptionsFilterSelect';
import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type {
  ClientUserAssignment,
  ClientUserPerson,
  ClientUserStatus,
  RecordSource,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import { auditStamp } from '@/lib/auditStamp';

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
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  status?: ClientUserStatus | 'all';
  clientIds?: string[];
  companyId?: number;
  search?: string;
  /** A client role id (GET client-users/filter-options). */
  roleId?: number;
  /** The Source column (GET client-users/filter-options). */
  source?: RecordSource;
  page?: number;
  pageSize?: number;
}

/** The Client Users list's filter choices (GET client-users/filter-options). */
export interface ClientUserFilterOptions {
  /** `value` is the status in capitals (ACTIVE, INVITED, INACTIVE). */
  statuses: FilterOption[];
  roles: { id: number; name: string }[];
  sources: FilterOption<RecordSource>[];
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
  /** The role on every non-primary mapping (`ClientRole.clientRoleId`); omitted = unchanged. */
  clientRoleId?: number;
}

/** Adds one person to one real Client (`Client.id`, the directory id space),
 * with their role there. An existing email reuses the person. */
export interface CreateClientUserArgs {
  clientId: string;
  fullName: string;
  email: string;
  clientRoleId?: number;
}

/** An active client role, for a picker (`GET client-roles/dropdown`). */
export interface ClientRoleOption {
  clientRoleId: number;
  roleCode: string;
  roleName: string;
  isSystem: boolean;
}

// --- Backend response shape ---------------------------------------------

interface BackendClientUserAssignmentItem {
  assignmentId: string;
  clientId: string;
  clientName: string;
  companyName: string;
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  isPrimary: boolean;
  role: { id: number | null; name: string };
  invitedAt: string | null;
  activatedAt: string | null;
}

interface BackendClientUserListItem {
  source?: RecordSource;
  updatedAt?: string;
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
    roleName: a.role.name,
    roleId: a.role.id,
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
    ...(u.source && { source: u.source }),
    ...auditStamp(u),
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
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status.toUpperCase() }),
          ...(filters?.clientIds?.length && { clientIds: filters.clientIds.join(',') }),
          ...(filters?.companyId !== undefined && { companyId: filters.companyId }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.roleId !== undefined && { roleId: filters.roleId }),
          ...(filters?.source && { source: filters.source }),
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
     * Client-user list for AddClientUserDialog's "map an existing person"
     * tab. Deliberately separate from `getClientUsers` (the Client Users
     * page's own paginated query), same reasoning as getCompaniesDropdown.
     * (CompanyStep's own as-you-type email/company duplicate check used to
     * reuse this too, but now uses the purpose-built
     * `checkClientUserEmailStatus` below instead — see its own doc comment.)
     */
    getClientUsersDropdown: build.query<ClientUserPerson[], void>({
      query: () => ({ url: 'client-users', params: { limit: 10 } }),
      transformResponse: (raw: BackendPageResult<BackendClientUserListItem>) =>
        raw.data.map(toFrontendClientUser),
      providesTags: [{ type: 'ClientUser' as const, id: 'LIST' }],
    }),

    /** Onboarding wizard's Company step (2026-09-22) — live "is this email
     * already known?" check for the Primary User Details email, scoped to
     * the selected existing company. A single, purpose-built lookup (backed
     * by the same `checkEmailStatus` the public external-registration flow
     * already uses) instead of fetching a whole client-user list and
     * re-deriving this client-side — also the only way to keep detecting
     * "already belongs to a DIFFERENT company" correctly, since a
     * company-scoped list alone can't distinguish that from "brand new". */
    checkClientUserEmailStatus: build.query<
      {
        status: 'new' | 'mapped' | 'different_company';
        fullName?: string;
        /** Only populated for 'different_company' — which real Company/
         * Client(s) this email is already assigned to, so the Retry
         * Onboarding page (2026-10-25) can show staff where to actually
         * look (and auto-select it) instead of just "not here." Mirrors
         * OnboardingRequestService.checkEmailStatus's own return shape. */
        existingAssignments?: {
          companyId: number;
          companyName: string;
          clientId: number;
          clientUuid: string;
          clientName: string;
        }[];
      },
      { email: string; companyId?: number }
    >({
      query: ({ email, companyId }) => ({
        url: 'client-users/check-email',
        params: { email, ...(companyId !== undefined && { companyId }) },
      }),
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

    createClientUser: build.mutation<{ id: string }, CreateClientUserArgs>({
      query: ({ clientId, fullName, email, clientRoleId }) => ({
        url: 'client-users/assignments',
        method: 'POST',
        body: { clientId, name: fullName, email, ...(clientRoleId !== undefined && { clientRoleId }) },
      }),
      invalidatesTags: [
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Company', id: 'LIST' },
        { type: 'DirectoryClient', id: 'LIST' },
      ],
    }),

    getClientUserFilterOptions: build.query<ClientUserFilterOptions, void>({
      query: () => 'client-users/filter-options',
    }),

    getClientRolesDropdown: build.query<ClientRoleOption[], void>({
      query: () => 'client-roles/dropdown',
      transformResponse: (raw: ClientRoleOption[]) =>
        raw.map(({ clientRoleId, roleCode, roleName, isSystem }) => ({
          clientRoleId,
          roleCode,
          roleName,
          isSystem,
        })),
    }),

    changeClientUserCompany: build.mutation<{ id: string }, ChangeClientUserCompanyArgs>({
      query: ({ id, companyId, clientIds, clientRoleId }) => ({
        url: `client-users/${id}/company`,
        method: 'PATCH',
        body: { companyId, clientIds, ...(clientRoleId !== undefined && { clientRoleId }) },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'ClientUser', id },
        { type: 'ClientUser', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        // Moving a person changes the userCount both companies/clients
        // pages show — getCompanies provides 'Company' and getDirectoryClients
        // provides 'DirectoryClient' (a third, separate tag from the two
        // above), so both need invalidating too or those counts go stale.
        { type: 'Company', id: 'LIST' },
        { type: 'DirectoryClient', id: 'LIST' },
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
  useGetClientUserFilterOptionsQuery,
  useGetClientUsersDropdownQuery,
  useCheckClientUserEmailStatusQuery,
  useUpdateClientUserMutation,
  useCreateClientUserMutation,
  useGetClientRolesDropdownQuery,
  useChangeClientUserCompanyMutation,
  useRemoveClientUserAssignmentMutation,
  useDeactivateClientUserMutation,
  useReactivateClientUserMutation,
} = clientUsersApi;
