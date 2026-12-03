import { AlertOctagon, CheckCircle2, RefreshCcw, Zap } from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { EmptyValue } from '@/components/EmptyValue';
import { WebhookStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useGetWebhookEventsQuery,
  useRetryWebhookDeliveryMutation,
} from '@/features/billing/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDateTime } from '@/lib/format';
import type { WebhookEvent } from '@/types/domain';

interface WebhookStatusPanelProps {
  limit?: number;
}

export function WebhookStatusPanel({ limit = 6 }: WebhookStatusPanelProps) {
  const dispatch = useAppDispatch();
  const { data, isLoading, isError, refetch } = useGetWebhookEventsQuery({
    limit,
  });
  const [retryWebhookDelivery, { isLoading: retrying }] =
    useRetryWebhookDeliveryMutation();

  const events = data ?? [];
  const failedEvent = events.find((e) => e.status === 'failed');

  const handleRetry = async (evt: WebhookEvent) => {
    try {
      await retryWebhookDelivery({ eventId: evt.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Webhook ${evt.id} re-delivered.`,
        }),
      );
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Webhook retry failed.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  return (
    // BillingPage.tsx now wraps both this panel and the invoice history card
    // in a shared height-bound grid row (`grid min-h-0 flex-1 ...` inside a
    // page-level `flex h-full flex-col`) — h-full here fills that real,
    // definite row height exactly, so the two columns line up without either
    // side guessing a viewport-relative rem offset. Only the deliveries list
    // below scrolls internally; the card itself doesn't shrink or grow.
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-primary" aria-hidden />
          Stripe webhook status
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col space-y-4 overflow-hidden">
        {failedEvent ? (
          <div className="flex shrink-0 items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <div className="flex items-start gap-2">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                <div className="font-semibold">Webhook delivery failed</div>
                <div className="mt-0.5 text-xs">
                  {failedEvent.type} · {failedEvent.relatedClientName ?? <EmptyValue />} ·
                  attempt {failedEvent.attemptCount}
                </div>
                {failedEvent.message ? (
                  <div className="mt-1 text-xs opacity-80">
                    {failedEvent.message}
                  </div>
                ) : null}
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleRetry(failedEvent)}
              disabled={retrying}
            >
              <RefreshCcw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <div className="font-semibold">All webhooks up to date</div>
              <div className="mt-0.5 text-xs opacity-80">
                Last {events.length} events delivered on the first attempt.
              </div>
            </div>
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-2 shrink-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Recent deliveries
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            {isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : isError ? (
              <EmptyState
                title="Couldn't load webhook events"
                action={
                  <Button variant="outline" onClick={() => refetch()}>
                    Retry
                  </Button>
                }
              />
            ) : events.length === 0 ? (
              <EmptyState
                title="No webhook activity"
                description="Stripe hasn't sent any events in the current window."
              />
            ) : (
              <ul className="divide-y rounded-md border">
                {events.map((evt) => (
                  <li
                    key={evt.id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                        <code className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium [overflow-wrap:anywhere]">
                          {evt.type}
                        </code>
                        {evt.relatedClientName ? (
                          <span className="text-xs text-muted-foreground">
                            · {evt.relatedClientName}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatDateTime(evt.receivedAt, { short: true })} · attempt{' '}
                        {evt.attemptCount}
                      </div>
                    </div>
                    <WebhookStatusBadge status={evt.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
