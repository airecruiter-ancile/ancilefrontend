import { baseApi } from '@/lib/api/baseApi';
import type { CompanyDetail, CompanyRow, CompanyStatus, DirectoryClientRow } from '@/types/domain';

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
  createdAt: string;
  updatedAt: string;
}

interface BackendDirectoryClient {
  id: string;
  clientId: number;
  clientCode: string;
  clientName: string;
  companyId: number;
  company: { id: string; companyId: number; companyName: string };
  createdBy: string;
  createdByName: string | null;
  updatedBy: string | null;
  userCount: number;
  createdAt: string;
  updatedAt: string;
  onboardingRequestId: string | null;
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

export interface CompanyDropdownItem {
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
    companyCode: c.companyCode,
    companyName: c.companyName,
    status: COMPANY_STATUS_TO_FRONTEND[c.status],
    clientCount: c.clientCount,
    createdByName: c.createdByName,
    createdAt: c.createdAt,
  };
}

function toFrontendDirectoryClient(c: BackendDirectoryClient): DirectoryClientRow {
  return {
    id: c.id,
    clientCode: c.clientCode,
    clientName: c.clientName,
    companyId: c.companyId,
    companyName: c.company.companyName,
    userCount: c.userCount,
    createdByName: c.createdByName,
    createdAt: c.createdAt,
    onboardingRequestId: c.onboardingRequestId,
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
    getCompanies: build.query<CompanyRow[], void>({
      query: () => 'companies?limit=10',
      transformResponse: (raw: BackendPageResult<BackendCompany>) => raw.data.map(toFrontendCompany),
      providesTags: (result) =>
        result
          ? [
              ...result.map((c) => ({ type: 'Company' as const, id: c.id })),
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
     */
    getCompaniesDropdown: build.query<CompanyDropdownItem[], void>({
      query: () => 'companies/dropdown',
      transformResponse: (raw: BackendCompanyDropdownItem[]) =>
        raw.map((c) => ({ companyId: c.companyId, companyName: c.companyName })),
      providesTags: [{ type: 'Company' as const, id: 'LIST' }],
    }),

    getDirectoryClients: build.query<DirectoryClientRow[], void>({
      query: () => 'clients?limit=100',
      transformResponse: (raw: BackendPageResult<BackendDirectoryClient>) =>
        raw.data.map(toFrontendDirectoryClient),
      providesTags: (result) =>
        result
          ? [
              ...result.map((c) => ({ type: 'DirectoryClient' as const, id: c.id })),
              { type: 'DirectoryClient' as const, id: 'LIST' },
            ]
          : [{ type: 'DirectoryClient' as const, id: 'LIST' }],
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
  }),
});

export const {
  useGetCompaniesQuery,
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsQuery,
  useGetCompanyByIdQuery,
} = directoryApi;
