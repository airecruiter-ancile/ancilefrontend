import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { EmptyValue } from '@/components/EmptyValue';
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
import { useGetClientByIdQuery } from '@/features/clients/api';
import { useResolveSubscriptionConflictMutation } from '@/features/onboarding/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

/** One read-only label/value row in the context section below. */
const DETAIL_LABELS = [
  'Company',
  'Client',
  'Client email',
  'Primary contact',
  'Contact email',
  'Contact phone',
];

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground">{value && value.trim() !== '' ? value : <EmptyValue />}</p>
    </div>
  );
}

/**
 * Full-page staff resolution for a Main-package conflict deferred by either
 * `activateExternalOnboarding()` (external-admin onboarding) or
 * `updatePlan()`/`updatePlanForExternalResume()` (the public self-
 * registration wizard, both the fresh-registration and resume-link entry
 * points — onboarding-staging-review.spec.md Addendums 3/4) — the mapped
 * client already had an active Main package, so Subscription creation was
 * deferred rather than erroring. Replaces the old `ResolveSubscriptionConflictDialog`
 * modal with a real page (2026-10-12, at the user's explicit request —
 * "here need to open the form page rather this popup"), mirroring
 * `RetryOnboardingPage.tsx`'s own page-not-dialog precedent for the
 * company-mismatch staging case.
 *
 * Staff picks whether the deferred package stays Main — the backend's
 * one-active-Main-package guard is deliberately bypassed for this one
 * action (2026-10-13, explicit user decision), so this now always succeeds:
 * the client ends up with two simultaneously-active Main packages rather
 * than the existing one being cancelled or reclassified. Picking Add-on
 * instead has no exclusivity constraint either way and always succeeds.
 */
export default function ResolveSubscriptionConflictPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { customerId } = useParams<{ customerId: string }>();

  const { data: bundle, isLoading, isError } = useGetClientByIdQuery(customerId ?? '', {
    skip: !customerId,
  });
  const [choice, setChoice] = useState<'main' | 'addon'>('addon');
  const [resolveConflict, { isLoading: isResolving }] = useResolveSubscriptionConflictMutation();

  if (isLoading) {
    // The page's own frame — title, the details' labels, the choice and its
    // buttons — shows straight away; only the client's values wait for it.
    return (
      <div className="space-y-4">
        <PageHeader
          title="Resolve subscription conflict"
          description="This client already has an active Main package. Choose how to proceed."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Onboarding Requests', href: '/onboarding-requests' },
            { label: 'Resolve Conflict' },
          ]}
        />
        <Card>
          <CardContent className="space-y-6 p-6">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-foreground">Company &amp; client details</h3>
              <p className="mb-4 text-xs text-muted-foreground">
                Read-only — this request's Client/Company mapping is already final; only the package
                classification below can be changed here.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {DETAIL_LABELS.map((label) => (
                  <div key={label} className="space-y-1">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {label}
                    </p>
                    <Skeleton className="h-5 w-40" />
                  </div>
                ))}
              </div>
            </div>
            <Separator />
            <div className="max-w-sm space-y-1.5">
              <Label>How should this package be classified?</Label>
              <Skeleton className="h-10 w-full" />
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

  if (isError || !bundle || !customerId) {
    return (
      <div className="p-6">
        <AppAlert
          variant="destructive"
          title="Onboarding request not found"
          description="This request may have already been resolved or no longer exists."
        />
        <Button className="mt-4" variant="outline" onClick={() => navigate('/onboarding-requests')}>
          Back to Onboarding Requests
        </Button>
      </div>
    );
  }

  const { client } = bundle;

  if (!client.pendingSubscriptionConflict) {
    return (
      <div className="p-6">
        <AppAlert
          variant="success"
          title="Nothing to resolve"
          description="This request has no pending subscription conflict — it may have already been resolved."
        />
        <Button className="mt-4" variant="outline" onClick={() => navigate('/onboarding-requests')}>
          Back to Onboarding Requests
        </Button>
      </div>
    );
  }

  const handleConfirm = async () => {
    try {
      await resolveConflict({ customerId, isMain: choice === 'main' }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${client.clientName ?? client.name}'s subscription created${
            choice === 'main'
              ? ' as Main package — the existing active Main package was left unchanged.'
              : ' as an Add-on package.'
          }`,
        }),
      );
      navigate('/onboarding-requests');
    } catch (err) {
      const parsed = parseApiError(err, 'Could not resolve the conflict. Please try again.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
      // Selection stays as-is on failure — same rule RetryOnboardingPage.tsx
      // and the old dialog both already followed.
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Resolve subscription conflict"
        description={
          client.conflictReason ?? 'This client already has an active Main package. Choose how to proceed.'
        }
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Onboarding Requests', href: '/onboarding-requests' },
          { label: 'Resolve Conflict' },
        ]}
      />

      <Card>
        <CardContent className="space-y-6 p-6">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">Company &amp; client details</h3>
            <p className="mb-4 text-xs text-muted-foreground">
              Read-only — this request's Client/Company mapping is already final; only the package
              classification below can be changed here.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DetailRow label="Company" value={client.name} />
              <DetailRow label="Client" value={client.clientName} />
              <DetailRow label="Client email" value={client.clientEmail} />
              <DetailRow label="Primary contact" value={client.contactName} />
              <DetailRow label="Contact email" value={client.contactEmail} />
              <DetailRow label="Contact phone" value={client.contactPhone} />
            </div>
          </div>

          <Separator />

          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="conflict-choice">How should this package be classified?</Label>
            <Select value={choice} onValueChange={(v) => setChoice(v as 'main' | 'addon')} disabled={isResolving}>
              <SelectTrigger id="conflict-choice">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="addon">Reclassify as Add-on package</SelectItem>
                <SelectItem value="main">
                  Keep as Main package (existing Main package stays active too)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Separator />

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => navigate('/onboarding-requests')} disabled={isResolving}>
              Cancel
            </Button>
            <Button onClick={handleConfirm} disabled={isResolving}>
              {isResolving ? 'Resolving…' : 'Confirm'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
