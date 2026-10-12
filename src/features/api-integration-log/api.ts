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
  // Extracted from responseBody.error.code (the same ErrorCodes value the
  // backend's error envelope carries, e.g. "NOT_FOUND") — null when there's
  // no error envelope to read one from (a success row, or a responseBody
  // shape that predates this field being populated).
  errorCode: string | null;
  durationMs: number | null;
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
  durationMs: number | null;
  occurredAt: string;
}

interface BackendApiIntegrationLogPage {
  data: BackendApiIntegrationLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Reads `error.code` off a response envelope shaped like the backend's
 *  `{ success, statusCode, message, error: { code } }` — tolerates anything
 *  else (a success row's responseBody, an older row, a non-object) by
 *  returning null rather than throwing. */
function extractErrorCode(responseBody: unknown): string | null {
  if (typeof responseBody !== 'object' || responseBody === null) {
    return null;
  }
  const error = (responseBody as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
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
    errorCode: extractErrorCode(e.responseBody),
    durationMs: e.durationMs,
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
