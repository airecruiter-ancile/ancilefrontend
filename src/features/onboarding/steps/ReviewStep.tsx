import { CheckCircle2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useGetPackagesByProductsQuery, useGetProductsQuery } from '@/features/products/api';
import { formatCurrency, formatDate } from '@/lib/format';

import type { OnboardingDraft } from '../types';

interface ReviewStepProps {
  draft: OnboardingDraft;
  isActivating: boolean;
  onActivate: () => void;
  onBack: () => void;
}

const PLAN_TYPE_TO_PRICE_TYPE: Record<'weekly' | 'monthly' | 'annual', 'WEEKLY' | 'MONTHLY' | 'YEARLY'> = {
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
  annual: 'YEARLY',
};

export function ReviewStep({
  draft,
  isActivating,
  onActivate,
  onBack,
}: ReviewStepProps) {
  const backendProductIds = draft.products?.backendProductIds ?? [];
  const productType = backendProductIds.length === 1 ? 'INDIVIDUAL' : 'BUNDLED';

  // Same source PlanStep reads from — the wizard moved from the legacy Plans
  // API to Packages, but this step was never updated, so `plan.id` lookups
  // against `useGetPlansQuery` never matched the package id stored in
  // `draft.plan.planId` and always fell through to "—".
  const { data: eligiblePackages = [] } = useGetPackagesByProductsQuery(
    { productIds: backendProductIds, productType },
    { skip: backendProductIds.length === 0 },
  );
  const { data: products = [] } = useGetProductsQuery();

  const plan = eligiblePackages.find((p) => p.id === draft.plan?.planId);
  const selectedProducts =
    draft.products?.productIds
      .map((id) => products.find((p) => p.id === id)?.name)
      .filter(Boolean)
      .join(' + ') ?? '—';

  const pricingEntry = draft.plan
    ? plan?.pricing.find((p) => p.priceType === PLAN_TYPE_TO_PRICE_TYPE[draft.plan!.planType])
    : undefined;
  const amount = pricingEntry?.priceValue ?? 0;
  const cycleLabel = draft.plan?.planType === 'annual' ? '/ yr' : draft.plan?.planType === 'weekly' ? '/ wk' : '/ mo';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Review &amp; activate</h2>
        <p className="text-sm text-muted-foreground">
          Review the accumulated draft. Activation creates the customer +
          subscription, provisions the tenant, and sends invitations.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Company</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 pt-0 text-sm">
            <Row label="Name" value={draft.company?.name ?? '—'} />
            <Row label="Contact" value={draft.company?.contactName ?? '—'} />
            <Row label="Email" value={draft.company?.contactEmail ?? '—'} />
            <Row label="Industry" value={draft.company?.industry ?? '—'} />
            <Row label="Company size" value={draft.company?.companySize ?? '—'} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Subscription</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 pt-0 text-sm">
            <Row label="Products" value={selectedProducts} />
            <Row label="Plan" value={plan?.name ?? '—'} />
            <Row
              label="Billing"
              value={
                plan && draft.billing
                  ? `${formatCurrency(amount)} ${cycleLabel} · ${draft.plan!.planType}`
                  : '—'
              }
            />
            <Row
              label="First billing date"
              value={
                draft.billing?.firstBillingDate
                  ? formatDate(draft.billing.firstBillingDate)
                  : '—'
              }
            />
            <Row
              label="Payment"
              value={
                draft.payment?.method === 'stripe_link'
                  ? 'Stripe payment link sent'
                  : draft.payment?.method === 'card'
                    ? 'Card payment'
                    : draft.payment?.method === 'test_paid'
                      ? 'Marked as paid (test)'
                      : '—'
              }
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Users to invite</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ul className="divide-y">
            {(draft.users ?? []).map((u) => (
              <li key={u.id} className="flex justify-between py-2 text-sm">
                <span>
                  <span className="font-medium">{u.fullName}</span>
                  <span className="ml-2 text-muted-foreground">{u.email}</span>
                </span>
                {u.isPrimary ? (
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Primary
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          Activating will create the Stripe subscription, push data to ATS and
          Funnel, provision the Tenant, and send invitation emails to{' '}
          {(draft.users ?? []).length} user(s).
        </div>
      </div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={isActivating}
        >
          Back
        </Button>
        <Button type="button" onClick={onActivate} disabled={isActivating}>
          {isActivating ? 'Activating…' : 'Activate client'}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
