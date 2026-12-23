import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetCompaniesDropdownQuery, useGetDirectoryClientsDropdownQuery } from '@/features/clients/directoryApi';
import { useCheckClientUserEmailStatusQuery } from '@/features/clientUsers/api';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

import { useGetStagingRequestsQuery, useResolveStagingRequestMutation } from './api';

/** Sentinel for "no existing client picked" — Radix Select has no notion of
 * an empty selection, same pattern CompanyStep.tsx's own existing-client
 * picker already uses. */
const NEW_CLIENT_OPTION = '__new__';

const CYCLE_TO_BACKEND: Record<'WEEKLY' | 'MONTHLY' | 'YEARLY', 'WEEKLY' | 'MONTHLY' | 'ANNUAL'> = {
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
  YEARLY: 'ANNUAL',
};

const BACKEND_TO_CYCLE: Record<'WEEKLY' | 'MONTHLY' | 'ANNUAL', 'WEEKLY' | 'MONTHLY' | 'YEARLY'> = {
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
  ANNUAL: 'YEARLY',
};

const CYCLE_LABEL: Record<'WEEKLY' | 'MONTHLY' | 'YEARLY', string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  YEARLY: 'Annual',
};

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground">{value.trim() !== '' ? value : '—'}</dd>
    </div>
  );
}

/**
 * Full-page "Retry Onboarding" — replaces the old `ResolveStagingRequestDialog`
 * (onboarding-staging-review.spec.md Addendum 2). Reached from the Onboarding
 * Requests list's "Retry Onboarding" action on a `NEEDS MAPPING`/`RETRY FAILED`
 * row. Every contact field the client originally submitted is pre-filled and
 * editable — staff can correct a typo or detail before finalizing, not just
 * review it. Handles both staging sources from one page:
 * - `EXTERNAL` (public self-registration): no package/billing step — the
 *   client picks their own package after a resume-link email.
 * - `REMOTE_ONBOARDING` (external-admin's "adopt an already-paid Stripe
 *   subscription" API): keeps the package/billing-cycle/isMain step the old
 *   dialog already had, since that subscription must be finalized now.
 */
export default function RetryOnboardingPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { stagingRequestId } = useParams<{ stagingRequestId: string }>();

  const { data: stagingData, isLoading: rowLoading } = useGetStagingRequestsQuery();
  const row = stagingData?.rows.find((r) => r.id === stagingRequestId) ?? null;

  const [companyId, setCompanyId] = useState<number | undefined>(undefined);
  // Bug fix, found live 2026-10-25: this used to hold the numeric
  // clientId directly, but the Select below renders/compares against
  // companyClients' own UUID `id` (SelectItem value={String(c.id)}) — a
  // numeric clientId could never actually match any item, and the old
  // onValueChange ran `Number(uuidString)` (always NaN) trying to turn a
  // picked UUID back into one. Tracking the UUID here (what the Select
  // genuinely selects) and resolving the real numeric clientId separately,
  // only at submit time (see handleConfirm), fixes both directions.
  const [clientUuid, setClientUuid] = useState<string | undefined>(undefined);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [primaryContactName, setPrimaryContactName] = useState('');
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [phone, setPhone] = useState('');
  // Display/submit-only now — the Retry page changes the company, nothing
  // else (2026-11-03): contacts and the paid package are sent as staged.
  const [packageId, setPackageId] = useState<string | undefined>(undefined);
  const [billingCycle, setBillingCycle] = useState<'WEEKLY' | 'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [isMain, setIsMain] = useState(true);

  // activeOnly: true (2026-10-14) — same reasoning as the main wizard's
  // Company step: this picker is also choosing a company/client to onboard
  // a new subscription against, so only active ones should be offered.
  const { data: companies = [], isLoading: companiesLoading } = useGetCompaniesDropdownQuery({
    activeOnly: true,
  });
  const selectedCompanyUuid = companies.find((c) => c.companyId === companyId)?.id;
  const { data: companyClients = [], isFetching: clientsLoading } = useGetDirectoryClientsDropdownQuery(
    { companyId: selectedCompanyUuid, activeOnly: true },
    { skip: !selectedCompanyUuid },
  );
  const needsPackageStep = row?.registrationSource === 'REMOTE_ONBOARDING';
  const { data: packages = [], isLoading: packagesLoading } = useGetPackagesDropdownQuery(undefined, {
    skip: !needsPackageStep,
  });

  const [resolveStagingRequest, { isLoading: isResolving }] = useResolveStagingRequestMutation();

  // 2026-10-25, explicit user decision: this page previously only said the
  // conflicting email "already belongs to a different company" — staff had
  // no way to know WHICH one short of searching Clients by hand. Live-looks
  // up the staged email's real existing assignment(s) the same way
  // CompanyStep.tsx's own Company-step email check already does, so the
  // banner below can name the real company/client to actually pick.
  const { data: emailStatus } = useCheckClientUserEmailStatusQuery(
    { email: row?.clientEmail ?? '' },
    { skip: !row?.clientEmail },
  );
  const existingAssignments = useMemo(
    () => emailStatus?.existingAssignments ?? [],
    [emailStatus],
  );

  // Pre-fill every field from the staged payload once the row loads — this
  // is the whole point of this page (the user's explicit ask: "all the
  // fields should be filled with the data and I can update those
  // manually"). Company/client mapping starts unselected either way (even
  // when the original attempt named an existing companyId) is wrong here —
  // pre-select it per AC-addendum2-3 so staff aren't forced to re-pick
  // something already known.
  useEffect(() => {
    if (!row) return;
    setCompanyId(row.attemptedCompanyId);
    setClientUuid(undefined);
    setClientName(row.clientName);
    setClientEmail(row.clientEmail);
    setPrimaryContactName(row.primaryContactName ?? row.clientName);
    setPrimaryEmail(row.primaryEmail ?? row.clientEmail);
    setPhone(row.phone ?? '');
    if (row.package) {
      setPackageId(row.package.packageId);
      setBillingCycle(BACKEND_TO_CYCLE[row.package.billingCycle]);
      setIsMain(row.package.isMain ?? false);
    }
  }, [row]);

  // 2026-10-25, explicit user decision: once the live email check resolves
  // a real existing assignment, pre-select the actual Company (overriding
  // the above effect's attemptedCompanyId — the whole point of this page is
  // that the originally-attempted company was WRONG) and client, so staff
  // don't have to manually hunt it down after already seeing the banner
  // name it. Only the first assignment is used — a person normally has
  // exactly one; if several exist, staff can still freely change either
  // picker by hand afterward. Guarded on `wasAutoSelected` so a staff
  // member's own manual re-pick is never silently stomped back by this
  // effect re-running on an unrelated state change.
  const [wasAutoSelected, setWasAutoSelected] = useState(false);
  useEffect(() => {
    if (wasAutoSelected || existingAssignments.length === 0) return;
    const [match] = existingAssignments;
    setCompanyId(match.companyId);
    setWasAutoSelected(true);
  }, [existingAssignments, wasAutoSelected]);

  useEffect(() => {
    if (!wasAutoSelected || existingAssignments.length === 0) return;
    const [match] = existingAssignments;
    if (companyClients.some((c) => c.id === match.clientUuid)) {
      setClientUuid(match.clientUuid);
    }
  }, [wasAutoSelected, existingAssignments, companyClients]);

  if (rowLoading) {
    // Title, breadcrumbs and the section heading show straight away; only
    // the request's own details wait for it to load.
    return (
      <div className="space-y-4">
        <PageHeader
          title="Retry onboarding"
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Onboarding Requests', href: '/onboarding-requests' },
            { label: 'Retry Onboarding' },
          ]}
        />
        <Card>
          <CardContent className="space-y-6 p-6">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-foreground">Company &amp; client mapping</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {['Company *', 'Existing client (optional)'].map((label) => (
                  <div key={label} className="space-y-1.5">
                    <Label>{label}</Label>
                    <Skeleton className="h-10 w-full" />
                  </div>
                ))}
              </div>
            </div>
            <Separator />
            <div>
              <h3 className="mb-1 text-sm font-semibold text-foreground">Contact details</h3>
              <Skeleton className="mb-3 h-3 w-48" />
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {[
                  'Client name',
                  'Client email',
                  'Primary contact name',
                  'Primary contact email',
                  'Phone',
                ].map((label) => (
                  <div key={label} className="space-y-0.5">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd>
                      <Skeleton className="h-4 w-40" />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <Separator />
            <div className="flex justify-end gap-3">
              <Button variant="outline" disabled>
                Cancel
              </Button>
              <Button disabled>Confirm</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!row) {
    return (
      <div className="p-6">
        <AppAlert
          variant="destructive"
          title="Staging request not found"
          description="This onboarding request may have already been resolved or no longer exists."
        />
        <Button className="mt-4" variant="outline" onClick={() => navigate('/onboarding-requests')}>
          Back to Onboarding Requests
        </Button>
      </div>
    );
  }

  const isExistingClient = clientUuid !== undefined;
  const canConfirm =
    companyId !== undefined &&
    (isExistingClient || (clientName.trim() !== '' && clientEmail.trim() !== '' && primaryContactName.trim() !== '' && primaryEmail.trim() !== '')) &&
    (!needsPackageStep || packageId !== undefined);

  const handleConfirm = async () => {
    if (companyId === undefined) return;
    // The Select tracks/compares the UUID (companyClients' own `id`) —
    // resolve the real numeric clientId the DTO actually needs from it here.
    const selectedClientId = companyClients.find((c) => c.id === clientUuid)?.clientId;
    try {
      await resolveStagingRequest({
        stagingRequestId: row.id,
        companyId,
        ...(selectedClientId !== undefined && { clientId: selectedClientId }),
        ...(needsPackageStep &&
          packageId !== undefined && {
            package: { packageId, billingCycle: CYCLE_TO_BACKEND[billingCycle], isMain },
          }),
        // Contact overrides are ignored by the backend when clientId is
        // set — sent unconditionally here rather than branching, since the
        // backend already owns that precedence rule.
        clientName,
        clientEmail,
        primaryContactName,
        primaryEmail,
        ...(phone.trim() !== '' && { phone: phone.trim() }),
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${clientName}'s onboarding mapped — the forms link was sent to the client.`,
        }),
      );
      navigate('/onboarding-requests');
    } catch (err) {
      const parsed = parseApiError(err, 'Could not resolve this onboarding request.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
      // Edits stay as-is on failure — re-typing everything after a
      // transient error would be real friction (Addendum 2 NFC).
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Retry onboarding"
        description={
          row.errorNotes ??
          `${row.clientEmail} already belongs to a different company than "${row.attemptedCompanyName || 'the one submitted'}". Map it to the real company (and client, if known) below — every field is pre-filled from the original submission and can be edited before confirming.`
        }
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Onboarding Requests', href: '/onboarding-requests' },
          { label: 'Retry Onboarding' },
        ]}
      />

      {existingAssignments.length > 0 && (
        <AppAlert
          variant="warning"
          title={`${row.clientEmail} already belongs to:`}
          description={existingAssignments
            .map((a) => `${a.companyName} — ${a.clientName}`)
            .join('; ')}
        />
      )}

      <Card>
        <CardContent className="space-y-6 p-6">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">Company &amp; client mapping</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="retry-company">Company *</Label>
                <Select
                  value={companyId !== undefined ? String(companyId) : undefined}
                  onValueChange={(v) => {
                    setCompanyId(Number(v));
                    setClientUuid(undefined);
                  }}
                  disabled={isResolving || companiesLoading}
                >
                  <SelectTrigger id="retry-company">
                    <SelectValue placeholder={companiesLoading ? 'Loading companies…' : 'Select the real company'} />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((c) => (
                      <SelectItem key={c.companyId} value={String(c.companyId)}>
                        {c.companyName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="retry-client">Existing client (optional)</Label>
                <Select
                  value={clientUuid ?? NEW_CLIENT_OPTION}
                  onValueChange={(v) => setClientUuid(v === NEW_CLIENT_OPTION ? undefined : v)}
                  disabled={isResolving || !selectedCompanyUuid || clientsLoading}
                >
                  <SelectTrigger id="retry-client">
                    <SelectValue
                      placeholder={
                        !selectedCompanyUuid
                          ? 'Pick a company first'
                          : clientsLoading
                            ? 'Loading clients…'
                            : 'Map to an existing client'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NEW_CLIENT_OPTION}>New client</SelectItem>
                    {companyClients.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.clientName}
                        {c.email ? ` — ${c.email}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Separator />

          {/* Only the company (and optionally an existing client under it)
              changes here — everything below is what the client submitted
              and already paid for, shown for reference and sent unchanged. */}
          <div>
            <h3 className="mb-1 text-sm font-semibold text-foreground">Contact details</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              {isExistingClient
                ? "Mapped to an existing client — that client's own details are used."
                : 'As submitted by the client.'}
            </p>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <ReadOnlyField label="Client name" value={clientName} />
              <ReadOnlyField label="Client email" value={clientEmail} />
              <ReadOnlyField label="Primary contact name" value={primaryContactName} />
              <ReadOnlyField label="Primary contact email" value={primaryEmail} />
              <ReadOnlyField label="Phone" value={phone} />
            </dl>
          </div>

          {needsPackageStep ? (
            <>
              <Separator />
              <div>
                <h3 className="mb-1 text-sm font-semibold text-foreground">Package &amp; billing</h3>
                <p className="mb-3 text-xs text-muted-foreground">Already paid by the client.</p>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                  <ReadOnlyField
                    label="Package"
                    value={
                      packagesLoading
                        ? 'Loading…'
                        : (packages.find((p) => p.id === packageId)?.name ?? '')
                    }
                  />
                  <ReadOnlyField label="Billing cycle" value={CYCLE_LABEL[billingCycle]} />
                  <ReadOnlyField label="Package type" value={isMain ? 'Main package' : 'Add-on package'} />
                </dl>
              </div>
            </>
          ) : null}

          <Separator />

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => navigate('/onboarding-requests')} disabled={isResolving}>
              Cancel
            </Button>
            <Button onClick={handleConfirm} disabled={!canConfirm || isResolving}>
              {isResolving ? 'Resolving…' : 'Confirm'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
