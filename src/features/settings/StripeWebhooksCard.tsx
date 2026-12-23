import { Activity, AlertTriangle } from 'lucide-react';

import { EmptyValue } from '@/components/EmptyValue';
import { WebhookStatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  type StripeWebhookEndpoint,
  useGetStripeWebhookEndpointsQuery,
  useGetWebhookEventsQuery,
} from '@/features/billing/api';
import { CopyField, DetailsToggle, SettingsSectionCard } from '@/features/settings/SettingsLayout';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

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
  const allEnabled = endpoints.length > 0 && endpoints.every((e) => e.status === 'enabled');

  return (
    <SettingsSectionCard
      icon={Activity}
      title="Stripe webhooks"
      description="Delivery status and endpoint configuration, as set in Stripe."
      aside={
        endpointsQ.data ? (
          <Badge variant={allEnabled ? 'success' : 'warning'}>
            {allEnabled ? 'Enabled' : endpoints.length === 0 ? 'None set up' : 'Partly disabled'}
          </Badge>
        ) : null
      }
    >
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5',
          lastEvent?.status === 'delivered' && 'border-emerald-200 bg-emerald-50/60',
          lastEvent?.status === 'failed' && 'border-destructive/30 bg-destructive/5',
          !lastEvent && 'bg-muted/40',
        )}
      >
        <div className="min-w-0">
          <p className="text-sm font-medium">Latest delivery</p>
          {lastEvent ? <code className="text-xs">{lastEvent.type}</code> : null}
        </div>
        {lastEventQ.isLoading ? (
          <Skeleton className="h-5 w-48" />
        ) : lastEvent ? (
          <span className="flex flex-wrap items-center gap-2">
            <WebhookStatusBadge status={lastEvent.status} />
            <span className="text-xs text-muted-foreground">{formatDateTime(lastEvent.receivedAt)}</span>
          </span>
        ) : (
          <EmptyValue />
        )}
      </div>

      {endpointsQ.isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-md border p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-3 w-44" />
          </div>
        </div>
      ) : endpointsQ.isError ? (
        <p className="text-sm text-destructive">Could not load webhook destinations from Stripe.</p>
      ) : endpoints.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No webhook destinations are configured in Stripe — BM won&apos;t receive any Stripe changes.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {endpoints.map((endpoint) => (
            <WebhookEndpointBlock key={endpoint.id} endpoint={endpoint} />
          ))}
        </div>
      )}
    </SettingsSectionCard>
  );
}

function WebhookEndpointBlock({ endpoint }: { endpoint: StripeWebhookEndpoint }) {
  const subscribesToAll = endpoint.enabledEvents.includes('*');
  return (
    <div className="space-y-3 rounded-md border p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-semibold">{endpoint.description ?? endpoint.id}</span>
          {endpoint.isBmEndpoint ? <Badge variant="info">BM endpoint</Badge> : null}
        </div>
        <Badge variant={endpoint.status === 'enabled' ? 'success' : 'muted'}>
          {endpoint.status === 'enabled' ? 'Enabled' : 'Disabled'}
        </Badge>
      </div>

      <CopyField value={endpoint.url} label="webhook endpoint URL" />

      <p className="text-xs text-muted-foreground">
        API version <code className="text-foreground">{endpoint.apiVersion ?? 'Account default'}</code>
      </p>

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

      {subscribesToAll ? (
        <p className="border-t pt-3 text-sm font-medium">Listening to all events</p>
      ) : (
        <DetailsToggle summary={`View ${endpoint.enabledEvents.length} subscribed events`}>
          <div className="flex flex-wrap gap-1.5">
            {endpoint.enabledEvents.map((type) => (
              <code key={type} className="max-w-full break-all rounded border bg-muted/50 px-1.5 py-0.5 text-[11px]">
                {type}
              </code>
            ))}
          </div>
        </DetailsToggle>
      )}
    </div>
  );
}
