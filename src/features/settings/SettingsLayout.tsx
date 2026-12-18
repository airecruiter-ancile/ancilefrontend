import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { WebhookStatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGetWebhookEventsQuery } from '@/features/billing/api';
import { useGetAzureAdConfigQuery, useGetStripeSettingsQuery } from '@/features/settings/api';
import { SETTINGS_TAB_META, SETTINGS_TABS, type SettingsTab } from '@/features/settings/settingsTabs';
import { cn } from '@/lib/utils';

/**
 * The Settings page's building blocks (2026-12-18 redesign): section cards
 * with an icon header, copyable values, folding details, the status strip
 * and the tab bar.
 */

const TAB_ICON: Record<SettingsTab, LucideIcon> = {
  integrations: ShieldCheck,
  webhooks: Activity,
  notifications: Mail,
  general: SlidersHorizontal,
};

/** A settings card: icon tile, title, one-line description, an action or a status on the right. */
export function SettingsSectionCard({
  icon: Icon,
  title,
  description,
  aside,
  className,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-muted/50">
            <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-tight">{title}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        {aside}
      </div>
      <div className="flex-1 space-y-4 px-5 pb-5">{children}</div>
    </Card>
  );
}

/** A value shown in a monospace box with a copy button. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 py-1.5 pl-3 pr-1.5">
      <code className="min-w-0 flex-1 break-all font-mono text-xs">{value}</code>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7 shrink-0"
        aria-label={copied ? 'Copied' : `Copy ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => setCopied(true));
        }}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden />
        )}
      </Button>
    </div>
  );
}

/** Folded-away detail, opened on click. */
export function DetailsToggle({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group border-t pt-3">
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
        {summary}
        <ChevronDown
          className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

/** Sign-on, the Stripe environment and the latest webhook at a glance; each opens its tab. */
export function SettingsStatusStrip({ onSelect }: { onSelect: (tab: SettingsTab) => void }) {
  const azure = useGetAzureAdConfigQuery();
  const stripe = useGetStripeSettingsQuery();
  const lastEvent = useGetWebhookEventsQuery({ limit: 1 });

  const ssoConnected = Boolean(
    azure.data && azure.data.tenantId && azure.data.clientId && azure.data.clientSecretConfigured,
  );
  const latest = lastEvent.data?.[0];

  const items: { label: string; icon: LucideIcon; tab: SettingsTab; status: ReactNode }[] = [
    {
      label: 'Single sign-on',
      icon: ShieldCheck,
      tab: 'integrations',
      status: azure.data ? (
        <Badge variant={ssoConnected ? 'success' : 'destructive'}>
          {ssoConnected ? 'Connected' : 'Not configured'}
        </Badge>
      ) : null,
    },
    {
      label: 'Stripe environment',
      icon: CreditCard,
      tab: 'integrations',
      status: stripe.data ? (
        <Badge variant={stripe.data.mode === 'live' ? 'success' : 'warning'}>
          {stripe.data.mode === 'live' ? 'Live mode' : 'Test mode'}
        </Badge>
      ) : null,
    },
    {
      label: 'Latest webhook',
      icon: Activity,
      tab: 'webhooks',
      status: latest ? (
        <WebhookStatusBadge status={latest.status} />
      ) : lastEvent.data ? (
        <Badge variant="muted">None yet</Badge>
      ) : null,
    },
  ];

  return (
    <Card className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {items.map(({ label, icon: Icon, tab, status }) => (
        <button
          key={label}
          type="button"
          onClick={() => onSelect(tab)}
          className="flex items-center justify-between gap-2 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50"
        >
          <span className="flex items-center gap-2 font-medium">
            <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
            {label}
          </span>
          {status}
        </button>
      ))}
    </Card>
  );
}

/** The four settings tabs, each with a one-line description. */
export function SettingsTabs({
  value,
  onChange,
}: {
  value: SettingsTab;
  onChange: (tab: SettingsTab) => void;
}) {
  return (
    <Card className="p-1.5">
      <div role="tablist" aria-label="Settings sections" className="grid grid-cols-2 gap-1 lg:grid-cols-4">
        {SETTINGS_TABS.map((tab) => {
          const Icon = TAB_ICON[tab];
          const selected = tab === value;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`settings-tab-${tab}`}
              aria-selected={selected}
              aria-controls={`settings-panel-${tab}`}
              onClick={() => onChange(tab)}
              className={cn(
                'flex items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors',
                selected
                  ? 'border-primary/30 bg-primary/5'
                  : 'border-transparent hover:bg-muted/60',
              )}
            >
              <Icon
                className={cn('mt-0.5 h-4 w-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
                aria-hidden
              />
              <span className="min-w-0">
                <span className={cn('block text-sm font-semibold', selected && 'text-primary')}>
                  {SETTINGS_TAB_META[tab].title}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {SETTINGS_TAB_META[tab].description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
