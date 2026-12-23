import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Can } from '@/features/auth/Can';
import { ErrorAlertsCard } from '@/features/settings/ErrorAlertsCard';
import {
  AtsFunnelCard,
  AzureAdCard,
  EmailCard,
  StripeConfigCard,
} from '@/features/settings/IntegrationCards';
import {
  SettingsSectionCard,
  SettingsStatusStrip,
  SettingsTabs,
} from '@/features/settings/SettingsLayout';
import { isSettingsTab, type SettingsTab } from '@/features/settings/settingsTabs';
import { StripeWebhooksCard } from '@/features/settings/StripeWebhooksCard';
import {
  useGetDateTimeFormatQuery,
  useGetDisplaySettingsQuery,
  useGetGeneralSettingsQuery,
  useUpdateDateTimeFormatMutation,
  useUpdateGeneralSettingsMutation,
  useUpdateQueueLogVisibilityMutation,
} from '@/features/settings/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDateTimeAs } from '@/lib/format';
import { hasChanges } from '@/lib/formChanges';
import {
  DATE_FORMAT_LABEL,
  TIME_FORMAT_LABEL,
  type DateFormat,
  type DateTimeFormatSettings,
  type GeneralSettings,
  type TimeFormat,
} from '@/types/domain';

const DATE_FORMATS: DateFormat[] = ['MM_DD_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD'];
const TIME_FORMATS: TimeFormat[] = ['H12', 'H24', 'OFF'];

/**
 * System Settings (2026-12-18 layout): a status strip, then four tabs —
 * Integrations (SSO, Stripe, SMTP, ATS & Funnel), Webhooks, Notifications
 * (error alert emails) and General. The open tab is kept in the URL
 * (`?tab=`), so it can be linked to and survives a reload.
 */
export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const tab: SettingsTab = isSettingsTab(requested) ? requested : 'integrations';
  const selectTab = (next: SettingsTab) => {
    setSearchParams(
      (params) => {
        const updated = new URLSearchParams(params);
        if (next === 'integrations') updated.delete('tab');
        else updated.set('tab', next);
        return updated;
      },
      { replace: true },
    );
  };

  return (
    // Header stays put; only the settings below scroll (fills <main>'s
    // height, same layout as SubscriptionsListPage).
    <div className="flex h-full flex-col [@media(max-height:600px)]:h-auto">
      <PageHeader
        title="System Settings"
        description="Single sign-on, payments, webhooks, alerts and workspace defaults."
        breadcrumbs={[{ label: 'Dashboard', href: '/' }, { label: 'Settings' }]}
      />

      {/* The status strip and tabs stay put with the header; only the open
          tab's cards scroll. */}
      <div className="mb-4 shrink-0 space-y-4">
        <SettingsStatusStrip onSelect={selectTab} />
        <SettingsTabs value={tab} onChange={selectTab} />
      </div>

      <div className="scrollbar-hide -mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1 [@media(max-height:600px)]:overflow-visible">
        <TabPanel tab="integrations" current={tab}>
          {/* items-start: each card keeps its own height — opening one card's
              folded details mustn't stretch the card beside it. */}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <AzureAdCard />
            <StripeConfigCard />
            <EmailCard />
            <AtsFunnelCard />
          </div>
        </TabPanel>
        <TabPanel tab="webhooks" current={tab}>
          <StripeWebhooksCard />
        </TabPanel>
        <TabPanel tab="notifications" current={tab}>
          <ErrorAlertsCard />
        </TabPanel>
        <TabPanel tab="general" current={tab}>
          <GeneralSettingsCard />
        </TabPanel>
      </div>
    </div>
  );
}

/** Only the open tab is rendered — its cards load their data when opened. */
function TabPanel({
  tab,
  current,
  children,
}: {
  tab: SettingsTab;
  current: SettingsTab;
  children: ReactNode;
}) {
  if (tab !== current) return null;
  return (
    <div role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`}>
      {children}
    </div>
  );
}

function GeneralSettingsCard() {
  const dispatch = useAppDispatch();
  const generalQ = useGetGeneralSettingsQuery();
  const [updateGeneral, { isLoading: isSavingGeneral }] = useUpdateGeneralSettingsMutation();
  const [general, setGeneral] = useState<GeneralSettings | null>(null);
  useEffect(() => {
    if (generalQ.data && !general) setGeneral(generalQ.data);
  }, [generalQ.data, general]);

  // Same settings row as `general`, but its own endpoint.
  const dateTimeFormatQ = useGetDateTimeFormatQuery();
  const [updateDateTimeFormat, { isLoading: isSavingDateTimeFormat }] =
    useUpdateDateTimeFormatMutation();
  const [dateTimeFormat, setDateTimeFormat] = useState<DateTimeFormatSettings | null>(null);
  useEffect(() => {
    if (dateTimeFormatQ.data && !dateTimeFormat) setDateTimeFormat(dateTimeFormatQ.data);
  }, [dateTimeFormatQ.data, dateTimeFormat]);

  // Saves on toggle — one switch, nothing to submit.
  const displayQ = useGetDisplaySettingsQuery();
  const [updateQueueLogVisibility, { isLoading: isSavingQueueLog }] =
    useUpdateQueueLogVisibilityMutation();

  const generalChanged = general !== null && hasChanges(generalQ.data, general);
  const formatChanged = dateTimeFormat !== null && hasChanges(dateTimeFormatQ.data, dateTimeFormat);
  const saving = isSavingGeneral || isSavingDateTimeFormat;
  const preview = useMemo(
    () =>
      dateTimeFormat
        ? formatDateTimeAs(new Date(), dateTimeFormat.dateFormat, dateTimeFormat.timeFormat)
        : null,
    [dateTimeFormat],
  );

  const handleQueueLogToggle = async (show: boolean) => {
    try {
      await updateQueueLogVisibility(show).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: show ? 'Queue Log is now shown.' : 'Queue Log is now hidden.',
        }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Queue Log setting could not be saved.' }));
    }
  };

  /** Saves whichever of the two parts changed. */
  const handleSave = async () => {
    try {
      if (generalChanged && general) {
        await updateGeneral(general).unwrap();
      }
      if (formatChanged && dateTimeFormat) {
        // The API only takes these two fields (the GET also carries
        // id / createdAt / updatedAt, which it would reject).
        await updateDateTimeFormat({
          dateFormat: dateTimeFormat.dateFormat,
          timeFormat: dateTimeFormat.timeFormat,
        }).unwrap();
      }
      dispatch(
        toastPushed({
          variant: 'success',
          message: formatChanged
            ? 'General settings saved — the date/time format applies across the app at once.'
            : 'General settings saved.',
        }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Settings could not be saved.' }));
    }
  };

  const setNumber = (key: 'abandonedOnboardingAlertHours' | 'auditLogRetentionYears' | 'usageAlertThresholdPct') =>
    (value: string) => setGeneral((g) => (g ? { ...g, [key]: Number(value) } : g));

  return (
    <SettingsSectionCard
      icon={SlidersHorizontal}
      title="General settings"
      description="Operational defaults, date formats and staff visibility."
    >
      <section className="space-y-3 rounded-md border p-4">
        <h3 className="text-sm font-semibold">Workspace defaults</h3>
        {!general ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              'Default currency',
              'Abandoned onboarding alert (hours)',
              'Audit log retention (years)',
              'Usage alert threshold (%)',
            ].map((label) => (
              <div key={label} className="space-y-1.5">
                <Label>{label}</Label>
                <Input disabled />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="default-currency">Default currency</Label>
              <Input id="default-currency" value={general.defaultCurrency} readOnly />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="abandoned-hours">Abandoned onboarding alert (hours)</Label>
              <Input
                id="abandoned-hours"
                type="number"
                min={1}
                value={general.abandonedOnboardingAlertHours ?? ''}
                onChange={(e) => setNumber('abandonedOnboardingAlertHours')(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="audit-years">Audit log retention (years)</Label>
              <Input
                id="audit-years"
                type="number"
                min={1}
                value={general.auditLogRetentionYears ?? ''}
                onChange={(e) => setNumber('auditLogRetentionYears')(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usage-threshold">Usage alert threshold (%)</Label>
              <Input
                id="usage-threshold"
                type="number"
                min={1}
                max={100}
                value={general.usageAlertThresholdPct ?? ''}
                onChange={(e) => setNumber('usageAlertThresholdPct')(e.target.value)}
              />
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-md border p-4">
        <h3 className="text-sm font-semibold">Date &amp; time display</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="date-format">Date format</Label>
            <Select
              value={dateTimeFormat?.dateFormat}
              onValueChange={(value: DateFormat) =>
                setDateTimeFormat((d) => (d ? { ...d, dateFormat: value } : d))
              }
            >
              <SelectTrigger id="date-format">
                <SelectValue placeholder="Select a date format" />
              </SelectTrigger>
              <SelectContent>
                {DATE_FORMATS.map((f) => (
                  <SelectItem key={f} value={f}>
                    {DATE_FORMAT_LABEL[f]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="time-format">Time format</Label>
            <Select
              value={dateTimeFormat?.timeFormat}
              onValueChange={(value: TimeFormat) =>
                setDateTimeFormat((d) => (d ? { ...d, timeFormat: value } : d))
              }
            >
              <SelectTrigger id="time-format">
                <SelectValue placeholder="Select a time format" />
              </SelectTrigger>
              <SelectContent>
                {TIME_FORMATS.map((f) => (
                  <SelectItem key={f} value={f}>
                    {TIME_FORMAT_LABEL[f]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {preview ? (
            <>
              Preview: <span className="font-medium text-foreground">{preview}</span> ·{' '}
            </>
          ) : null}
          Used for every date and time across the app. Time format Off shows dates only.
        </p>
      </section>

      <section className="flex items-start justify-between gap-4 rounded-md border bg-muted/30 p-4">
        <div className="space-y-0.5">
          <Label htmlFor="show-queue-log">Show Queue Log</Label>
          <p className="text-xs text-muted-foreground">
            Shows the Queue Log page in the sidebar for every staff member. When off, it&apos;s hidden
            and its address leads back to the dashboard. Saves at once.
          </p>
        </div>
        {displayQ.data ? (
          <Can permission="settings:edit" fallback={<Switch id="show-queue-log" checked={displayQ.data.showQueueLog} disabled />}>
            <Switch
              id="show-queue-log"
              checked={displayQ.data.showQueueLog}
              disabled={isSavingQueueLog}
              onCheckedChange={handleQueueLogToggle}
            />
          </Can>
        ) : (
          <Skeleton className="h-6 w-11 rounded-full" />
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <span className="text-xs text-muted-foreground">
          {generalChanged || formatChanged ? 'Unsaved changes' : 'No unsaved changes'}
        </span>
        <Can permission="settings:edit">
          <Button onClick={() => void handleSave()} disabled={saving || !(generalChanged || formatChanged)}>
            {saving ? 'Saving…' : 'Save general settings'}
          </Button>
        </Can>
      </div>
    </SettingsSectionCard>
  );
}
