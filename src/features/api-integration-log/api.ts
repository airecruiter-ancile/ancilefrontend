import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type { ListSort } from '@/components/SortSelect';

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
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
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
  /** The message sent or received (the list returns it too — it names a Business Suite event). */
  requestBody: unknown;
}

export interface ApiIntegrationLogDetail extends ApiIntegrationLogEntry {
  responseBody: unknown;
}

export interface SyncEvent {
  event: string | null;
  /** Which way it went: "BM → ATS Funnl", "ATS Funnl → BM", "BM → Business Suite". */
  flow: string | null;
  /** Whose queue the message sat on — the side that reads it. Null for an HTTP call. */
  queueOwner: 'BM' | 'ATS Funnl' | 'EventBridge' | null;
  /** The queue's name, or the URL called. */
  target: string;
}

/**
 * What a sync row carried, named the way the Queue Log names it: the event,
 * which way it went, and whose queue it sat on.
 * - BM → ATS Funnl (SQS): url `sqs:<ATS Funnl's queue>/<EVENT>` (or `eventbridge:<bus>/<EVENT>`)
 * - ATS Funnl → BM (SQS): url `sqs:<BM's queue>/<EVENT>` (older rows: `sqs:<EVENT>`)
 * - BM → Business Suite (HTTP): the event is in the request body
 */
export function syncEventOf(entry: ApiIntegrationLogEntry): SyncEvent {
  const queued = /^(sqs|eventbridge):(?:([^/]+)\/)?(.+)$/.exec(entry.url);
  if (entry.method === 'SQS' && queued !== null) {
    const [, kind, queue, event] = queued;
    if (entry.direction === 'OUTGOING') {
      return {
        event: event ?? null,
        flow: 'BM → ATS Funnl',
        queueOwner: kind === 'eventbridge' ? 'EventBridge' : 'ATS Funnl',
        target: queue ?? entry.url,
      };
    }
    return { event: event ?? null, flow: 'ATS Funnl → BM', queueOwner: 'BM', target: queue ?? '' };
  }
  const body = entry.requestBody;
  const bodyEvent =
    typeof body === 'object' && body !== null && typeof (body as { event?: unknown }).event === 'string'
      ? (body as { event: string }).event
      : null;
  if (entry.direction === 'OUTGOING' && bodyEvent !== null) {
    return { event: bodyEvent, flow: 'BM → Business Suite', queueOwner: null, target: entry.url };
  }
  return { event: null, flow: null, queueOwner: null, target: entry.url };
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
    requestBody: e.requestBody,
  };
}

function toFrontendDetail(e: BackendApiIntegrationLogEntry): ApiIntegrationLogDetail {
  return {
    ...toFrontendEntry(e),
    responseBody: e.responseBody,
  };
}

function toQueryParams(filters: ApiIntegrationLogFilters | void): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(filters?.pageSize ?? API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE),
    page: String(filters?.page ?? 1),
  };
  if (!filters) return params;
  if (filters.sort) params.sort = filters.sort;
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
