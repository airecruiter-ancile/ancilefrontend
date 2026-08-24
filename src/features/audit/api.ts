import { baseApi, withLatency } from '@/lib/api/baseApi';
import { auditLog } from '@/lib/api/mockDb';
import type {
  AuditActionCode,
  AuditActorKind,
  AuditLogEntry,
} from '@/types/domain';

/**
 * Audit log = BRD-011: tamper-proof, non-editable, non-deletable. In Phase 1
 * this is read-only + filterable against the in-memory `auditLog` array.
 * Real writes happen only as side-effects of other mutations (subscription
 * paused/cancelled, refund issued, staff suspended, etc.) — the audit
 * surface itself never accepts direct create/update/delete traffic. This
 * matches the constitution: "Non-editable, non-deletable — even by Super Admin."
 */

export interface AuditLogFilters {
  action?: AuditActionCode | 'all';
  actorKind?: AuditActorKind | 'all';
  search?: string;
  fromDate?: string;
  toDate?: string;
}

const auditApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getAuditLog: build.query<AuditLogEntry[], AuditLogFilters | void>({
      queryFn: (filters) => {
        const action = filters?.action;
        const actorKind = filters?.actorKind;
        const search = filters?.search?.trim().toLowerCase() ?? '';
        const from = filters?.fromDate ? new Date(filters.fromDate).getTime() : null;
        const to = filters?.toDate ? new Date(filters.toDate).getTime() : null;
        const rows = auditLog.filter((e) => {
          if (action && action !== 'all' && e.action !== action) return false;
          if (actorKind && actorKind !== 'all' && e.actorKind !== actorKind) {
            return false;
          }
          if (search) {
            const hay = `${e.action} ${e.entity} ${e.summary} ${e.actor} ${
              e.clientName ?? ''
            }`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          if (from) {
            if (new Date(e.occurredAt).getTime() < from) return false;
          }
          if (to) {
            // Inclusive of the to-date (end of day)
            const toEnd = to + 24 * 60 * 60 * 1000 - 1;
            if (new Date(e.occurredAt).getTime() > toEnd) return false;
          }
          return true;
        });
        return withLatency([...rows]);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((e) => ({ type: 'AuditLog' as const, id: e.id })),
              { type: 'AuditLog' as const, id: 'LIST' },
            ]
          : [{ type: 'AuditLog' as const, id: 'LIST' }],
    }),
  }),
});

export const { useGetAuditLogQuery } = auditApi;
