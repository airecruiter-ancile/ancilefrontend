import { Mail, Plus, Send, X } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/components/ui/badge';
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
import {
  type ErrorAlertLevel,
  type ErrorAlertSettings,
  useGetErrorAlertSettingsQuery,
  useSendTestErrorAlertMutation,
  useUpdateErrorAlertSettingsMutation,
} from '@/features/settings/api';
import { SettingRow } from '@/features/settings/IntegrationCards';
import { SettingsSectionCard } from '@/features/settings/SettingsLayout';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatDateTime } from '@/lib/format';

const LEVEL_LABEL: Record<ErrorAlertLevel, string> = {
  SERVER_ERRORS: 'Server errors only (recommended)',
  ALL_ERRORS: 'All errors, including refused requests',
};

const LEVEL_HINT: Record<ErrorAlertLevel, string> = {
  SERVER_ERRORS:
    'Failures on the server (5xx), failed background jobs, Stripe and ATS Funnl sync errors.',
  ALL_ERRORS:
    'Everything in the Error Log — also refused requests such as invalid input, expired sign-ins or missing permissions.',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Settings → Error Alert Emails. Every Error Log entry (at the chosen level)
 * is emailed to "To", copying "CC", with a plain-language explanation —
 * database / deployment / API / code — and the code line when there is one.
 * Repeats of the same error are grouped server-side.
 */
export function ErrorAlertsCard() {
  const q = useGetErrorAlertSettingsQuery();
  return (
    <SettingsSectionCard
      icon={Mail}
      title="Error alert emails"
      description="Choose which errors trigger an email and who receives it. Each email explains the problem in plain words (database, deployment, API or code) with the code line when there is one."
      aside={
        q.data ? (
          <Badge variant={q.data.enabled ? 'success' : 'muted'}>
            {q.data.enabled ? 'Alerts on' : 'Alerts off'}
          </Badge>
        ) : null
      }
    >
      {q.isLoading ? (
        <Can permission="settings:edit" fallback={<ReadOnlySkeleton />}>
          <FormSkeleton />
        </Can>
      ) : q.data ? (
        <Can permission="settings:edit" fallback={<ReadOnly settings={q.data} />}>
          {/* Keyed so a save (or someone else's) resets the form to what is stored. */}
          <ErrorAlertsForm key={q.data.updatedAt ?? 'never'} settings={q.data} />
        </Can>
      ) : (
        <p className="text-sm text-destructive">Could not load the error alert settings.</p>
      )}
    </SettingsSectionCard>
  );
}

/** The read-only rows' frame while the settings load. */
function ReadOnlySkeleton() {
  return (
    <div>
      {['Status', 'Which errors', 'To', 'CC'].map((label) => (
        <SettingRow key={label} label={label}>
          <Skeleton className="ml-auto h-4 w-28" />
        </SettingRow>
      ))}
      <Skeleton className="mt-3 h-3 w-48" />
    </div>
  );
}

/** The form's frame while the settings load — its fields and buttons, disabled. */
function FormSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 rounded-md border p-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">Send error alert emails</p>
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        <Switch disabled aria-label="Send error alert emails" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Which errors</Label>
          <Input disabled />
        </div>
        <div className="space-y-1.5">
          <Label>To</Label>
          <Input disabled />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>CC</Label>
        <div className="flex max-w-md gap-2">
          <Input disabled className="min-w-0" />
          <Button type="button" variant="outline" disabled>
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Skeleton className="h-3 w-48" />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled>
            <Send className="h-4 w-4" aria-hidden />
            Send test email
          </Button>
          <Button type="button" disabled>
            Save changes
          </Button>
        </div>
      </div>
    </div>
  );
}

function LastChanged({ settings }: { settings: ErrorAlertSettings }) {
  if (!settings.updatedAt) {
    return <span>Default recipients — not changed yet.</span>;
  }
  return (
    <span>
      Last changed {formatDateTime(settings.updatedAt, { short: true })}
      {settings.updatedBy ? ` by ${settings.updatedBy}` : ''}.
    </span>
  );
}

function ReadOnly({ settings }: { settings: ErrorAlertSettings }) {
  return (
    <div>
      <SettingRow label="Status">
        {settings.enabled ? <Badge variant="success">On</Badge> : <Badge variant="muted">Off</Badge>}
      </SettingRow>
      <SettingRow label="Which errors">{LEVEL_LABEL[settings.level]}</SettingRow>
      <SettingRow label="To">{settings.to}</SettingRow>
      <SettingRow label="CC">{settings.cc.length > 0 ? settings.cc.join(', ') : '—'}</SettingRow>
      <p className="pt-2 text-xs text-muted-foreground">
        <LastChanged settings={settings} />
      </p>
    </div>
  );
}

function ErrorAlertsForm({ settings }: { settings: ErrorAlertSettings }) {
  const dispatch = useAppDispatch();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [level, setLevel] = useState<ErrorAlertLevel>(settings.level);
  const [to, setTo] = useState(settings.to);
  const [cc, setCc] = useState<string[]>(settings.cc);
  const [newCc, setNewCc] = useState('');
  const [ccError, setCcError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [update, { isLoading: saving }] = useUpdateErrorAlertSettingsMutation();
  const [sendTest, { isLoading: testing }] = useSendTestErrorAlertMutation();

  const toValid = EMAIL.test(to.trim());
  const dirty =
    enabled !== settings.enabled ||
    level !== settings.level ||
    to.trim().toLowerCase() !== settings.to.toLowerCase() ||
    cc.join(',') !== settings.cc.join(',');

  const save = async (next: { enabled: boolean }) => {
    setError(null);
    try {
      await update({ enabled: next.enabled, level, to: to.trim().toLowerCase(), cc }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: next.enabled ? 'Error alert emails saved.' : 'Error alert emails turned off.',
        }),
      );
    } catch (err) {
      setError(parseApiError(err, 'Error alert settings could not be saved.').message);
    }
  };

  // The switch applies at once — the other fields wait for "Save changes".
  const toggle = (value: boolean) => {
    setEnabled(value);
    if (toValid) {
      void save({ enabled: value });
    }
  };

  const addCc = () => {
    const address = newCc.trim().toLowerCase();
    if (!address) {
      return;
    }
    if (!EMAIL.test(address)) {
      setCcError('Enter a valid email address.');
      return;
    }
    if (address === to.trim().toLowerCase() || cc.includes(address)) {
      setCcError('This address already gets the email.');
      return;
    }
    setCc([...cc, address]);
    setNewCc('');
    setCcError(null);
  };

  const onCcKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addCc();
    }
  };

  const runTest = async () => {
    try {
      const result = await sendTest().unwrap();
      const count = 1 + result.cc.length;
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Test email sent to ${count} address${count === 1 ? '' : 'es'}.`,
        }),
      );
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: parseApiError(err, 'The test email could not be sent.').message,
        }),
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4 rounded-md border p-3">
        <div className="min-w-0">
          <Label htmlFor="ea-enabled" className="text-sm font-medium">
            Send error alert emails
          </Label>
          <p className="text-xs text-muted-foreground">
            {enabled
              ? 'On — an email goes out for each new error. Repeats of the same error are grouped into one email every 15 minutes.'
              : 'Off — errors are still recorded in the Error Log, but no emails are sent.'}
          </p>
        </div>
        <Switch
          id="ea-enabled"
          checked={enabled}
          disabled={saving || !toValid}
          onCheckedChange={toggle}
          aria-label="Send error alert emails"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ea-level">Which errors</Label>
          <Select value={level} onValueChange={(v) => setLevel(v as ErrorAlertLevel)}>
            <SelectTrigger id="ea-level">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(LEVEL_LABEL) as ErrorAlertLevel[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {LEVEL_LABEL[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{LEVEL_HINT[level]}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ea-to">To</Label>
          <Input
            id="ea-to"
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="name@company.com"
            aria-invalid={!toValid}
          />
          {!toValid ? (
            <p className="text-xs text-destructive">Enter a valid email address.</p>
          ) : (
            <p className="text-xs text-muted-foreground">The main person responsible for errors.</p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="ea-cc">CC</Label>
        <div className="flex flex-wrap gap-2">
          {cc.length === 0 ? (
            <span className="text-xs text-muted-foreground">No one copied.</span>
          ) : (
            cc.map((address) => (
              <span
                key={address}
                className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-xs"
              >
                <span className="truncate" title={address}>
                  {address}
                </span>
                <button
                  type="button"
                  onClick={() => setCc(cc.filter((a) => a !== address))}
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  aria-label={`Remove ${address} from CC`}
                >
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </span>
            ))
          )}
        </div>
        <div className="flex max-w-md gap-2">
          <Input
            id="ea-cc"
            type="email"
            value={newCc}
            onChange={(e) => {
              setNewCc(e.target.value);
              setCcError(null);
            }}
            onKeyDown={onCcKey}
            placeholder="Add an address and press Enter"
            className="min-w-0"
          />
          <Button type="button" variant="outline" onClick={addCc} disabled={!newCc.trim()}>
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Button>
        </div>
        {ccError ? <p className="text-xs text-destructive">{ccError}</p> : null}
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          <LastChanged settings={settings} />
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void runTest()}
            disabled={testing || dirty}
            title={dirty ? 'Save your changes first — the test goes to the saved addresses.' : undefined}
          >
            <Send className="h-4 w-4" aria-hidden />
            {testing ? 'Sending…' : 'Send test email'}
          </Button>
          <Button
            type="button"
            onClick={() => void save({ enabled })}
            disabled={!dirty || !toValid || saving}
          >
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </div>
    </div>
  );
}
