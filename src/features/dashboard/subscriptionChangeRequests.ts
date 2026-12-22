import { useGetSubscriptionsQuery } from '@/features/subscriptions/api';
import type { Subscription } from '@/types/domain';

/** A subscription whose client asked to cancel, not yet acted on by staff. */
export type SubscriptionChangeRequest = Subscription & {
  clientCancellationRequest: { requestedAt: string };
};

/** One query for the Dashboard card and the sidebar's count, so they always agree. */
const REQUESTS_QUERY = { cancellationRequested: true, stripeMode: 'all', pageSize: 100 } as const;

/**
 * The clients' subscription change requests waiting for Ancile's team (today:
 * cancellations asked for from ATS Funnl), newest first. Re-read every
 * minute — requests arrive from ATS Funnl, not from this app.
 */
export function useSubscriptionChangeRequests({ skip = false }: { skip?: boolean } = {}) {
  const query = useGetSubscriptionsQuery(REQUESTS_QUERY, { skip, pollingInterval: 60_000 });
  const requests = (query.data?.rows ?? [])
    .filter((s): s is SubscriptionChangeRequest => Boolean(s.clientCancellationRequest))
    .sort((a, b) =>
      b.clientCancellationRequest.requestedAt.localeCompare(a.clientCancellationRequest.requestedAt),
    );
  return {
    requests,
    /** null until loaded. */
    count: query.data ? requests.length : null,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}
