import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  mutateRegistrationRequest,
  pushActivity,
  pushAuditEntry,
  registrationRequests,
} from '@/lib/api/mockDb';
import type {
  RegistrationRequest,
  RegistrationStatus,
} from '@/types/domain';

/**
 * Self-service registration queue. Prospective clients pay via Stripe and
 * complete the onboarding form; BM staff approve/reject here before activation.
 *
 * Approve = wire up client + subscription (kept as a stub here — the
 * onboarding wizard's activateOnboarding mutation is the real path in Phase 2).
 * Reject = record reason and lock the request.
 */

export interface RegistrationFilters {
  status?: RegistrationStatus | 'all';
  search?: string;
}

interface ApproveArgs {
  id: string;
  actor: string;
}

interface RejectArgs {
  id: string;
  reason: string;
  actor: string;
}

const registrationsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getRegistrationRequests: build.query<
      RegistrationRequest[],
      RegistrationFilters | void
    >({
      queryFn: (filters) => {
        const status = filters?.status;
        const search = filters?.search?.trim().toLowerCase() ?? '';
        const rows = registrationRequests.filter((r) => {
          if (status && status !== 'all' && r.status !== status) return false;
          if (search) {
            return (
              r.companyName.toLowerCase().includes(search) ||
              r.contactName.toLowerCase().includes(search) ||
              r.contactEmail.toLowerCase().includes(search)
            );
          }
          return true;
        });
        return withLatency([...rows]);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((r) => ({
                type: 'RegistrationRequest' as const,
                id: r.id,
              })),
              { type: 'RegistrationRequest' as const, id: 'LIST' },
            ]
          : [{ type: 'RegistrationRequest' as const, id: 'LIST' }],
    }),

    approveRegistration: build.mutation<RegistrationRequest, ApproveArgs>({
      queryFn: ({ id, actor }) => {
        const now = new Date().toISOString();
        const updated = mutateRegistrationRequest(id, (r) => ({
          ...r,
          status: 'approved',
          reviewedAt: now,
          reviewedBy: actor,
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Registration ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: now,
          actor,
          kind: 'onboarding.completed',
          targetClientName: updated.companyName,
          note: `Registration approved · ${updated.companyName}`,
        });
        pushAuditEntry({
          id: crypto.randomUUID(),
          action: 'customer.created',
          entity: updated.id,
          summary: `Approved registration · ${updated.companyName} (${updated.productSelected})`,
          actor,
          actorKind: 'staff',
          occurredAt: now,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'RegistrationRequest', id: arg.id },
        { type: 'RegistrationRequest', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        { type: 'AuditLog', id: 'LIST' },
      ],
    }),

    rejectRegistration: build.mutation<RegistrationRequest, RejectArgs>({
      queryFn: ({ id, reason, actor }) => {
        const now = new Date().toISOString();
        const updated = mutateRegistrationRequest(id, (r) => ({
          ...r,
          status: 'rejected',
          rejectionReason: reason,
          reviewedAt: now,
          reviewedBy: actor,
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Registration ${id} not found` } },
          });
        }
        pushAuditEntry({
          id: crypto.randomUUID(),
          action: 'customer.updated',
          entity: updated.id,
          summary: `Rejected registration · ${updated.companyName} · reason: ${reason}`,
          actor,
          actorKind: 'staff',
          occurredAt: now,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'RegistrationRequest', id: arg.id },
        { type: 'RegistrationRequest', id: 'LIST' },
        { type: 'AuditLog', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetRegistrationRequestsQuery,
  useApproveRegistrationMutation,
  useRejectRegistrationMutation,
} = registrationsApi;
