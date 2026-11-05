import { AlertTriangle } from 'lucide-react';

import { EmptyValue } from '@/components/EmptyValue';
import { WebhookStatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  type StripeWebhookEndpoint,
  useGetStripeWebhookEndpointsQuery,
  useGetWebhookEventsQuery,
} from '@/features/billing/api';
import { formatDate } from '@/lib/format';

/**
 * Settings' "Stripe webhooks" block — the webhook destinations exactly as
 * configured in Stripe (URL, status, API version, every subscribed event),
 * BM's own one first, plus the last event BM actually received.
 */
export function StripeWebhooksCard() {
  const endpointsQ = useGetStripeWebhookEndpointsQuery();
  const lastEventQ = useGetWebhookEventsQuery({ limit: 1 });
  const lastEvent = lastEventQ.data?.[0];

  const endpoints = [...(endpointsQ.data ?? [])].sort(
    (a, b) => Number(b.isBmEndpoint) - Number(a.isBmEndpoint),
  );

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Stripe webhooks</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2">
          <span className="text-xs text-muted-foreground">Last event received by BM</span>
          {lastEventQ.isLoading ? (
            <Skeleton className="h-5 w-48" />
          ) : lastEvent ? (
            <span className="flex flex-wrap items-center gap-2">
              <code className="text-xs">{lastEvent.type}</code>
              <WebhookStatusBadge status={lastEvent.status} />
              <span className="text-xs text-muted-foreground">
                {formatDate(lastEvent.receivedAt, 'MM-dd-yyyy · h:mm a')}
              </span>
            </span>
          ) : (
            <EmptyValue />
          )}
        </div>

        {endpointsQ.isLoading ? (
          <Skeleton className="h-40" />
        ) : endpointsQ.isError ? (
          <p className="text-sm text-destructive">Could not load webhook destinations from Stripe.</p>
        ) : endpoints.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No webhook destinations are configured in Stripe — BM won't receive any Stripe changes.
          </p>
        ) : (
          endpoints.map((endpoint) => <WebhookEndpointBlock key={endpoint.id} endpoint={endpoint} />)
        )}
      </CardContent>
    </Card>
  );
}

function WebhookEndpointBlock({ endpoint }: { endpoint: StripeWebhookEndpoint }) {
  const subscribesToAll = endpoint.enabledEvents.includes('*');
  return (
    <div className="space-y-3 rounded-md border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{endpoint.description ?? endpoint.id}</span>
            {endpoint.isBmEndpoint ? <Badge variant="info">BM endpoint</Badge> : null}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-muted-foreground">Webhook endpoint:</span>
            <code className="break-all text-foreground">{endpoint.url}</code>
          </div>
        </div>
        <Badge variant={endpoint.status === 'enabled' ? 'success' : 'muted'}>
          {endpoint.status === 'enabled' ? 'Enabled' : 'Disabled'}
        </Badge>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <span>
          API version: <code className="text-foreground">{endpoint.apiVersion ?? 'Account default'}</code>
        </span>
        <span>
          Listening to:{' '}
          <span className="text-foreground">
            {subscribesToAll ? 'All events' : `${endpoint.enabledEvents.length} events`}
          </span>
        </span>
      </div>

      {endpoint.isBmEndpoint && endpoint.missingHandledEvents.length > 0 ? (
        <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium">
              {endpoint.missingHandledEvents.length === 1 ? '1 event' : `${endpoint.missingHandledEvents.length} events`}{' '}
              BM needs {endpoint.missingHandledEvents.length === 1 ? 'is' : 'are'} not selected on this destination
            </p>
            <p>
              Until {endpoint.missingHandledEvents.length === 1 ? 'it is' : 'they are'} added, BM won&apos;t hear about
              these changes from Stripe. In Stripe → Workbench → Webhooks → this destination → Edit destination, add:
            </p>
            {/* Wrapping chips — back-to-back inline codes with no space
                between them read as one unbreakable word and ran off the card. */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {endpoint.missingHandledEvents.map((type) => (
                <code key={type} className="max-w-full break-all rounded bg-amber-100 px-1.5 py-0.5">
                  {type}
                </code>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {!subscribesToAll ? (
        <div className="flex flex-wrap gap-1.5">
          {endpoint.enabledEvents.map((type) => (
            <code key={type} className="max-w-full break-all rounded border bg-muted/50 px-1.5 py-0.5 text-[11px]">
              {type}
            </code>
          ))}
        </div>
      ) : null}
    </div>
  );
}
