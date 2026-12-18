import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FileText,
  Landmark,
  RefreshCcw,
  RefreshCw,
  User,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { EmptyValue } from '@/components/EmptyValue';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useGetWebhookEventsQuery,
  useRetryWebhookDeliveryMutation,
} from '@/features/billing/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { WebhookEvent } from '@/types/domain';

import { firstAttemptSummary, humanizeWebhookType, shortDay } from './billingDisplay';

interface WebhookStatusPanelProps {
  limit?: number;
}

/** The icon for a Stripe event type. */
function eventIcon(type: string): LucideIcon {
  if (type.includes('failed')) return AlertTriangle;
  if (type.startsWith('invoice')) return FileText;
  if (type.includes('subscription')) return RefreshCw;
  if (type.startsWith('payment_intent') || type.startsWith('charge')) return CreditCard;
  if (type.startsWith('setup_intent') || type.startsWith('mandate')) return Landmark;
  if (type.startsWith('customer')) return User;
  return Zap;
}

const STATUS_TEXT: Record<WebhookEvent['status'], { label: string; className: string }> = {
  delivered: { label: 'Delivered', className: 'text-emerald-700' },
  retrying: { label: 'Retrying', className: 'text-amber-700' },
  failed: { label: 'Failed', className: 'text-destructive' },
};

/**
 * Billing's Stripe webhooks card: delivery health (a failed delivery is
 * flagged with Retry), then the recent deliveries as a timeline in plain
 * words — each opens to its Stripe event type, attempts and message.
 */
export function WebhookStatusPanel({ limit = 6 }: WebhookStatusPanelProps) {
  const dispatch = useAppDispatch();
  const { data, isLoading, isError, refetch } = useGetWebhookEventsQuery({ limit });
  const [retryWebhookDelivery, { isLoading: retrying }] = useRetryWebhookDeliveryMutation();

  const events = data ?? [];
  const failedEvent = events.find((e) => e.status === 'failed');
  const summary = firstAttemptSummary(events);

  const handleRetry = async (evt: WebhookEvent) => {
    try {
      await retryWebhookDelivery({ eventId: evt.id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `Webhook ${evt.id} re-delivered.` }));
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Webhook retry failed.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  return (
    // Fills the row BillingPage gives it; only the deliveries list scrolls.
    <Card className="flex h-full flex-col overflow-hidden">
      <div className="flex items-start gap-3 p-5 pb-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
          <Zap className="h-4 w-4 text-primary" aria-hidden />
        </span>
        <div>
          <h2 className="text-base font-semibold leading-tight">Stripe webhooks</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Delivery health and activity</p>
        </div>
      </div>

      <div className="shrink-0 px-5 pb-4">
        {failedEvent ? (
          <div className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <div className="flex items-start gap-2">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                <div className="font-semibold">Webhook delivery failed</div>
                <div className="mt-0.5 text-xs">
                  {humanizeWebhookType(failedEvent.type)} · {failedEvent.relatedClientName ?? <EmptyValue />} ·
                  attempt {failedEvent.attemptCount}
                </div>
                {failedEvent.message ? <div className="mt-1 text-xs opacity-80">{failedEvent.message}</div> : null}
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => void handleRetry(failedEvent)} disabled={retrying}>
              <RefreshCcw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <div className="font-semibold">All webhooks up to date</div>
              {summary.total > 0 ? (
                <div className="mt-0.5 text-xs opacity-80">
                  {summary.firstAttempt}/{summary.total} delivered on the first attempt.
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-y bg-muted/40 px-5 py-2.5">
        <span className="text-sm font-semibold">Recent deliveries</span>
        {events[0] ? <span className="text-xs text-muted-foreground">{shortDay(events[0].receivedAt)}</span> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3 scrollbar-thin">
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            title="Couldn't load webhook events"
            action={
              <Button variant="outline" onClick={() => void refetch()}>
                Retry
              </Button>
            }
          />
        ) : events.length === 0 ? (
          <EmptyState title="No webhook activity" description="Stripe hasn't sent any events in the current window." />
        ) : (
          <ul>
            {events.map((evt, index) => {
              const Icon = eventIcon(evt.type);
              const status = STATUS_TEXT[evt.status];
              const last = index === events.length - 1;
              return (
                <li key={evt.id} className="relative pl-10">
                  {/* Timeline line between the icons. */}
                  {!last ? <span className="absolute left-[13px] top-8 h-[calc(100%-1.5rem)] w-px bg-border" aria-hidden /> : null}
                  <span className="absolute left-0 top-1 flex h-7 w-7 items-center justify-center rounded-full border bg-background">
                    <Icon
                      className={cn('h-3.5 w-3.5', evt.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}
                      aria-hidden
                    />
                  </span>
                  <details className="group pb-4">
                    <summary className="flex cursor-pointer list-none items-start justify-between gap-2 [&::-webkit-details-marker]:hidden">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">{humanizeWebhookType(evt.type)}</div>
                        {evt.relatedClientName ? (
                          <div className="text-xs text-muted-foreground">{evt.relatedClientName}</div>
                        ) : null}
                        <div className="mt-0.5 flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{formatTime(evt.receivedAt) || shortDay(evt.receivedAt)}</span>
                          <span className={cn('flex items-center gap-0.5 font-medium', status.className)}>
                            {evt.status === 'delivered' ? <Check className="h-3 w-3" aria-hidden /> : null}
                            {status.label}
                          </span>
                        </div>
                      </div>
                      <ChevronRight
                        className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
                        aria-hidden
                      />
                    </summary>
                    <div className="mt-2 space-y-1 rounded-md border bg-muted/30 p-2 text-xs">
                      <code className="break-all">{evt.type}</code>
                      <div className="text-muted-foreground">
                        Attempt {Math.max(1, evt.attemptCount)} · {shortDay(evt.receivedAt)}
                      </div>
                      {evt.message ? <div className="text-muted-foreground">{evt.message}</div> : null}
                      {evt.status === 'failed' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-1 h-7"
                          onClick={() => void handleRetry(evt)}
                          disabled={retrying}
                        >
                          <RefreshCcw className="h-3 w-3" />
                          Retry delivery
                        </Button>
                      ) : null}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
