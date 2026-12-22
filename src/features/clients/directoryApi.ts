import type { FilterOption } from '@/components/OptionsFilterSelect';
import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type {
  CompanyDetail,
  CompanyRow,
  CompanyStatus,
  DirectoryClientRow,
  OnboardingStatus,
  RecordSource,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import { auditStamp } from '@/lib/auditStamp';

/**
 * Company / Client directory — separate from the Customer/ClientUser
 * ("Client"/"ClientUser") entities elsewhere in this feature folder, which
 * model the billing/onboarding domain. Backed by /api/v1/companies and
 * /api/v1/clients (company-client-directory.spec.md).
 */

// ---- Backend response shapes -----------------------------------------------

interface BackendCompany {
  id: string;
  companyId: number;
  companyCode: string;
  companyName: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdBy: string;
  createdByName: string | null;
  clientCount: number;
  clientUserCount: number;
  createdAt: string;
  updatedAt: string;
}

interface BackendDirectoryClient {
  source?: RecordSource;
  id: string;
  clientId: number;
  clientCode: string;
  clientName: string;
  email: string | null;
  companyId: number;
  company: { id: string; companyId: number; companyName: string };
  createdBy: string;
  createdByName: string | null;
  updatedBy: string | null;
  isActive: boolean;
  userCount: number;
  createdAt: string;
  updatedAt: string;
  onboardingRequestId: string | null;
  onboardingStatus?: OnboardingStatus | null;
}

/** `GET companies/:id` — CompanyRow's fields plus (2026-09-10, Company
 * Detail page) no clientCount; its own client list comes from
 * `getDirectoryClients` instead, filtered by `companyId`. */
interface BackendCompanyDetail {
  id: string;
  companyId: number;
  companyCode: string;
  companyName: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdByName: string | null;
  createdAt: string;
}

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DirectoryClientFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  /** The Company's UUID `id` — matches ListClientsQueryDto.companyId on the backend. */
  companyId?: string;
  search?: string;
  /** The Source column (GET clients/filter-options). */
  source?: RecordSource;
  /** The Status column — a `statuses` value of GET clients/filter-options. */
  status?: string;
  page?: number;
  pageSize?: number;
}

/** The Clients list's filter choices (GET clients/filter-options). */
export interface ClientFilterOptions {
  /** ACTIVE, INACTIVE, or an onboarding stage (PENDING_FORMS, …). */
  statuses: FilterOption[];
  sources: FilterOption<RecordSource>[];
}

export interface CompanyFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  search?: string;
  status?: CompanyStatus | 'all';
  page?: number;
  pageSize?: number;
}

export interface CompaniesPageResult {
  rows: CompanyRow[];
  page: number;
  totalPages: number;
  total: number;
}

export interface DirectoryClientsPageResult {
  rows: DirectoryClientRow[];
  page: number;
  totalPages: number;
  total: number;
}

export interface DirectoryClientDropdownItem {
  id: string;
  /** The real numeric Client.clientId — what every "pick an existing
   * client" submission (ResolveStagingRequestDto.clientId, etc.) actually
   * needs. Bug fix, found live 2026-10-25: this item previously only
   * carried `id` (the UUID), so RetryOnboardingPage.tsx's own picker was
   * running `Number(uuidString)` (always NaN) trying to get a submittable
   * id — this is the real one. */
  clientId: number;
  clientName: string;
  email: string | null;
  /** The primary user's phone, else the client's own — prefills the
   * onboarding wizard's Billing Phone Number. */
  phone: string | null;
}

export interface CompanyDropdownItem {
  /** UUID — needed as the actual PATCH clients/:id { companyId } value (that
   * field is the Company's UUID `id`, not its numeric `companyId`). */
  id: string;
  companyId: number;
  companyName: string;
}

interface BackendCompanyDropdownItem {
  id: string;
  companyId: number;
  companyName: string;
}

const COMPANY_STATUS_TO_FRONTEND: Record<BackendCompany['status'], CompanyStatus> = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
};

function toFrontendCompany(c: BackendCompany): CompanyRow {
  return {
    id: c.id,
    companyId: c.companyId,
    companyCode: c.companyCode,
    companyName: c.companyName,
    status: COMPANY_STATUS_TO_FRONTEND[c.status],
    clientCount: c.clientCount,
    clientUserCount: c.clientUserCount,
    createdByName: c.createdByName,
    createdAt: c.createdAt,
    ...auditStamp(c),
  };
}

function toFrontendDirectoryClient(c: BackendDirectoryClient): DirectoryClientRow {
  return {
    id: c.id,
    clientCode: c.clientCode,
    clientName: c.clientName,
    email: c.email,
    companyId: c.companyId,
    companyName: c.company.companyName,
    status: c.isActive ? 'active' : 'inactive',
    onboardingStatus: c.onboardingStatus ?? null,
    userCount: c.userCount,
    createdByName: c.createdByName,
    createdAt: c.createdAt,
    onboardingRequestId: c.onboardingRequestId,
    ...(c.source && { source: c.source }),
    ...auditStamp(c),
  };
}

function toFrontendCompanyDetail(c: BackendCompanyDetail): CompanyDetail {
  return {
    id: c.id,
    companyId: c.companyId,
    companyCode: c.companyCode,
    companyName: c.companyName,
    status: COMPANY_STATUS_TO_FRONTEND[c.status],
    createdByName: c.createdByName,
    createdAt: c.createdAt,
  };
}

// ---- API slice --------------------------------------------------------------

const directoryApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getCompanies: build.query<CompaniesPageResult, CompanyFilters | void>({
      query: (filters) => ({
        url: 'companies',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status.toUpperCase() }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendCompany>): CompaniesPageResult => ({
        rows: raw.data.map(toFrontendCompany),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((c) => ({ type: 'Company' as const, id: c.id })),
              { type: 'Company' as const, id: 'LIST' },
            ]
          : [{ type: 'Company' as const, id: 'LIST' }],
    }),

    /**
     * Minimal, unpaginated company list for a picker/dropdown — used by the
     * internal onboarding wizard's "existing company" mode. Deliberately
     * separate from `getCompanies` (the Companies page's paginated list with
     * client counts + resolved creator names): a picker just needs id+name,
     * and shouldn't pay for the heavier query or be capped at a page size.
     *
     * `activeOnly` (2026-10-14) — only the onboarding wizard passes this
     * (true), to exclude INACTIVE companies from its own picker; every
     * other caller of this same query omits it, unaffected.
     */
    getCompaniesDropdown: build.query<
      CompanyDropdownItem[],
      { activeOnly?: boolean; withClientUsers?: boolean } | void
    >({
      query: (args) => ({
        url: 'companies/dropdown',
        params: {
          ...(args?.activeOnly && { activeOnly: true }),
          // Onboarding wizard only: companies with an active client that has a client user.
          ...(args?.withClientUsers && { withClientUsers: true }),
        },
      }),
      transformResponse: (raw: BackendCompanyDropdownItem[]) =>
        raw.map((c) => ({ id: c.id, companyId: c.companyId, companyName: c.companyName })),
      providesTags: [{ type: 'Company' as const, id: 'LIST' }],
    }),

    getClientFilterOptions: build.query<ClientFilterOptions, void>({
      query: () => 'clients/filter-options',
    }),

    getDirectoryClients: build.query<DirectoryClientsPageResult, DirectoryClientFilters | void>({
      query: (filters) => ({
        url: 'clients',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.companyId && { companyId: filters.companyId }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.source && { source: filters.source }),
          ...(filters?.status && { status: filters.status }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendDirectoryClient>): DirectoryClientsPageResult => ({
        rows: raw.data.map(toFrontendDirectoryClient),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((c) => ({ type: 'DirectoryClient' as const, id: c.id })),
              { type: 'DirectoryClient' as const, id: 'LIST' },
            ]
          : [{ type: 'DirectoryClient' as const, id: 'LIST' }],
    }),

    /**
     * Minimal, unpaginated client list for a picker — StaffFormDialog's
     * "Assigned Clients" checklist (no `companyId`, every client) and the
     * onboarding wizard's Company step "pick an existing client of this
     * company" dropdown (`companyId` set). Deliberately separate from
     * `getDirectoryClients` (the Clients directory page's paginated list),
     * same reasoning as `getCompaniesDropdown` above: a picker needs every
     * matching client, not one page of 10 — and a real unpaginated backend
     * route (`GET clients/dropdown`), not a padded `limit=100` on the
     * paginated one.
     *
     * `activeOnly` (2026-10-14) — only the onboarding wizard passes this
     * (true), to exclude inactive clients from its own "pick an existing
     * client" picker; every other caller omits it, unaffected.
     */
    getDirectoryClientsDropdown: build.query<
      DirectoryClientDropdownItem[],
      { companyId?: string; activeOnly?: boolean; withUsers?: boolean } | void
    >({
      query: (filters) => ({
        url: 'clients/dropdown',
        params: {
          ...(filters?.companyId !== undefined && { companyId: filters.companyId }),
          ...(filters?.activeOnly && { activeOnly: true }),
          // Onboarding wizard only: clients that have a client user.
          ...(filters?.withUsers && { withUsers: true }),
        },
      }),
      providesTags: [{ type: 'DirectoryClient' as const, id: 'LIST' }],
    }),

    // 2026-09-10 — Company Detail page. Its own client list comes from
    // getDirectoryClients (filtered client-side by companyId), not from
    // this endpoint's own `clients` array — that array lacks
    // onboardingRequestId/userCount, which the detail page's client rows
    // need to link out and match the rest of the app.
    getCompanyById: build.query<CompanyDetail, string>({
      query: (id) => `companies/${id}`,
      transformResponse: toFrontendCompanyDetail,
      providesTags: (_result, _error, id) => [{ type: 'Company' as const, id }],
    }),

    /** Companies list's own Activate/Deactivate action — a plain status
     * flip via the same `PATCH companies/:id` the Company Detail page's
     * status changes already go through. */
    updateCompanyStatus: build.mutation<{ id: string }, { id: string; status: CompanyStatus }>({
      query: ({ id, status }) => ({
        url: `companies/${id}`,
        method: 'PATCH',
        body: { status: status.toUpperCase() },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Company', id },
        { type: 'Company', id: 'LIST' },
      ],
    }),

    /** Company rename — `PATCH companies/:id` with `companyName` (backend rejects a duplicate name with 409). */
    renameCompany: build.mutation<{ id: string }, { id: string; companyName: string }>({
      query: ({ id, companyName }) => ({
        url: `companies/${id}`,
        method: 'PATCH',
        body: { companyName },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Company', id },
        { type: 'Company', id: 'LIST' },
      ],
    }),

    /** Company Detail page's per-client Activate/Deactivate action — flips
     * `Client.isActive` via `PATCH clients/:id`. Distinct from deleting a
     * client: an inactive client stays visible in the directory, it just
     * reads as INACTIVE. */
    updateClientStatus: build.mutation<{ id: string }, { id: string; status: CompanyStatus }>({
      query: ({ id, status }) => ({
        url: `clients/${id}`,
        method: 'PATCH',
        body: { isActive: status === 'active' },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'DirectoryClient', id },
        { type: 'DirectoryClient', id: 'LIST' },
      ],
    }),

    /** Clients directory's own Edit action — rename, move to a different
     * company, and/or change status, via the same `PATCH clients/:id` the
     * Company Detail page's own status toggle (updateClientStatus above)
     * and this page's row-action Activate/Deactivate both go through.
     * `companyId` here is the target Company's UUID `id`, not its numeric
     * `companyId`. `status` is optional so the Edit dialog can still submit
     * name/company changes without necessarily also deciding on a status
     * this exact moment — omitted entirely means "leave status unchanged",
     * matching this same PATCH's general partial-update semantics. */
    updateDirectoryClient: build.mutation<
      { id: string },
      { id: string; clientName: string; companyId: string; status?: CompanyStatus }
    >({
      query: ({ id, clientName, companyId, status }) => ({
        url: `clients/${id}`,
        method: 'PATCH',
        body: {
          clientName,
          companyId,
          ...(status !== undefined && { isActive: status === 'active' }),
        },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'DirectoryClient', id },
        { type: 'DirectoryClient', id: 'LIST' },
        { type: 'Company', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetCompaniesQuery,
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsQuery,
  useGetClientFilterOptionsQuery,
  useGetDirectoryClientsDropdownQuery,
  useGetCompanyByIdQuery,
  useUpdateCompanyStatusMutation,
  useRenameCompanyMutation,
  useUpdateClientStatusMutation,
  useUpdateDirectoryClientMutation,
} = directoryApi;
