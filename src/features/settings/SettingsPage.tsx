import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AddTenantDialog } from '@/features/settings/AddTenantDialog';
import {
  useGetDateTimeFormatQuery,
  useGetSystemSettingsQuery,
  useTriggerIntegrationSyncMutation,
  useUpdateDateTimeFormatMutation,
  useUpdateGeneralSettingsMutation,
} from '@/features/settings/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import {
  DATE_FORMAT_LABEL,
  TIME_FORMAT_LABEL,
  type DateFormat,
  type DateTimeFormatSettings,
  type GeneralSettings,
  type IntegrationHealth,
  type TimeFormat,
} from '@/types/domain';

const DATE_FORMATS: DateFormat[] = ['MM_DD_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD'];
const TIME_FORMATS: TimeFormat[] = ['H12', 'H24'];

// Display-only — the underlying status values stay as-is for comparisons
// (e.g. `i.status === 'healthy'`) above; only the rendered text changes.
const INTEGRATION_STATUS_LABEL: Record<IntegrationHealth['status'], string> = {
  healthy: 'Healthy',
  degraded: 'Degraded',
  down: 'Down',
};

export default function SettingsPage() {
  const dispatch = useAppDispatch();
  const settingsQ = useGetSystemSettingsQuery();
  const [triggerSync, { isLoading: isSyncing }] =
    useTriggerIntegrationSyncMutation();
  const [updateGeneral, { isLoading: isSavingGeneral }] =
    useUpdateGeneralSettingsMutation();
  const [addTenantOpen, setAddTenantOpen] = useState(false);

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

  const handleTriggerSync = async () => {
    try {
      await triggerSync().unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: 'Manual sync triggered — ATS and Funnel will refresh shortly.',
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Sync could not be triggered.',
        }),
      );
    }
  };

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
      <>
        <PageHeader
          title="System Settings"
          description="Platform configuration and integrations."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Settings' },
          ]}
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-52" />
          ))}
        </div>
      </>
    );
  }

  const s = settingsQ.data;

  return (
    <>
      <PageHeader
        title="System Settings"
        description="Platform configuration and integrations."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Settings' },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Azure AD */}
        <Card>
          <CardHeader>
            <CardTitle>Azure AD / SSO configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Registered Azure AD tenants for Microsoft SSO. Multiple tenants
              supported — each tenant maps to a separate Entra directory.
            </p>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tenant</TableHead>
                    <TableHead>Tenant ID</TableHead>
                    <TableHead>Domain</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {s.azureAdTenants.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium">{t.name}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {t.tenantId.slice(0, 8)}…
                      </TableCell>
                      <TableCell className="text-xs">{t.domain}</TableCell>
                      <TableCell className="text-center">
                        <Badge variant="success">Active</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            dispatch(
                              toastPushed({
                                variant: 'info',
                                message: `Config for ${t.name} opens in a future spec.`,
                              }),
                            )
                          }
                        >
                          Config
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Button onClick={() => setAddTenantOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Register AD tenant
            </Button>
          </CardContent>
        </Card>

        {/* Stripe */}
        <Card>
          <CardHeader>
            <CardTitle>Stripe configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <SettingRow label="Stripe mode">
              <Badge variant={s.stripe.mode === 'live' ? 'success' : 'warning'}>
                {s.stripe.mode === 'live' ? 'Live' : 'Test'}
              </Badge>
            </SettingRow>
            <SettingRow label="Publishable key">
              <code className="text-xs">{s.stripe.publishableKeyMasked}</code>
            </SettingRow>
            <SettingRow label="Secret key">
              <code className="text-xs">{s.stripe.secretKeyMasked}</code>
            </SettingRow>
            <SettingRow label="Webhook endpoint">
              <code className="text-xs">{s.stripe.webhookEndpoint}</code>
            </SettingRow>
            <SettingRow label="Last webhook">
              <Badge
                variant={
                  s.stripe.lastWebhookStatus === 'succeeded'
                    ? 'success'
                    : 'destructive'
                }
              >
                {s.stripe.lastWebhookStatus === 'succeeded' ? 'Succeeded' : 'Failed'} ·{' '}
                {formatDate(s.stripe.lastWebhookAt, 'MM-dd')}
              </Badge>
            </SettingRow>
            <Button
              variant="outline"
              className="mt-2"
              onClick={() =>
                dispatch(
                  toastPushed({
                    variant: 'info',
                    message: 'Key rotation is handled via Stripe dashboard.',
                  }),
                )
              }
            >
              Update Stripe keys
            </Button>
          </CardContent>
        </Card>

        {/* Email */}
        <Card>
          <CardHeader>
            <CardTitle>Email (notifications)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <SettingRow label="Provider">
              <span className="font-medium">{s.email.provider}</span>
            </SettingRow>
            <SettingRow label="From address">{s.email.fromAddress}</SettingRow>
            <SettingRow label="From name">{s.email.fromName}</SettingRow>
            <SettingRow label="API key">
              <code className="text-xs">{s.email.apiKeyMasked}</code>
            </SettingRow>
            <Button
              variant="outline"
              className="mt-2"
              onClick={() =>
                dispatch(
                  toastPushed({
                    variant: 'info',
                    message: 'Email provider settings saved.',
                  }),
                )
              }
            >
              Update email config
            </Button>
          </CardContent>
        </Card>

        {/* ATS / Funnel integration */}
        <Card>
          <CardHeader>
            <CardTitle>ATS & Funnel integration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>System</TableHead>
                    <TableHead>Endpoint</TableHead>
                    <TableHead>Last sync</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {s.integrations.map((i) => (
                    <TableRow key={i.system}>
                      <TableCell className="font-medium">{i.system}</TableCell>
                      <TableCell className="font-mono text-[11px]">
                        {i.endpoint}
                      </TableCell>
                      <TableCell className="text-xs">
                        {formatDate(i.lastSyncAt, 'MM-dd · HH:mm')}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant={
                            i.status === 'healthy' ? 'success' : 'destructive'
                          }
                        >
                          {INTEGRATION_STATUS_LABEL[i.status]}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Button
              variant="outline"
              onClick={handleTriggerSync}
              disabled={isSyncing}
            >
              {isSyncing ? 'Syncing…' : 'Trigger manual sync'}
            </Button>
          </CardContent>
        </Card>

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

      <AddTenantDialog open={addTenantOpen} onOpenChange={setAddTenantOpen} />
    </>
  );
}

function SettingRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between border-b py-2 last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{children}</span>
    </div>
  );
}
