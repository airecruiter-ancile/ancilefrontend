import { AlertTriangle, CreditCard, Mail, Pencil, RefreshCw, ShieldCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Can } from '@/features/auth/Can';
import {
  type AtsFunnelSettingsView,
  type AzureAdConfig,
  type EmailConfig,
  type IntegrationGroup,
  type IntegrationSource,
  type StripeProfileView,
  useGetAtsFunnelSettingsQuery,
  useGetAzureAdConfigQuery,
  useGetEmailConfigQuery,
  useGetStripeSettingsQuery,
  useResetIntegrationSettingsMutation,
  useUpdateAtsFunnelSettingsMutation,
  useUpdateAzureAdSettingsMutation,
  useUpdateEmailSettingsMutation,
  useSwitchStripeModeMutation,
  useUpdateStripeSettingsMutation,
} from '@/features/settings/api';
import { CopyField, DetailsToggle, SettingsSectionCard } from '@/features/settings/SettingsLayout';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatDateTime } from '@/lib/format';
import { hasChanges } from '@/lib/formChanges';

/**
 * Settings' integration cards. Each shows the values in use and has an
 * Add/Update button (settings:edit) opening an edit dialog. Saving is tested
 * against the real service server-side and only stored if it works; saved
 * values override the server .env file immediately. Secrets are write-only:
 * leaving a secret field empty keeps the current one.
 */

const MASKED = '••••••••••';

export function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-2 last:border-0">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm">{children}</span>
    </div>
  );
}

/** Rows with their labels and placeholder values — a card's frame while it loads. */
function SettingRowsSkeleton({ labels }: { labels: string[] }) {
  return (
    <div>
      {labels.map((label) => (
        <SettingRow key={label} label={label}>
          <Skeleton className="ml-auto h-4 w-28" />
        </SettingRow>
      ))}
    </div>
  );
}

/** A labelled copy field's place while it loads. */
function CopyFieldSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

/** A card's edit action (settings:edit only). */
function EditAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Can permission="settings:edit">
      <Button size="sm" variant="outline" onClick={onClick}>
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        {label}
      </Button>
    </Can>
  );
}

function ConfiguredBadge({ configured }: { configured: boolean }) {
  return (
    <Badge variant={configured ? 'success' : 'muted'}>{configured ? 'Configured' : 'Not configured'}</Badge>
  );
}

function SourceNote({ source, updatedAt }: IntegrationSource) {
  return (
    <p className="text-xs text-muted-foreground">
      {source === 'settings'
        ? `Saved in Settings${updatedAt ? ` · ${formatDateTime(updatedAt)}` : ''} — stored in the database.`
        : 'Stored in the database (copied from the server environment file). Saving here updates it — no redeploy needed.'}
    </p>
  );
}

/** A secret as the API returns it: prefix + `••••` + last 4, or plain dots if only "configured" is known. */
function Secret({ configured, masked }: { configured: boolean; masked?: string | null }) {
  return configured ? (
    <code className="font-mono text-xs">{masked ?? MASKED}</code>
  ) : (
    <Badge variant="muted">Not set</Badge>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function SecretField({
  id,
  label,
  configured,
  value,
  onChange,
  placeholder,
  required = false,
}: {
  id: string;
  label: string;
  configured: boolean;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <Field id={id} label={label} {...(configured && { hint: 'Leave empty to keep the current value.' })}>
      <Input
        id={id}
        type="password"
        autoComplete="new-password"
        value={value}
        placeholder={configured ? MASKED : placeholder}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
    </Field>
  );
}

/** Shared dialog chrome: error box, Reset-to-env, Cancel, Test & save. */
function EditDialog({
  open,
  onOpenChange,
  title,
  description,
  group,
  source,
  error,
  saving,
  changed,
  onSave,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  group: IntegrationGroup;
  source: IntegrationSource['source'];
  error: string | null;
  saving: boolean;
  /** False while every field still holds what the dialog opened with — Test & save stays disabled (save-unchanged-disabled.spec.md). */
  changed: boolean;
  onSave: () => void;
  children: ReactNode;
}) {
  const dispatch = useAppDispatch();
  const [reset, { isLoading: resetting }] = useResetIntegrationSettingsMutation();

  const handleReset = async () => {
    if (!window.confirm('Replace the values saved here with the server environment file values?')) return;
    try {
      await reset(group).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${title}: back to the server environment values.` }));
      onOpenChange(false);
    } catch (err) {
      dispatch(toastPushed({ variant: 'destructive', message: parseApiError(err, 'Could not reset.').message }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(var(--vh)*90)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          {children}
          {error ? (
            <div className="flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : null}
          <DialogFooter className="gap-2 sm:justify-between">
            {source === 'settings' ? (
              <Button type="button" variant="ghost" onClick={handleReset} disabled={saving || resetting}>
                Reset to environment values
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !changed}>
                {saving ? 'Testing connection…' : 'Test & save'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Runs a save mutation; closes on success, keeps the message on failure. */
function useSave(title: string, onDone: () => void) {
  const dispatch = useAppDispatch();
  const [error, setError] = useState<string | null>(null);
  const run = async (save: () => Promise<unknown>) => {
    setError(null);
    try {
      await save();
      dispatch(toastPushed({ variant: 'success', message: `${title} saved and in use.` }));
      onDone();
    } catch (err) {
      setError(parseApiError(err, `${title} could not be saved.`).message);
    }
  };
  return { error, setError, run };
}

// ---------------------------------------------------------------- Azure AD

export function AzureAdCard() {
  const q = useGetAzureAdConfigQuery();
  const [open, setOpen] = useState(false);
  return (
    <SettingsSectionCard
      icon={ShieldCheck}
      title="Microsoft Entra ID"
      description="Single sign-on for BM staff."
      aside={<EditAction label="Edit SSO settings" onClick={() => setOpen(true)} />}
    >
      {q.isLoading ? (
        <>
          <CopyFieldSkeleton label="Redirect URI" />
          <SettingRowsSkeleton labels={['Client secret']} />
          <DetailsToggle summary="Connection details">
            <SettingRowsSkeleton
              labels={['Status', 'Tenant ID', 'Client (application) ID', 'Client secret']}
            />
          </DetailsToggle>
        </>
      ) : q.data ? (
        <>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Redirect URI</p>
            <CopyField value={q.data.redirectUri} label="Redirect URI" />
          </div>
          <SettingRow label="Client secret">
            <ConfiguredBadge configured={q.data.clientSecretConfigured} />
          </SettingRow>
          <DetailsToggle summary="Connection details">
            <SettingRow label="Status">
              <Badge variant="success">Active</Badge>
            </SettingRow>
            <SettingRow label="Tenant ID">
              <code className="font-mono text-xs">{q.data.tenantId}</code>
            </SettingRow>
            <SettingRow label="Client (application) ID">
              <code className="font-mono text-xs">{q.data.clientId}</code>
            </SettingRow>
            <SettingRow label="Client secret">
              <Secret configured={q.data.clientSecretConfigured} masked={q.data.clientSecretMasked} />
            </SettingRow>
            <div className="pt-2">
              <SourceNote source={q.data.source} updatedAt={q.data.updatedAt} />
            </div>
          </DetailsToggle>
          {open ? <AzureAdDialog current={q.data} onClose={() => setOpen(false)} /> : null}
        </>
      ) : (
        <p className="text-sm text-destructive">Could not load the Azure AD configuration.</p>
      )}
    </SettingsSectionCard>
  );
}

function AzureAdDialog({ current, onClose }: { current: AzureAdConfig; onClose: () => void }) {
  const [initial] = useState({
    tenantId: current.tenantId,
    clientId: current.clientId,
    redirectUri: current.redirectUri,
    clientSecret: '',
  });
  const [form, setForm] = useState(initial);
  const [update, { isLoading }] = useUpdateAzureAdSettingsMutation();
  const { error, run } = useSave('Azure AD configuration', onClose);

  return (
    <EditDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Azure AD / SSO configuration"
      description="Staff sign in through this app registration. BM checks the values with Azure before saving, so a wrong ID or secret can't lock anyone out."
      group="AZURE_AD"
      source={current.source}
      error={error}
      saving={isLoading}
      changed={hasChanges(initial, form)}
      onSave={() => void run(() => update(form).unwrap())}
    >
      <Field id="az-tenant" label="Tenant ID">
        <Input id="az-tenant" value={form.tenantId} onChange={(e) => setForm({ ...form, tenantId: e.target.value })} required />
      </Field>
      <Field id="az-client" label="Client (application) ID">
        <Input id="az-client" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} required />
      </Field>
      <Field
        id="az-redirect"
        label="Redirect URI"
        hint="Must match a redirect URI registered on the app in Azure (BM's /api/v1/auth/callback)."
      >
        <Input
          id="az-redirect"
          type="url"
          value={form.redirectUri}
          onChange={(e) => setForm({ ...form, redirectUri: e.target.value })}
          required
        />
      </Field>
      <SecretField
        id="az-secret"
        label="Client secret"
        configured={current.clientSecretConfigured}
        value={form.clientSecret}
        onChange={(clientSecret) => setForm({ ...form, clientSecret })}
      />
    </EditDialog>
  );
}

// ---------------------------------------------------------------- Stripe

export function StripeConfigCard() {
  const q = useGetStripeSettingsQuery();
  // Which set's keys are being added / edited.
  const [editing, setEditing] = useState<'live' | 'test' | null>(null);
  return (
    <SettingsSectionCard
      icon={CreditCard}
      title="Stripe payments"
      description="Billing credentials by environment."
    >
      {q.isLoading ? (
        <>
          <div className="divide-y rounded-md border">
            {(['live', 'test'] as const).map((mode) => (
              <div
                key={mode}
                className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <input type="checkbox" disabled className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <div className="min-w-0 space-y-1">
                    <div className="font-medium">{STRIPE_SET_LABEL[mode]}</div>
                    <Skeleton className="h-3 w-56" />
                  </div>
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
            ))}
          </div>
          <DetailsToggle summary="Keys in use">
            <SettingRowsSkeleton
              labels={['Stripe mode', 'Publishable key', 'Secret key', 'Webhook signing secret']}
            />
          </DetailsToggle>
        </>
      ) : q.data ? (
        <>
          {q.data.profiles ? (
            <StripeProfiles profiles={q.data.profiles} onEdit={setEditing} />
          ) : null}
          <DetailsToggle summary="Keys in use">
            <SettingRow label="Stripe mode">
              <Badge variant={q.data.mode === 'live' ? 'success' : 'warning'}>
                {q.data.mode === 'live' ? 'Live' : 'Test'}
              </Badge>
            </SettingRow>
            <SettingRow label="Publishable key">
              <code className="font-mono text-xs">{q.data.publishableKeyMasked}</code>
            </SettingRow>
            <SettingRow label="Secret key">
              <code className="font-mono text-xs">{q.data.secretKeyMasked}</code>
            </SettingRow>
            <SettingRow label="Webhook signing secret">
              <Secret configured={q.data.webhookSecretConfigured} masked={q.data.webhookSecretMasked} />
            </SettingRow>
            <div className="pt-2">
              <SourceNote source={q.data.source} updatedAt={q.data.updatedAt} />
            </div>
          </DetailsToggle>
          {editing ? (
            <StripeDialog
              mode={editing}
              profile={q.data.profiles?.[editing] ?? null}
              active={editing === q.data.mode}
              source={q.data.source}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </>
      ) : (
        <p className="text-sm text-destructive">Could not load the Stripe configuration.</p>
      )}
    </SettingsSectionCard>
  );
}

const STRIPE_MODE_LABEL = { live: 'Live', test: 'Test' } as const;

/**
 * 2026-12-18 — the saved live and test (sandbox) key sets, with a switch
 * between them: no env file edit, no restart. The backend tests the keys with
 * Stripe before switching.
 */
const STRIPE_SET_LABEL = { live: 'Live', test: 'Test (sandbox)' } as const;

/**
 * The live and test (sandbox) key sets: a checkbox picks the one BM uses
 * (one at a time — ticking the other asks, then switches), and each set has
 * its own Add / Edit keys.
 */
function StripeProfiles({
  profiles,
  onEdit,
}: {
  profiles: { live: StripeProfileView | null; test: StripeProfileView | null };
  onEdit: (mode: 'live' | 'test') => void;
}) {
  const [confirm, setConfirm] = useState<'live' | 'test' | null>(null);
  return (
    <div className="divide-y rounded-md border">
      {(['live', 'test'] as const).map((mode) => {
        const profile = profiles[mode];
        const checkbox = (enabled: boolean) => (
          <input
            type="checkbox"
            aria-label={`Use ${STRIPE_SET_LABEL[mode]} keys`}
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
            checked={profile?.active === true}
            // The set in use stays ticked (and shows so); unticking it does
            // nothing — ticking the other set is how to switch.
            disabled={!enabled || profile === null}
            onChange={() => {
              if (!profile?.active) setConfirm(mode);
            }}
          />
        );
        return (
          <div
            key={mode}
            data-testid={`stripe-profile-${mode}`}
            className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-sm"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <Can permission="settings:edit" fallback={checkbox(false)}>
                {checkbox(true)}
              </Can>
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium">{STRIPE_SET_LABEL[mode]}</div>
                {profile ? (
                  <p className="text-xs text-muted-foreground">
                    {mode === 'live' ? 'Production credentials configured' : 'Sandbox credentials configured'}
                    {' · '}
                    <code className="font-mono">{profile.secretKeyMasked}</code>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">No {mode} keys saved yet.</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {profile?.active ? (
                <Badge variant={mode === 'live' ? 'success' : 'warning'}>In use</Badge>
              ) : profile === null ? (
                <Badge variant="muted">Not configured</Badge>
              ) : null}
              <Can permission="settings:edit">
                <Button size="sm" variant="outline" onClick={() => onEdit(mode)}>
                  {profile ? 'Edit' : 'Add'} {mode} keys
                </Button>
              </Can>
            </div>
          </div>
        );
      })}
      {confirm ? <SwitchStripeModeDialog mode={confirm} onClose={() => setConfirm(null)} /> : null}
    </div>
  );
}

function SwitchStripeModeDialog({ mode, onClose }: { mode: 'live' | 'test'; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [switchMode, { isLoading }] = useSwitchStripeModeMutation();
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setError(null);
    try {
      await switchMode({ mode }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `Stripe switched to ${mode} mode.` }));
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Stripe could not be switched.').message);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Switch Stripe to {mode} mode?</DialogTitle>
          <DialogDescription>
            BM checks the saved {mode} keys with Stripe, then uses them at once — every payment,
            webhook and payment page. No env file change or restart.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            Lists then show {mode === 'test' ? 'test (sandbox)' : 'live'} subscriptions. Clients,
            packages and subscriptions set up in the other Stripe account can't be billed until you
            switch back, and its webhooks wait until then.
          </span>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void run()} disabled={isLoading}>
            {isLoading ? 'Switching…' : `Switch to ${STRIPE_MODE_LABEL[mode]}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Why keys don't belong in this set (a live key in the Test set, or the
 * other way round); null when they fit. Checked before anything is sent. */
function stripeKeyModeMismatch(
  keys: { publishableKey: string; secretKey: string },
  mode: 'live' | 'test',
): string | null {
  const other = mode === 'live' ? 'test' : 'live';
  const publishable = keys.publishableKey.trim();
  const secret = keys.secretKey.trim();
  const wrong =
    (publishable !== '' && !publishable.startsWith(`pk_${mode}_`)) ||
    (secret !== '' && !new RegExp(`^(sk|rk)_${mode}_`).test(secret));
  return wrong
    ? `These are ${other} keys — the ${STRIPE_SET_LABEL[mode]} set takes pk_${mode}_… and sk_${mode}_… keys.`
    : null;
}

/** Adds or edits one set's keys (live or test). Keys of the set in use apply
 * at once; the other set's are kept until it's ticked. */
function StripeDialog({
  mode,
  profile,
  active,
  source,
  onClose,
}: {
  mode: 'live' | 'test';
  profile: StripeProfileView | null;
  active: boolean;
  source: IntegrationSource['source'];
  onClose: () => void;
}) {
  const [initial] = useState({ publishableKey: profile?.publishableKey ?? '', secretKey: '', webhookSecret: '' });
  const [form, setForm] = useState(initial);
  const [update, { isLoading }] = useUpdateStripeSettingsMutation();
  const { error, run } = useSave(`${STRIPE_SET_LABEL[mode]} Stripe keys`, onClose);
  const mismatch = stripeKeyModeMismatch(form, mode);
  const saved = profile !== null;

  return (
    <EditDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${STRIPE_SET_LABEL[mode]} Stripe keys`}
      description={`Keys from Stripe → Developers → API keys, in ${mode} mode. BM checks them with Stripe before saving. ${
        active ? 'These are the keys in use — saving applies at once.' : `Kept until you tick ${STRIPE_SET_LABEL[mode]}.`
      }`}
      group="STRIPE"
      // Reset to the env file only concerns the keys in use.
      source={active ? source : 'environment'}
      error={error}
      saving={isLoading}
      changed={hasChanges(initial, form) && mismatch === null}
      onSave={() => void run(() => update(form).unwrap())}
    >
      {active ? (
        <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            Keys from a <span className="font-semibold">different Stripe account</span> disconnect BM from the customers,
            subscriptions and products already in this one. Only change accounts deliberately.
          </span>
        </div>
      ) : null}
      <Field id="st-pk" label="Publishable key" hint={`Starts with pk_${mode}_. Used by the payment pages.`}>
        <Input
          id="st-pk"
          value={form.publishableKey}
          placeholder={`pk_${mode}_…`}
          onChange={(e) => setForm({ ...form, publishableKey: e.target.value })}
          required
        />
      </Field>
      <SecretField
        id="st-sk"
        label="Secret key"
        configured={saved}
        required={!saved}
        value={form.secretKey}
        onChange={(secretKey) => setForm({ ...form, secretKey })}
        placeholder={`sk_${mode}_…`}
      />
      <SecretField
        id="st-wh"
        label="Webhook signing secret"
        configured={saved}
        required={!saved}
        value={form.webhookSecret}
        onChange={(webhookSecret) => setForm({ ...form, webhookSecret })}
        placeholder="Starts with whsec_"
      />
      {mismatch ? <p className="text-xs text-destructive">{mismatch}</p> : null}
    </EditDialog>
  );
}

// ---------------------------------------------------------------- Email

export function EmailCard() {
  const q = useGetEmailConfigQuery();
  const [open, setOpen] = useState(false);
  return (
    <SettingsSectionCard
      icon={Mail}
      title="Email delivery"
      description="SMTP transport for BM's notification and onboarding emails."
      aside={
        <EditAction
          label={q.data?.configured === false ? 'Add SMTP settings' : 'Edit SMTP settings'}
          onClick={() => setOpen(true)}
        />
      }
    >
      {q.isLoading ? (
        <>
          <SettingRowsSkeleton
            labels={[
              'Provider',
              'SMTP host',
              'Port / security',
              'From name',
              'From address',
              'Username',
              'Password',
            ]}
          />
          <Skeleton className="h-3 w-48" />
        </>
      ) : q.data ? (
        <>
          <div>
            <SettingRow label="Provider">
              {q.data.configured ? (
                <Badge variant="success">SMTP active</Badge>
              ) : (
                <Badge variant="destructive">Not configured — emails are skipped</Badge>
              )}
            </SettingRow>
            <SettingRow label="SMTP host">
              <code className="break-all font-mono text-xs">{q.data.host ?? '—'}</code>
            </SettingRow>
            <SettingRow label="Port / security">
              {q.data.port} · {q.data.secure ? 'SSL/TLS' : 'STARTTLS'}
            </SettingRow>
            <SettingRow label="From name">{q.data.fromName ?? '—'}</SettingRow>
            <SettingRow label="From address">{q.data.fromAddress}</SettingRow>
            <SettingRow label="Username">{q.data.username ?? '—'}</SettingRow>
            <SettingRow label="Password">
              <ConfiguredBadge configured={q.data.passwordConfigured} />
            </SettingRow>
          </div>
          <SourceNote source={q.data.source} updatedAt={q.data.updatedAt} />
          {open ? <EmailDialog current={q.data} onClose={() => setOpen(false)} /> : null}
        </>
      ) : (
        <p className="text-sm text-destructive">Could not load the email configuration.</p>
      )}
    </SettingsSectionCard>
  );
}

function EmailDialog({ current, onClose }: { current: EmailConfig; onClose: () => void }) {
  const [initial] = useState({
    host: current.host ?? '',
    port: String(current.port),
    secure: current.secure,
    fromName: current.fromName ?? '',
    fromAddress: current.fromAddress,
    username: current.username ?? '',
    password: '',
  });
  const [form, setForm] = useState(initial);
  const [update, { isLoading }] = useUpdateEmailSettingsMutation();
  const { error, run } = useSave('Email configuration', onClose);

  return (
    <EditDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={current.configured ? 'Update email (SMTP)' : 'Add email (SMTP)'}
      description="The mailbox BM sends notification and onboarding emails from. BM signs in to the SMTP server before saving."
      group="SMTP"
      source={current.source}
      error={error}
      saving={isLoading}
      changed={hasChanges(initial, form)}
      onSave={() => void run(() => update({ ...form, port: Number(form.port) }).unwrap())}
    >
      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2">
          <Field id="em-host" label="SMTP host">
            <Input
              id="em-host"
              value={form.host}
              placeholder="smtp.office365.com"
              onChange={(e) => setForm({ ...form, host: e.target.value })}
              required
            />
          </Field>
        </div>
        <Field id="em-port" label="Port">
          <Input
            id="em-port"
            type="number"
            min={1}
            max={65535}
            value={form.port}
            onChange={(e) => setForm({ ...form, port: e.target.value })}
            required
          />
        </Field>
      </div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2">
        <div>
          <Label htmlFor="em-secure">Use SSL/TLS from the start</Label>
          <p className="text-[11px] text-muted-foreground">On for port 465. Off uses STARTTLS (port 587).</p>
        </div>
        <Switch id="em-secure" checked={form.secure} onCheckedChange={(secure) => setForm({ ...form, secure })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field id="em-from-name" label="From name">
          <Input
            id="em-from-name"
            value={form.fromName}
            placeholder="Ancile BM"
            onChange={(e) => setForm({ ...form, fromName: e.target.value })}
          />
        </Field>
        <Field id="em-from" label="From address">
          <Input
            id="em-from"
            type="email"
            value={form.fromAddress}
            onChange={(e) => setForm({ ...form, fromAddress: e.target.value })}
            required
          />
        </Field>
      </div>
      <Field id="em-user" label="Username" hint="Usually the mailbox address. Leave empty if the server needs no login.">
        <Input
          id="em-user"
          autoComplete="off"
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
        />
      </Field>
      <SecretField
        id="em-pass"
        label="Password"
        configured={current.passwordConfigured}
        value={form.password}
        onChange={(password) => setForm({ ...form, password })}
      />
    </EditDialog>
  );
}

// ---------------------------------------------------------------- ATS & Funnel

export function AtsFunnelCard() {
  const q = useGetAtsFunnelSettingsQuery();
  const [open, setOpen] = useState(false);
  return (
    <SettingsSectionCard
      icon={RefreshCw}
      title="ATS & Funnel"
      description="Business Suite sync and client sign-in."
      aside={<EditAction label="Edit ATS & Funnel" onClick={() => setOpen(true)} />}
    >
      {q.isLoading ? (
        <>
          {['ATS · Business Suite sync', 'Funnel · Client SSO'].map((title) => (
            <div key={title} className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{title}</span>
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-3 w-40" />
            </div>
          ))}
          <Skeleton className="h-3 w-48" />
        </>
      ) : q.data ? (
        <>
          <div className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">ATS · Business Suite sync</span>
              <EnabledBadge enabled={q.data.ats.enabled} />
            </div>
            {q.data.ats.url ? <CopyField value={q.data.ats.url} label="ATS sync URL" /> : null}
            <p className="text-xs text-muted-foreground">
              API key: {q.data.ats.apiKeyConfigured ? 'Configured' : 'Not configured'}
            </p>
          </div>
          <div className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Funnel · Client SSO</span>
              <EnabledBadge enabled={q.data.funnel.enabled} />
            </div>
            {q.data.funnel.url ? (
              <CopyField value={q.data.funnel.url} label="Funnel SSO URL" />
            ) : (
              <p className="text-xs text-muted-foreground">No SSO URL set.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Signing secret: {q.data.funnel.secretConfigured ? 'Configured' : 'Not configured'}
            </p>
          </div>
          <SourceNote source={q.data.source} updatedAt={q.data.updatedAt} />
          {open ? <AtsFunnelDialog current={q.data} onClose={() => setOpen(false)} /> : null}
        </>
      ) : (
        <p className="text-sm text-destructive">Could not load the ATS & Funnel configuration.</p>
      )}
    </SettingsSectionCard>
  );
}

function EnabledBadge({ enabled }: { enabled: boolean }) {
  return <Badge variant={enabled ? 'success' : 'muted'}>{enabled ? 'Enabled' : 'Disabled'}</Badge>;
}

function AtsFunnelDialog({ current, onClose }: { current: AtsFunnelSettingsView; onClose: () => void }) {
  const [initial] = useState({
    atsEnabled: current.ats.enabled,
    atsUrl: current.ats.url,
    atsApiKey: '',
    funnelEnabled: current.funnel.enabled,
    funnelUrl: current.funnel.url ?? '',
    funnelSecret: '',
  });
  const [form, setForm] = useState(initial);
  const [update, { isLoading }] = useUpdateAtsFunnelSettingsMutation();
  const { error, run } = useSave('ATS & Funnel configuration', onClose);

  return (
    <EditDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="ATS & Funnel integration"
      description="Where BM sends product, package and tenant changes (ATS), and the Funnel sign-in hand-off for clients."
      group="ATS_FUNNEL"
      source={current.source}
      error={error}
      saving={isLoading}
      changed={hasChanges(initial, form)}
      onSave={() => void run(() => update(form).unwrap())}
    >
      <div className="space-y-3 rounded-md border p-3">
        <div className="flex items-center justify-between">
          <Label htmlFor="ats-enabled" className="font-semibold">
            ATS (Business Suite sync)
          </Label>
          <Switch
            id="ats-enabled"
            checked={form.atsEnabled}
            onCheckedChange={(atsEnabled) => setForm({ ...form, atsEnabled })}
          />
        </div>
        <Field id="ats-url" label="Endpoint URL">
          <Input
            id="ats-url"
            type="url"
            value={form.atsUrl}
            onChange={(e) => setForm({ ...form, atsUrl: e.target.value })}
            required
          />
        </Field>
        <SecretField
          id="ats-key"
          label="API key (X-API-Key)"
          configured={current.ats.apiKeyConfigured}
          value={form.atsApiKey}
          onChange={(atsApiKey) => setForm({ ...form, atsApiKey })}
        />
      </div>
      <div className="space-y-3 rounded-md border p-3">
        <div className="flex items-center justify-between">
          <Label htmlFor="funnel-enabled" className="font-semibold">
            Funnel (client SSO)
          </Label>
          <Switch
            id="funnel-enabled"
            checked={form.funnelEnabled}
            onCheckedChange={(funnelEnabled) => setForm({ ...form, funnelEnabled })}
          />
        </div>
        <Field id="funnel-url" label="SSO URL">
          <Input
            id="funnel-url"
            type="url"
            value={form.funnelUrl}
            placeholder="https://funnel.example.com/sso"
            onChange={(e) => setForm({ ...form, funnelUrl: e.target.value })}
            required={form.funnelEnabled}
          />
        </Field>
        <SecretField
          id="funnel-secret"
          label="Signing secret (32+ characters)"
          configured={current.funnel.secretConfigured}
          value={form.funnelSecret}
          onChange={(funnelSecret) => setForm({ ...form, funnelSecret })}
        />
      </div>
    </EditDialog>
  );
}
