import { zodResolver } from '@hookform/resolvers/zod';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { EmptyValue } from '@/components/EmptyValue';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
import { useGetUpdatePlanPreviewQuery, useUpdatePlanMutation } from '@/features/subscriptions/api';
import { LifecycleRuleList } from '@/features/subscriptions/LifecycleRuleList';
import { OptionCard } from '@/features/subscriptions/OptionCard';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrency, formatDate } from '@/lib/format';
import type { PriceType, Subscription } from '@/types/domain';

const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  WEEKLY: '/wk',
  MONTHLY: '/mo',
  YEARLY: '/yr',
};

// Mirrors the backend's own CARD_SURCHARGE_RATE (card-surcharge.ts) — kept
// as a literal here rather than imported since nothing currently exposes a
// shared constant across the two apps.
const CARD_SURCHARGE_RATE = 0.03;

/** currentBaseCents/currentSurchargeCents/newBaseCents/newSurchargeCents
 * are optional on UpdatePlanPreview — an un-redeployed backend omits them
 * entirely, which used to render as `$NaN` in the breakdown panel below.
 * When they're missing, back-derive the same split from the known total
 * and the fixed 3% rate instead of showing nothing meaningful. */
function deriveSurchargeSplit(totalCents: number): { baseCents: number; surchargeCents: number } {
  const baseCents = Math.round(totalCents / (1 + CARD_SURCHARGE_RATE));
  return { baseCents, surchargeCents: totalCents - baseCents };
}

const schema = z.object({
  planId: z.string().min(1, 'Plan is required'),
  // Optional — `effectivePriceType` below always resolves a real value
  // whenever one exists (the user's own pick if still valid for the
  // currently-selected plan, else that plan's first available tier), so
  // this field is never actually required to block submission. See that
  // constant's own comment for why.
  priceType: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']).optional(),
});

type Values = z.infer<typeof schema>;

export type ChangePlanIntent = 'upgrade' | 'downgrade';

interface ChangePlanDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which row menu action opened this dialog — "Upgrade Package" or
   * "Downgrade Package" (SubscriptionActionsMenu.tsx), now separate entries
   * rather than one combined "Upgrade / Downgrade" item. Narrows the plan
   * dropdown to only plans priced accordingly (>= current for upgrade, <
   * current for downgrade) and adjusts the title/description to match —
   * the backend still independently decides isUpgrade from the real prices
   * at submit time (resolveUpdatePlanTarget), so this is a UX narrowing
   * only, never a new source of truth. */
  intent: ChangePlanIntent;
}

/**
 * Upgrades or downgrades a Main-package subscription's Plan and/or billing
 * cycle in place — same Stripe subscription id. The Plan dropdown is
 * restricted to the exact same PackageCategory as the subscription's
 * current plan (the backend itself blocks any other target, 400), so staff
 * can never even pick an invalid one here. Billing is asymmetric by design
 * (subscription-plan-upgrade-downgrade.spec.md):
 * - **Upgrade** (target price >= current): billed off-session immediately,
 *   via Stripe's own proration invoice.
 * - **Downgrade** (strictly cheaper): NO charge now — deferred to the
 *   subscription's next billing date via a Stripe Subscription Schedule;
 *   the lower price simply takes over automatically from then on.
 * The preview is fetched fresh on every plan/cycle selection change and
 * commits nothing until Save. If a downgrade is already scheduled, the
 * dialog shows that instead of the form — only one plan change can be
 * pending at a time.
 */
export function ChangePlanDialog({ subscription, open, onOpenChange, intent }: ChangePlanDialogProps) {
  const dispatch = useAppDispatch();
  const { data: allPackages = [] } = useGetPackagesDropdownQuery();
  const { data: packageCategories = [] } = useGetPackageCategoriesDropdownQuery();
  const [updatePlan, { isLoading }] = useUpdatePlanMutation();

  const categoryByName = useMemo(
    () => new Map(packageCategories.map((c) => [c.name, c])),
    [packageCategories],
  );

  // Restricted to the exact same package-category family as the current
  // Main package — mirrors the backend's own stricter "same categoryId,
  // not just any Main" guard. The subscription's own current plan is
  // excluded too — picking it back as the "new" plan is a no-op the
  // backend itself already 400s on ("This is already this subscription's
  // current plan and billing cycle"), so it should never have been
  // selectable here in the first place. Matched by name (Subscription
  // carries no planId, only planName).
  const currentCategoryId = subscription?.packageCategoryName
    ? categoryByName.get(subscription.packageCategoryName)?.packageCategoryId
    : undefined;
  // A plan's own lowest advertised tier — close enough for narrowing this
  // dropdown to "plausibly an upgrade" vs "plausibly a downgrade" by intent.
  // The real isUpgrade/isDowngrade decision (exact cycle, card surcharge)
  // only ever happens server-side in resolveUpdatePlanTarget — this just
  // keeps staff from picking a plan that obviously doesn't match the action
  // they clicked.
  const lowestTierPrice = (pricing: { priceValue: number }[]): number =>
    Math.min(...pricing.filter((p) => p.priceValue > 0).map((p) => p.priceValue));
  const eligiblePlans = useMemo(
    () =>
      allPackages.filter((p) => {
        if (p.packageCategoryId !== currentCategoryId || p.name === subscription?.planName) {
          return false;
        }
        if (!subscription || p.pricing.length === 0) return true;
        const price = lowestTierPrice(p.pricing);
        return intent === 'upgrade' ? price >= subscription.amount : price < subscription.amount;
      }),
    [allPackages, currentCategoryId, subscription, intent],
  );

  const {
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { planId: '', priceType: undefined },
  });

  const selectedPlanId = useWatch({ control, name: 'planId' });
  const selectedPriceType = useWatch({ control, name: 'priceType' });
  const selectedPlan = useMemo(
    () => allPackages.find((p) => p.id === selectedPlanId),
    [allPackages, selectedPlanId],
  );
  // Upgrade/Downgrade billing cycles are Weekly/Monthly only — even for a
  // plan whose Payment Plan also offers Yearly (e.g. onboarding checkout),
  // a YEARLY tier must never appear in this dialog's own Billing Cycle
  // dropdown, since in-life plan changes on an existing subscription are
  // never yearly here.
  const availablePriceTypes = useMemo(
    () =>
      (selectedPlan?.pricing ?? []).filter((p) => p.priceValue > 0 && p.priceType !== 'YEARLY'),
    [selectedPlan],
  );

  // Whatever the user explicitly picked, if it's still valid for the
  // CURRENTLY selected plan; otherwise the plan's own configured
  // chargeCycle (Packages page "Charge Cycle" field) when that cycle is
  // actually offered, else just the first available tier — computed fresh
  // every render rather than written back into form state via `setValue`.
  // Confirmed live: forcing the cycle field's value programmatically
  // (before its own dropdown has ever been opened) gets silently reverted
  // to '' a render or two later by this Select — a real, observed 400 on
  // GET .../update-plan-preview from the stale cycle reaching the query,
  // and (worse) a schema-valid submit becoming impossible once required.
  // Deriving the effective value here instead — used for the query, the
  // submit payload, and the displayed label — is correct regardless of
  // what the Select's own internal value ends up being, and also
  // naturally covers "plan just changed, old cycle isn't offered anymore"
  // the same way. chargeCycle itself is purely a default/preselection
  // hint — Payment Plan's own pricing tiers remain the sole source of
  // truth for which cycles are selectable at all.
  const defaultPriceType: PriceType | undefined = availablePriceTypes.some(
    (p) => p.priceType === selectedPlan?.chargeCycle,
  )
    ? selectedPlan?.chargeCycle
    : availablePriceTypes[0]?.priceType;
  const effectivePriceType: PriceType | undefined =
    selectedPriceType && availablePriceTypes.some((p) => p.priceType === selectedPriceType)
      ? selectedPriceType
      : defaultPriceType;

  const hasPendingPlanChange = !!subscription?.pendingPlanChange;

  useEffect(() => {
    if (!open) return;
    reset({ planId: '', priceType: undefined });
  }, [open, reset]);

  const previewQ = useGetUpdatePlanPreviewQuery(
    { id: subscription?.id ?? '', planId: selectedPlanId, priceType: effectivePriceType, intent },
    { skip: !open || !subscription || !selectedPlanId || !effectivePriceType || hasPendingPlanChange },
  );
  // Defensive guards against stale-cache rendering: `skip: true` above
  // only prevents a NEW fetch — RTK Query's `data` deliberately keeps
  // whatever it last held (its own documented behavior), so `previewQ.data`
  // can still be a real, previous response even with nothing currently
  // selected (no plan picked yet, or the eligible-plans list is empty —
  // confirmed live: this rendered a fully-priced "Upgrade billing" section
  // with a real prorated-adjustment figure while the plan picker above it
  // showed no selection at all). `!selectedPlanId` must gate this
  // identically to the query's own `skip` condition above, not just rely on
  // `data` happening to be cleared. The `kind === intent` check guards the
  // separate "same subscription, intent just flipped" stale-cache race
  // (RTK Query cache keys are intent-scoped, but this still covers the one
  // render frame between opening with a new intent and the new query
  // resolving) — never render a response whose own `kind` doesn't match.
  const preview =
    selectedPlanId && previewQ.data?.kind === intent ? previewQ.data : undefined;

  const planLabel = (planId: string) => allPackages.find((p) => p.id === planId)?.name ?? '';

  const cycleLabel = (priceType: PriceType) => {
    const p = availablePriceTypes.find((pt) => pt.priceType === priceType);
    return p ? `${formatCurrency(p.priceValue)}${PRICE_TYPE_LABEL[p.priceType]}` : priceType;
  };

  const onSubmit = async (values: Values) => {
    if (!subscription || !effectivePriceType) return;
    try {
      await updatePlan({
        id: subscription.id,
        planId: values.planId,
        priceType: effectivePriceType,
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message:
            preview?.kind === 'downgrade'
              ? 'Downgrade scheduled — takes effect on the next billing date.'
              : 'Subscription plan updated.',
        }),
      );
      onOpenChange(false);
    } catch (err) {
      const parsed = parseApiError(err, 'Could not update the plan.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const saveLabel = !preview
    ? 'Save'
    : preview.kind === 'downgrade'
      ? 'Schedule downgrade'
      : `Save & bill ${formatCurrency(preview.prorationAmountCents / 100)}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{intent === 'upgrade' ? 'Upgrade package' : 'Downgrade package'}</DialogTitle>
          <DialogDescription>
            {intent === 'upgrade'
              ? "Upgrading bills the client's saved card immediately for the prorated difference. Takes effect right away."
              : 'Downgrading charges nothing today — the lower price takes effect automatically on the next billing date. The current plan stays active until then.'}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <div className="font-medium">
            {subscription?.clientName ?? <EmptyValue />} · {subscription?.planName ?? <EmptyValue />}
          </div>
          <div className="text-muted-foreground">
            {subscription
              ? `Current: ${formatCurrency(subscription.amount)} / ${subscription.billingCycle}`
              : ''}
          </div>
        </div>

        {hasPendingPlanChange && subscription?.pendingPlanChange ? (
          <>
            <Alert variant="warning">
              <AlertDescription>
                A downgrade to{' '}
                <span className="font-medium">{subscription.pendingPlanChange.planName}</span> is
                already scheduled, effective{' '}
                <span className="font-medium">
                  {formatDate(subscription.pendingPlanChange.effectiveAt)}
                </span>
                . Only one plan change can be pending at a time.
              </AlertDescription>
            </Alert>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-foreground">
                {intent === 'upgrade' ? 'Upgrade to' : 'Downgrade to'}
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {subscription ? (
                  <OptionCard
                    title={`Current — ${subscription.planName}`}
                    description="Current package"
                    selected={false}
                    onSelect={() => {}}
                    rows={[
                      {
                        label: 'Price',
                        value: `${formatCurrency(subscription.amount)}/${subscription.billingCycle}`,
                      },
                    ]}
                  />
                ) : null}

                {eligiblePlans.map((p) => {
                  const planPrice = lowestTierPrice(p.pricing);
                  return (
                    <OptionCard
                      key={p.id}
                      title={p.name}
                      description={intent === 'upgrade' ? 'Upgrade package' : 'Downgrade package'}
                      selected={selectedPlanId === p.id}
                      onSelect={() => setValue('planId', p.id, { shouldValidate: true })}
                      rows={[
                        {
                          label: 'Price',
                          value: Number.isFinite(planPrice)
                            ? `${formatCurrency(planPrice)}/mo`
                            : '—',
                        },
                      ]}
                    />
                  );
                })}
              </div>

              {eligiblePlans.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No {intent === 'upgrade' ? 'higher-priced' : 'lower-priced'} plans available in
                  this package category.
                </p>
              ) : null}
              {errors.planId && <p className="text-xs text-destructive">{errors.planId.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cp-cycle">
                Billing Cycle <span className="text-destructive">*</span>
              </Label>
              <Controller
                name="priceType"
                control={control}
                render={({ field }) => (
                  <Select
                    // Radix Select's `value` must never be '' while controlled
                    // — '' is its own internal sentinel for "nothing
                    // selected"/placeholder, not a valid controlled value, and
                    // passing it can desync Radix's internal state from what's
                    // displayed. Pass `undefined` instead when nothing is
                    // resolved yet, same as SelectValue's own placeholder path.
                    value={effectivePriceType}
                    onValueChange={(value) => {
                      // Defensive: never let an empty-string change event (if
                      // Radix ever emits one, e.g. on an internal clear) reach
                      // react-hook-form — z.enum([...]).optional() only
                      // tolerates `undefined`, not '', and previously let ''
                      // through straight to field.onChange, producing the
                      // "Invalid enum value ... received ''" submit error.
                      field.onChange(value === '' ? undefined : value);
                    }}
                    disabled={availablePriceTypes.length === 0}
                  >
                    <SelectTrigger id="cp-cycle">
                      <SelectValue placeholder="Select billing cycle…">
                        {effectivePriceType ? cycleLabel(effectivePriceType) : 'Select billing cycle…'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {availablePriceTypes.map((p) => (
                        <SelectItem key={p.priceType} value={p.priceType}>
                          {formatCurrency(p.priceValue)}
                          {PRICE_TYPE_LABEL[p.priceType]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.priceType && (
                <p className="text-xs text-destructive">{errors.priceType.message}</p>
              )}
            </div>

            {preview ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-foreground">
                  {preview.kind === 'upgrade' ? 'Upgrade billing' : 'Downgrade schedule'}
                </p>
                <Alert variant={preview.kind === 'upgrade' ? 'success' : 'warning'}>
                  {preview.kind === 'upgrade' ? (
                    <TrendingUp className="h-4 w-4" />
                  ) : (
                    <TrendingDown className="h-4 w-4" />
                  )}
                  <AlertDescription>
                    <span className="font-medium">
                      {preview.kind === 'upgrade'
                        ? 'Upgrade takes effect immediately'
                        : 'Downgrade will not take effect immediately'}
                    </span>
                    <br />
                    {preview.kind === 'upgrade'
                      ? 'The customer receives access to the upgraded package immediately. Stripe calculates the prorated billing adjustment for the remaining portion of the current billing period.'
                      : 'The customer has already paid for the current billing period. Current access will continue until the end of that period.'}
                  </AlertDescription>
                </Alert>

                <LifecycleRuleList
                  rows={
                    preview.kind === 'upgrade'
                      ? [
                          {
                            label: 'Current package',
                            value: `${subscription?.planName ?? '—'} — ${formatCurrency(preview.currentAmountCents / 100)}`,
                          },
                          {
                            label: 'New package',
                            value: `${planLabel(selectedPlanId)} — ${formatCurrency(preview.newAmountCents / 100)}`,
                          },
                          { label: 'Upgrade date', value: formatDate(new Date()) },
                          {
                            label: 'Prorated adjustment',
                            value: formatCurrency(preview.prorationAmountCents / 100),
                          },
                          {
                            label: 'Next billing date',
                            value: subscription?.nextBillingDate
                              ? formatDate(subscription.nextBillingDate)
                              : '—',
                          },
                          { label: 'Next renewal', value: formatCurrency(preview.newAmountCents / 100) },
                        ]
                      : [
                          {
                            label: 'Current package',
                            value: `${subscription?.planName ?? '—'} — ${formatCurrency(preview.currentAmountCents / 100)}`,
                          },
                          { label: 'Downgrade requested', value: formatDate(new Date()) },
                          { label: 'Current package access', value: `Until ${formatDate(preview.effectiveAt)}` },
                          {
                            label: 'New package starts',
                            value: formatDate(preview.effectiveAt),
                          },
                          { label: 'Next charge', value: formatCurrency(preview.newAmountCents / 100) },
                          { label: 'Proration / refund', value: 'None' },
                        ]
                  }
                />

                {/* Every amount above already has a 3% card-processing
                    surcharge folded in (same surcharge PaymentStep.tsx's own
                    onboarding checkout discloses) — shown as its own
                    labeled breakdown here instead of silently, so it's clear
                    why e.g. a $6,000 package reads as $6,180. The backend
                    may not yet return the *BaseCents/*SurchargeCents split
                    (older/not-redeployed servers) — fall back to deriving it
                    from the known total + fixed rate rather than show
                    `$NaN`. */}
                {(() => {
                  const current =
                    preview.currentBaseCents !== undefined && preview.currentSurchargeCents !== undefined
                      ? { baseCents: preview.currentBaseCents, surchargeCents: preview.currentSurchargeCents }
                      : deriveSurchargeSplit(preview.currentAmountCents);
                  const next =
                    preview.newBaseCents !== undefined && preview.newSurchargeCents !== undefined
                      ? { baseCents: preview.newBaseCents, surchargeCents: preview.newSurchargeCents }
                      : deriveSurchargeSplit(preview.newAmountCents);
                  return (
                <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                  <p className="mb-1.5 font-semibold text-foreground">Price breakdown (incl. 3% card fee)</p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Current package price</span>
                      <span className="tabular-nums">{formatCurrency(current.baseCents / 100)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Current card processing fee (3%)</span>
                      <span className="tabular-nums">{formatCurrency(current.surchargeCents / 100)}</span>
                    </div>
                    <div className="flex justify-between border-t pt-1 font-medium text-foreground">
                      <span>Current total</span>
                      <span className="tabular-nums">{formatCurrency(preview.currentAmountCents / 100)}</span>
                    </div>
                    <div className="mt-2 flex justify-between text-muted-foreground">
                      <span>New package price</span>
                      <span className="tabular-nums">{formatCurrency(next.baseCents / 100)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>New card processing fee (3%)</span>
                      <span className="tabular-nums">{formatCurrency(next.surchargeCents / 100)}</span>
                    </div>
                    <div className="flex justify-between border-t pt-1 font-medium text-foreground">
                      <span>New total</span>
                      <span className="tabular-nums">{formatCurrency(preview.newAmountCents / 100)}</span>
                    </div>
                  </div>
                </div>
                  );
                })()}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">
                {intent === 'upgrade' ? 'Upgrade rules' : 'Downgrade rules'}
              </p>
              <LifecycleRuleList
                rows={
                  intent === 'upgrade'
                    ? [
                        { label: 'Effective date', value: 'Immediately' },
                        { label: 'Existing paid period', value: 'Prorated' },
                        { label: 'Billing date', value: 'Does not change' },
                        { label: 'Stripe subscription', value: 'Existing subscription is modified' },
                      ]
                    : [
                        { label: 'Effective date', value: 'Next billing date' },
                        { label: 'Current package', value: 'Remains active until period end' },
                        { label: 'Refund', value: 'None' },
                        { label: 'Proration', value: 'None' },
                        { label: 'Billing date', value: 'Remains unchanged' },
                      ]
                }
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading || !selectedPlanId || !effectivePriceType}>
                {isLoading ? 'Saving…' : saveLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
