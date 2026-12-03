import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type {
  AuditActionCode,
  AuditActorKind,
  AuditChangeEntry,
  AuditLogEntry,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';

/**
 * Audit log = BRD-015: tamper-proof, non-editable, non-deletable, real
 * backend-persisted rows (audit-log.spec.md, `ancilebackend`). Read-only from
 * the frontend's perspective — every write happens server-side as a
 * side-effect of another mutation (see `AuditService.record()` in the
 * backend), never through this API surface directly.
 */

export const AUDIT_LOG_PAGE_SIZE_OPTIONS = PAGE_SIZE_OPTIONS;
export const AUDIT_LOG_DEFAULT_PAGE_SIZE = DEFAULT_PAGE_SIZE;

export interface AuditLogFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  action?: AuditActionCode | 'all';
  actorKind?: AuditActorKind | 'all';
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

/** A client's log activity over the last `days` days (its Logs tab cards). */
export interface ClientLogSummary {
  days: number;
  /** Audit rows + successful sync calls. */
  successfulEvents: number;
  /** Error Log rows + failed sync calls. */
  errors: number;
  lastActivityAt: string | null;
  lastActivitySource: string | null;
  syncCalls: number;
  /** Successful sync calls / all sync calls, e.g. 99.9; null when there were none. */
  syncHealthPercent: number | null;
}

export interface AuditLogPageResult {
  rows: AuditLogEntry[];
  page: number;
  totalPages: number;
  total: number;
}

interface BackendAuditLogEntry {
  id: string;
  action: string;
  actionLabel: string;
  changes: AuditChangeEntry[];
  entityType: string;
  entityId: string | null;
  summary: string;
  actorId: string | null;
  actorEmail: string | null;
  actorKind: AuditActorKind;
  ip: string | null;
  before: unknown;
  after: unknown;
  source: string | null;
  author: string | null;
  /** The author's name (a staff member's or client user's name for an email author). */
  authorName: string | null;
  /** The author's role when they are internal staff ("Super Admin"). */
  authorRole?: string | null;
  clientIds: number[];
  occurredAt: string;
}

interface BackendAuditLogPage {
  data: BackendAuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function toFrontendEntry(e: BackendAuditLogEntry): AuditLogEntry {
  return {
    id: e.id,
    // Cast, not validated at runtime — the badge/label lookups in
    // AuditLogPage already fall back gracefully to the raw string for any
    // action code the frontend's ACTION_OPTIONS list doesn't know about yet
    // (the backend's action-code catalog grows independently as more
    // endpoints are instrumented, see audit-log.spec.md's Backlog).
    action: e.action as AuditActionCode,
    actionLabel: e.actionLabel,
    changes: e.changes,
    entity: e.entityType,
    entityId: e.entityId ?? undefined,
    summary: e.summary,
    // Who did it: the person's name (for a staff or client-user email), else the author as recorded ("QA", "ATS Funnl" …)
    actor: e.authorName ?? e.author ?? e.actorEmail ?? '',
    actorKind: e.actorKind,
    ...(e.authorRole && { actorRole: e.authorRole }),
    ip: e.ip ?? undefined,
    // clientId/clientName (the "jump to this customer" link) intentionally
    // left unset — the backend's `entityId` is generic across every entity
    // type (role/staff/form/...), not customer-specific, so mapping it here
    // would produce a broken link for every non-customer row. Wiring this
    // up for customer.* actions specifically is a Backlog item.
    before: e.before !== null && e.before !== undefined ? JSON.stringify(e.before) : undefined,
    after: e.after !== null && e.after !== undefined ? JSON.stringify(e.after) : undefined,
    ...(e.source !== null && { source: e.source }),
    occurredAt: e.occurredAt,
  };
}

function toQueryParams(filters: AuditLogFilters | void): Record<string, string> {
  const params: Record<string, string> = {
    limit: String(filters?.pageSize ?? AUDIT_LOG_DEFAULT_PAGE_SIZE),
    page: String(filters?.page ?? 1),
  };
  if (!filters) return params;
  if (filters.sort) params.sort = filters.sort;
  if (filters.action && filters.action !== 'all') params.action = filters.action;
  if (filters.actorKind && filters.actorKind !== 'all') params.actorKind = filters.actorKind;
  if (filters.source && filters.source !== 'all') params.source = filters.source;
  if (filters.clientId !== undefined) params.clientId = String(filters.clientId);
  if (filters.search) params.search = filters.search;
  if (filters.fromDate) params.fromDate = filters.fromDate;
  if (filters.toDate) params.toDate = filters.toDate;
  return params;
}

const auditApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** A client's Logs tab cards (last 30 days). */
    getClientLogSummary: build.query<ClientLogSummary, number>({
      query: (clientId) => ({ url: 'audit-logs/client-summary', params: { clientId } }),
      providesTags: [{ type: 'AuditLog' as const, id: 'CLIENT_SUMMARY' }],
    }),
    getAuditLog: build.query<AuditLogPageResult, AuditLogFilters | void>({
      query: (filters) => ({ url: 'audit-logs', params: toQueryParams(filters) }),
      transformResponse: (response: BackendAuditLogPage): AuditLogPageResult => ({
        rows: response.data.map(toFrontendEntry),
        page: response.page,
        totalPages: response.totalPages,
        total: response.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((e) => ({ type: 'AuditLog' as const, id: e.id })),
              { type: 'AuditLog' as const, id: 'LIST' },
            ]
          : [{ type: 'AuditLog' as const, id: 'LIST' }],
    }),
  }),
});

export const { useGetAuditLogQuery, useGetClientLogSummaryQuery } = auditApi;
export { auditApi };

/**
 * Not an RTK Query endpoint — the response is a binary .xlsx file, not JSON,
 * so it can't go through `baseQueryWithEnvelopeUnwrap` (which expects a
 * `{ data }` JSON envelope). Plain authenticated fetch, mirroring how
 * `features/auth/api.ts` already does one-off plain fetches outside RTK
 * Query for non-standard response shapes. Caller supplies the access token
 * (from `selectAccessToken`) since this lives outside the RTK Query
 * lifecycle that would otherwise inject it via `prepareHeaders`.
 */
export async function exportAuditLog(
  accessToken: string | null,
  filters: AuditLogFilters,
): Promise<Blob> {
  const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
  const params = new URLSearchParams(toQueryParams(filters));
  const res = await fetch(`${base}/audit-logs/export?${params.toString()}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  return res.blob();
}
