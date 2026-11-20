import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';

/**
 * API integration log = api-integration-log.spec.md (`ancilebackend`): full
 * request/response bodies for two specific integration boundaries —
 * incoming calls to POST /external-admin/onboarding, and outgoing calls
 * from the Business Suite sync worker. Read-only from the frontend's
 * perspective, same as the audit log and the API error log.
 */

export const API_INTEGRATION_LOG_PAGE_SIZE_OPTIONS = PAGE_SIZE_OPTIONS;
export const API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE = DEFAULT_PAGE_SIZE;

export type ApiLogDirectionFilter = 'all' | 'INCOMING' | 'OUTGOING';

export interface ApiIntegrationLogFilters {
  direction?: ApiLogDirectionFilter;
  statusCode?: number;
  /** Only rows from this source (ChangeSource), or 'all'. */
  source?: string;
  /** Only rows about this client (its numeric client_id) — the client's Logs tab. */
  clientId?: number;
  search?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  pageSize?: number;
}

export interface ApiIntegrationLogEntry {
  id: string;
  direction: 'INCOMING' | 'OUTGOING';
  method: string;
  url: string;
  statusCode: number | null;
  attemptNumber: number | null;
  errorMessage: string | null;
  // Already title-cased by the backend (extracted from responseBody.error.code,
  // the same ErrorCodes value the error envelope carries, e.g. "Not Found") —
  // null when there's no error envelope to read one from (a success row, or a
  // responseBody shape that predates this field being populated).
  errorCode: string | null;
  durationMs: number | null;
  /** Who made the call: EXTERNAL, ATS_FUNNL, SQS, or BM for BM's own outgoing calls. */
  source: string | null;
  /** Who made it: "ATS Funnl", "External API", "ATS Funnl (SQS)", "BM", "QA", a staff email … */
  author: string | null;
  occurredAt: string;
}

export interface ApiIntegrationLogDetail extends ApiIntegrationLogEntry {
  requestBody: unknown;
  responseBody: unknown;
}

export interface ApiIntegrationLogPageResult {
  rows: ApiIntegrationLogEntry[];
  page: number;
  totalPages: number;
  total: number;
}

interface BackendApiIntegrationLogEntry {
  id: string;
  direction: 'INCOMING' | 'OUTGOING';
  method: string;
  url: string;
  requestBody: unknown;
  statusCode: number | null;
  responseBody: unknown;
  attemptNumber: number | null;
  errorMessage: string | null;
  errorCode: string | null;
  durationMs: number | null;
  source: string | null;
  author: string | null;
  clientIds: number[];
  occurredAt: string;
}

interface BackendApiIntegrationLogPage {
  data: BackendApiIntegrationLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function toFrontendEntry(e: BackendApiIntegrationLogEntry): ApiIntegrationLogEntry {
  return {
    id: e.id,
    direction: e.direction,
    method: e.method,
    url: e.url,
    statusCode: e.statusCode,
    attemptNumber: e.attemptNumber,
    errorMessage: e.errorMessage,
    errorCode: e.errorCode,
    durationMs: e.durationMs,
    source: e.source,
    author: e.author,
    occurredAt: e.occurredAt,
  };
}

function toFrontendDetail(e: BackendApiIntegrationLogEntry): ApiIntegrationLogDetail {
  return {
    ...toFrontendEntry(e),
    requestBody: e.requestBody,
    responseBody: e.responseBody,
  };
}

function toQueryParams(filters: ApiIntegrationLogFilters | void): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(filters?.pageSize ?? API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE),
    page: String(filters?.page ?? 1),
  };
  if (!filters) return params;
  if (filters.direction && filters.direction !== 'all') params.direction = filters.direction;
  if (filters.statusCode !== undefined) params.statusCode = String(filters.statusCode);
  if (filters.source && filters.source !== 'all') params.source = filters.source;
  if (filters.clientId !== undefined) params.clientId = String(filters.clientId);
  if (filters.search) params.search = filters.search;
  if (filters.fromDate) params.fromDate = filters.fromDate;
  if (filters.toDate) params.toDate = filters.toDate;
  return params;
}

const apiIntegrationLogApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getApiIntegrationLogs: build.query<ApiIntegrationLogPageResult, ApiIntegrationLogFilters | void>({
      query: (filters) => ({ url: 'api-integration-logs', params: toQueryParams(filters) }),
      transformResponse: (response: BackendApiIntegrationLogPage): ApiIntegrationLogPageResult => ({
        rows: response.data.map(toFrontendEntry),
        page: response.page,
        totalPages: response.totalPages,
        total: response.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((e) => ({ type: 'ApiIntegrationLog' as const, id: e.id })),
              { type: 'ApiIntegrationLog' as const, id: 'LIST' },
            ]
          : [{ type: 'ApiIntegrationLog' as const, id: 'LIST' }],
    }),
    getApiIntegrationLogById: build.query<ApiIntegrationLogDetail, string>({
      query: (id) => `api-integration-logs/${id}`,
      transformResponse: (response: BackendApiIntegrationLogEntry): ApiIntegrationLogDetail =>
        toFrontendDetail(response),
      providesTags: (_result, _error, id) => [{ type: 'ApiIntegrationLog' as const, id }],
    }),
  }),
});

export const { useGetApiIntegrationLogsQuery, useGetApiIntegrationLogByIdQuery } =
  apiIntegrationLogApi;
export { apiIntegrationLogApi };
