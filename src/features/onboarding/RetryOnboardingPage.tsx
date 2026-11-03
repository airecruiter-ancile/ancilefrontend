import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full" />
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
          message: `${clientName}'s onboarding mapped and activated.`,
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
        onBack={() => navigate('/onboarding-requests')}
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

          <div>
            <h3 className="mb-1 text-sm font-semibold text-foreground">Contact details</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              {isExistingClient
                ? "Mapped to an existing client — that client's own details are used as-is; the fields below are disabled."
                : 'Pre-filled from the original submission. Edit anything before confirming to create the new client.'}
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="retry-client-name">Client name *</Label>
                <Input
                  id="retry-client-name"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  disabled={isResolving || isExistingClient}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="retry-client-email">Client email *</Label>
                <Input
                  id="retry-client-email"
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  disabled={isResolving || isExistingClient}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="retry-contact-name">Primary contact name *</Label>
                <Input
                  id="retry-contact-name"
                  value={primaryContactName}
                  onChange={(e) => setPrimaryContactName(e.target.value)}
                  disabled={isResolving || isExistingClient}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="retry-contact-email">Primary contact email *</Label>
                <Input
                  id="retry-contact-email"
                  type="email"
                  value={primaryEmail}
                  onChange={(e) => setPrimaryEmail(e.target.value)}
                  disabled={isResolving || isExistingClient}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="retry-phone">Phone</Label>
                <Input
                  id="retry-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={isResolving || isExistingClient}
                />
              </div>
            </div>
          </div>

          {needsPackageStep ? (
            <>
              <Separator />
              <div>
                <h3 className="mb-3 text-sm font-semibold text-foreground">Package &amp; billing</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="retry-package">Package</Label>
                    <Select value={packageId} onValueChange={setPackageId} disabled={isResolving || packagesLoading}>
                      <SelectTrigger id="retry-package">
                        <SelectValue placeholder={packagesLoading ? 'Loading packages…' : 'Select a package'} />
                      </SelectTrigger>
                      <SelectContent>
                        {packages.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="retry-cycle">Billing cycle</Label>
                    <Select
                      value={billingCycle}
                      onValueChange={(v) => setBillingCycle(v as typeof billingCycle)}
                      disabled={isResolving}
                    >
                      <SelectTrigger id="retry-cycle">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="WEEKLY">Weekly</SelectItem>
                        <SelectItem value="MONTHLY">Monthly</SelectItem>
                        <SelectItem value="YEARLY">Annual</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="retry-ismain">Package type</Label>
                    <Select value={isMain ? 'main' : 'addon'} onValueChange={(v) => setIsMain(v === 'main')} disabled={isResolving}>
                      <SelectTrigger id="retry-ismain">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="main">Main package</SelectItem>
                        <SelectItem value="addon">Add-on package</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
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
