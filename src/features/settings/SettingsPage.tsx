import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  useGetSystemSettingsQuery,
  useTriggerIntegrationSyncMutation,
  useUpdateGeneralSettingsMutation,
} from '@/features/settings/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { GeneralSettings } from '@/types/domain';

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
              <Plus className="mr-2 h-4 w-4" aria-hidden />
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
                {s.stripe.mode}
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
                {s.stripe.lastWebhookStatus} ·{' '}
                {formatDate(s.stripe.lastWebhookAt, 'dd MMM')}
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
                        {formatDate(i.lastSyncAt, 'dd MMM · HH:mm')}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant={
                            i.status === 'healthy' ? 'success' : 'destructive'
                          }
                        >
                          {i.status}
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
