import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type { ListSort } from '@/components/SortSelect';

/**
 * Queue log (`ancilebackend` queue-log module): the SQS queues' live counts
 * and every queue message BM handled — ATS Funnl's requests (INBOUND), the
 * events BM sends ATS Funnl (OUTBOUND) and BM's own background jobs (JOB).
 * Read-only, like the audit, error and sync logs.
 */

export const QUEUE_LOG_PAGE_SIZE_OPTIONS = PAGE_SIZE_OPTIONS;
export const QUEUE_LOG_DEFAULT_PAGE_SIZE = DEFAULT_PAGE_SIZE;

export type QueueLogDirection = 'INBOUND' | 'OUTBOUND' | 'JOB';
export type QueueLogStatus =
  | 'APPLIED'
  | 'REJECTED'
  | 'PENDING'
  | 'RETRYING'
  | 'SENT'
  /** Sent, and ATS Funnl confirmed it read and deleted it (MESSAGES_ACKNOWLEDGED). */
  | 'READ'
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'DEAD';

export interface QueueCounts {
  key: 'ATS_FUNNL_TO_BM' | 'BM_TO_ATS_FUNNL' | 'BM_JOBS';
  name: string;
  label: string;
  waiting: number | null;
  inFlight: number | null;
  delayed: number | null;
  error: string | null;
}

/** One queue's reading progress: read so far vs still on the queue. */
export interface QueueReading {
  queue: string | null;
  readTotal: number | null;
  read24h: number | null;
  /** Waiting + being read now (AWS); null when AWS can't be read. */
  remaining: number | null;
  waiting: number | null;
  inFlight: number | null;
}

/** One of the server's SQS pollers right now (failures and stops are also in the Error / Audit Log). */
export interface QueuePoller {
  /** "job-queue" (BM's jobs) or "ats-funnl-inbound". */
  name: string;
  queue: string | null;
  running: boolean;
  startedAt: string | null;
  stoppedAt: string | null;
  lastPollAt: string | null;
  /** Polls failed in a row; 0 = healthy. */
  consecutiveFailures: number;
  lastError: string | null;
  lastErrorAt: string | null;
  nextRetryAt: string | null;
}

export interface QueueLogOverview {
  generatedAt: string;
  queues: QueueCounts[];
  pollers: QueuePoller[];
  reading: {
    /** BM's queue (ATS Funnl → BM): BM's own reads — requests handled + jobs picked up. */
    bm: QueueReading & { requestsTotal: number; requests24h: number; jobsTotal: number; jobs24h: number };
    /**
     * ATS Funnl's queue (BM → ATS Funnl): `readTotal`/`read24h` are the messages
     * ATS Funnl acknowledged; `estimatedReadTotal` is sent less still on the queue.
     */
    atsFunnl: QueueReading & { sentTotal: number; sent24h: number; estimatedReadTotal: number | null };
  };
  inbound: { applied24h: number; rejected24h: number; lastAt: string | null };
  outbound: {
    pending: number;
    retrying: number;
    sent24h: number;
    oldestPendingAt: string | null;
    lastSentAt: string | null;
  };
  jobs: {
    queued: number;
    running: number;
    failing: number;
    succeeded24h: number;
    failed24h: number;
    dead24h: number;
  };
}

export interface QueueLogEntry {
  id: string;
  direction: QueueLogDirection;
  type: string;
  status: QueueLogStatus;
  reference: string;
  attempts: number;
  error: string | null;
  occurredAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  /** Who sent it: SQS (ATS Funnl's request), BM (BM's event), STRIPE / SYSTEM (jobs). */
  source: string;
  /** Who made it, when known (the author ATS Funnl sends, the BM user who caused it). */
  author: string | null;
}

export interface QueueLogDetail extends QueueLogEntry {
  details: Record<string, unknown>;
}

export interface QueueLogFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  direction?: QueueLogDirection | 'all';
  status?: QueueLogStatus | 'all';
  source?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  pageSize?: number;
}

export interface QueueLogPageResult {
  rows: QueueLogEntry[];
  page: number;
  totalPages: number;
  total: number;
}

interface BackendPage {
  data: QueueLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function toQueryParams(filters: QueueLogFilters | void): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(filters?.pageSize ?? QUEUE_LOG_DEFAULT_PAGE_SIZE),
    page: String(filters?.page ?? 1),
  };
  if (!filters) return params;
  if (filters.sort) params.sort = filters.sort;
  if (filters.direction && filters.direction !== 'all') params.direction = filters.direction;
  if (filters.status && filters.status !== 'all') params.status = filters.status;
  if (filters.source && filters.source !== 'all') params.source = filters.source;
  if (filters.search) params.search = filters.search;
  if (filters.fromDate) params.fromDate = filters.fromDate;
  if (filters.toDate) params.toDate = filters.toDate;
  return params;
}

const queueLogApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getQueueOverview: build.query<QueueLogOverview, void>({
      query: () => 'queue-logs/overview',
      providesTags: [{ type: 'QueueLog' as const, id: 'OVERVIEW' }],
    }),
    getQueueLogs: build.query<QueueLogPageResult, QueueLogFilters | void>({
      query: (filters) => ({ url: 'queue-logs', params: toQueryParams(filters) }),
      transformResponse: (response: BackendPage): QueueLogPageResult => ({
        rows: response.data,
        page: response.page,
        totalPages: response.totalPages,
        total: response.total,
      }),
      providesTags: [{ type: 'QueueLog' as const, id: 'LIST' }],
    }),
    getQueueLogEntry: build.query<QueueLogDetail, { direction: QueueLogDirection; id: string }>({
      query: ({ direction, id }) => `queue-logs/${direction}/${id}`,
      providesTags: (_result, _error, { id }) => [{ type: 'QueueLog' as const, id }],
    }),
  }),
});

export const { useGetQueueOverviewQuery, useGetQueueLogsQuery, useGetQueueLogEntryQuery } =
  queueLogApi;
