import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type { ListSort } from '@/components/SortSelect';

/**
 * API error log = api-error-log.spec.md (`ancilebackend`): every response
 * >= 400 (4xx and 5xx alike), persisted server-side by `HttpExceptionFilter`.
 * Read-only from the frontend's perspective — there is no write path here,
 * same as the audit log.
 */

export const API_ERROR_LOG_PAGE_SIZE_OPTIONS = PAGE_SIZE_OPTIONS;
export const API_ERROR_LOG_DEFAULT_PAGE_SIZE = DEFAULT_PAGE_SIZE;

export type StatusClassFilter = 'all' | '4xx' | '5xx';

export interface ApiErrorLogFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  statusClass?: StatusClassFilter;
  method?: string | 'all';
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

export interface ApiErrorLogEntry {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  errorCode: string;
  message: string;
  requestId?: string;
  userEmail?: string;
  ip?: string;
  /** Who made the failing call (BM, ATS_FUNNL, EXTERNAL, CLIENT_PORTAL …). */
  source?: string;
  /** Who it was: a staff member's or client user's name, "QA", "ATS Funnl", "Public" … */
  author?: string;
  /** The author as stored (an email when it is a person) — shown on hover. */
  authorEmail?: string;
  occurredAt: string;
}

/** Single-entry view: everything captured for one failed request. Payloads
 * were redacted server-side (passwords/tokens/card data never stored). */
export interface ApiErrorLogDetail extends ApiErrorLogEntry {
  requestQuery: unknown;
  requestBody: unknown;
  requestHeaders: Record<string, string> | null;
  responseBody: unknown;
  /** The real error behind a generic "Internal server error". */
  errorDetail: string | null;
  stack: string | null;
}

export interface ApiErrorLogPageResult {
  rows: ApiErrorLogEntry[];
  page: number;
  totalPages: number;
  total: number;
}

interface BackendApiErrorLogEntry {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  errorCode: string;
  message: string;
  requestId: string | null;
  userId: string | null;
  userEmail: string | null;
  ip: string | null;
  source: string | null;
  author: string | null;
  /** The author's name when the author is a known staff / client-user email. */
  authorName?: string | null;
  clientIds: number[];
  occurredAt: string;
}

interface BackendApiErrorLogPage {
  data: BackendApiErrorLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function toFrontendEntry(e: BackendApiErrorLogEntry): ApiErrorLogEntry {
  return {
    id: e.id,
    method: e.method,
    path: e.path,
    statusCode: e.statusCode,
    errorCode: e.errorCode,
    message: e.message,
    requestId: e.requestId ?? undefined,
    userEmail: e.userEmail ?? undefined,
    ip: e.ip ?? undefined,
    ...(e.source !== null && { source: e.source }),
    ...((e.authorName ?? e.author ?? e.userEmail) !== null && {
      author: (e.authorName ?? e.author ?? e.userEmail) as string,
    }),
    ...((e.author ?? e.userEmail) !== null && { authorEmail: (e.author ?? e.userEmail) as string }),
    occurredAt: e.occurredAt,
  };
}

function toQueryParams(filters: ApiErrorLogFilters | void): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(filters?.pageSize ?? API_ERROR_LOG_DEFAULT_PAGE_SIZE),
    page: String(filters?.page ?? 1),
  };
  if (!filters) return params;
  if (filters.sort) params.sort = filters.sort;
  if (filters.statusClass && filters.statusClass !== 'all') {
    params.statusClass = filters.statusClass;
  }
  if (filters.method && filters.method !== 'all') params.method = filters.method;
  if (filters.source && filters.source !== 'all') params.source = filters.source;
  if (filters.clientId !== undefined) params.clientId = String(filters.clientId);
  if (filters.search) params.search = filters.search;
  if (filters.fromDate) params.fromDate = filters.fromDate;
  if (filters.toDate) params.toDate = filters.toDate;
  return params;
}

const apiErrorLogApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getApiErrorLogs: build.query<ApiErrorLogPageResult, ApiErrorLogFilters | void>({
      query: (filters) => ({ url: 'api-error-logs', params: toQueryParams(filters) }),
      transformResponse: (response: BackendApiErrorLogPage): ApiErrorLogPageResult => ({
        rows: response.data.map(toFrontendEntry),
        page: response.page,
        totalPages: response.totalPages,
        total: response.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((e) => ({ type: 'ApiErrorLog' as const, id: e.id })),
              { type: 'ApiErrorLog' as const, id: 'LIST' },
            ]
          : [{ type: 'ApiErrorLog' as const, id: 'LIST' }],
    }),

    getApiErrorLogDetail: build.query<ApiErrorLogDetail, string>({
      query: (id) => `api-error-logs/${id}`,
      transformResponse: (
        e: BackendApiErrorLogEntry & Omit<ApiErrorLogDetail, keyof ApiErrorLogEntry>,
      ): ApiErrorLogDetail => ({
        ...toFrontendEntry(e),
        requestQuery: e.requestQuery,
        requestBody: e.requestBody,
        requestHeaders: e.requestHeaders,
        responseBody: e.responseBody,
        errorDetail: e.errorDetail,
        stack: e.stack,
      }),
      providesTags: (_r, _e, id) => [{ type: 'ApiErrorLog' as const, id }],
    }),
  }),
});

export const { useGetApiErrorLogsQuery, useGetApiErrorLogDetailQuery } = apiErrorLogApi;
export { apiErrorLogApi };
