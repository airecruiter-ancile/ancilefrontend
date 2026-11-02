import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  AtsFunnelCard,
  AzureAdCard,
  EmailCard,
  StripeConfigCard,
} from '@/features/settings/IntegrationCards';
import { StripeWebhooksCard } from '@/features/settings/StripeWebhooksCard';
import {
  useGetDateTimeFormatQuery,
  useGetSystemSettingsQuery,
  useUpdateDateTimeFormatMutation,
  useUpdateGeneralSettingsMutation,
} from '@/features/settings/api';
import { toastPushed } from '@/features/ui/toastSlice';
import {
  DATE_FORMAT_LABEL,
  TIME_FORMAT_LABEL,
  type DateFormat,
  type DateTimeFormatSettings,
  type GeneralSettings,
  type TimeFormat,
} from '@/types/domain';

const DATE_FORMATS: DateFormat[] = ['MM_DD_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD'];
const TIME_FORMATS: TimeFormat[] = ['H12', 'H24'];

export default function SettingsPage() {
  const dispatch = useAppDispatch();
  const settingsQ = useGetSystemSettingsQuery();
  const [updateGeneral, { isLoading: isSavingGeneral }] =
    useUpdateGeneralSettingsMutation();

  const [general, setGeneral] = useState<GeneralSettings | null>(null);
  useEffect(() => {
    if (settingsQ.data && !general) setGeneral(settingsQ.data.general);
  }, [settingsQ.data, general]);

  // Real backend (ancilebackend/src/modules/settings) — separate query/
  // mutation pair and its own local state from `general` above, since it's
  // not part of the still-mocked SystemSettings doc. Own Save action rather
  // than folding into handleSaveGeneral, so a failure here can't be
  // confused with a failure saving the (unrelated) general settings fields.
  const dateTimeFormatQ = useGetDateTimeFormatQuery();
  const [updateDateTimeFormat, { isLoading: isSavingDateTimeFormat }] =
    useUpdateDateTimeFormatMutation();
  const [dateTimeFormat, setDateTimeFormat] = useState<DateTimeFormatSettings | null>(null);
  useEffect(() => {
    if (dateTimeFormatQ.data && !dateTimeFormat) setDateTimeFormat(dateTimeFormatQ.data);
  }, [dateTimeFormatQ.data, dateTimeFormat]);

  const handleSaveGeneral = async () => {
    if (!general) return;
    try {
      await updateGeneral(general).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: 'General settings saved.',
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Settings could not be saved.',
        }),
      );
    }
  };

  const handleSaveDateTimeFormat = async () => {
    if (!dateTimeFormat) return;
    try {
      // The backend's ValidationPipe is whitelist:true/forbidNonWhitelisted:true
      // — UpdateSettingsDto only declares dateFormat/timeFormat, so sending
      // `dateTimeFormat` as-is (which also carries id/createdAt/updatedAt from
      // the GET response) is rejected with a 400. Only forward the two real
      // fields.
      await updateDateTimeFormat({
        dateFormat: dateTimeFormat.dateFormat,
        timeFormat: dateTimeFormat.timeFormat,
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: 'Date/Time format saved — applies across the app immediately.',
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Date/Time format could not be saved.',
        }),
      );
    }
  };

  if (settingsQ.isLoading || !settingsQ.data) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader
          title="System Settings"
          description="Platform configuration and integrations."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Settings' },
          ]}
        />
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-52" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const s = settingsQ.data;

  return (
    // Header stays put; only the settings cards below scroll (fills
    // <main>'s height, same layout as SubscriptionsListPage).
    <div className="flex h-full flex-col">
      <PageHeader
        title="System Settings"
        description="Platform configuration and integrations."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Settings' },
        ]}
      />

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Integration cards — values in use, each with Add/Update (settings:edit) */}
        <AzureAdCard />
        <StripeConfigCard />

        {/* Stripe webhooks — full width, live from Stripe */}
        <StripeWebhooksCard />

        <EmailCard />
        <AtsFunnelCard />

        {/* General */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>General settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Default currency</Label>
                <Input value={s.general.defaultCurrency} readOnly />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="abandoned-hours">
                  Abandoned onboarding alert (hours)
                </Label>
                <Input
                  id="abandoned-hours"
                  type="number"
                  min={1}
                  value={general?.abandonedOnboardingAlertHours ?? ''}
                  onChange={(e) =>
                    setGeneral((g) =>
                      g
                        ? {
                            ...g,
                            abandonedOnboardingAlertHours: Number(e.target.value),
                          }
                        : g,
                    )
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="audit-years">Audit log retention (years)</Label>
                <Input
                  id="audit-years"
                  type="number"
                  min={1}
                  value={general?.auditLogRetentionYears ?? ''}
                  onChange={(e) =>
                    setGeneral((g) =>
                      g
                        ? {
                            ...g,
                            auditLogRetentionYears: Number(e.target.value),
                          }
                        : g,
                    )
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="usage-threshold">Usage alert threshold (%)</Label>
                <Input
                  id="usage-threshold"
                  type="number"
                  min={1}
                  max={100}
                  value={general?.usageAlertThresholdPct ?? ''}
                  onChange={(e) =>
                    setGeneral((g) =>
                      g
                        ? { ...g, usageAlertThresholdPct: Number(e.target.value) }
                        : g,
                    )
                  }
                />
              </div>
            </div>
            <Button onClick={handleSaveGeneral} disabled={isSavingGeneral}>
              {isSavingGeneral ? 'Saving…' : 'Save settings'}
            </Button>

            <div className="border-t pt-4">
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
                      <SelectValue placeholder="Select a date format…" />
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
                      <SelectValue placeholder="Select a time format…" />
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
              <p className="mt-2 text-xs text-muted-foreground">
                Controls how every date is displayed across the app (e.g. Created
                on/Updated on columns).
              </p>
              <Button
                className="mt-4"
                onClick={handleSaveDateTimeFormat}
                disabled={isSavingDateTimeFormat || !dateTimeFormat}
              >
                {isSavingDateTimeFormat ? 'Saving…' : 'Save date/time format'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
      </div>

    </div>
  );
}
