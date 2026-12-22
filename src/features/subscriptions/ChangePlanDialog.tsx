import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Loader2, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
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
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
import {
  useGetPackagesDropdownQuery,
  useGetPackagesStripeStatusQuery,
} from '@/features/products/api';
import { useGetUpdatePlanPreviewQuery, useUpdatePlanMutation } from '@/features/subscriptions/api';
import { LifecycleRuleList } from '@/features/subscriptions/LifecycleRuleList';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrency, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PriceType, Subscription } from '@/types/domain';

const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  WEEKLY: '/wk',
  MONTHLY: '/mo',
  YEARLY: '/yr',
};

const PRICE_TYPE_FULL_LABEL: Record<PriceType, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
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
  // What the client pays now: Stripe's amount when the subscription is
  // billed there at its own price (e.g. migrated from ATS) — the same
  // "current" the backend decides upgrade vs downgrade against.
  const currentAmount = subscription?.amountBreakdown?.stripePrice
    ? subscription.amountBreakdown.recurringTotal
    : (subscription?.amount ?? 0);
  const lowestTierPrice = (pricing: { priceValue: number }[]): number =>
    Math.min(...pricing.filter((p) => p.priceValue > 0).map((p) => p.priceValue));
  const candidatePlans = useMemo(
    () =>
      allPackages.filter((p) => {
        if (p.packageCategoryId !== currentCategoryId || p.name === subscription?.planName) {
          return false;
        }
        if (!subscription || p.pricing.length === 0) return true;
        const price = lowestTierPrice(p.pricing);
        return intent === 'upgrade' ? price >= currentAmount : price < currentAmount;
      }),
    [allPackages, currentCategoryId, subscription, intent, currentAmount],
  );
  // 2026-12-17 — a package whose Stripe product isn't in the connected Stripe
  // account (e.g. only in the sandbox while BM uses the live key) can't be
  // billed: not offered. Until the check answers, nothing is hidden.
  const { data: stripeStatus } = useGetPackagesStripeStatusQuery(undefined, { skip: !open });
  const eligiblePlans = candidatePlans.filter((p) => stripeStatus?.packages[p.id] !== false);
  const hiddenForStripe = candidatePlans.length - eligiblePlans.length;

  const {
    handleSubmit,
    control,
    reset,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { planId: '', priceType: undefined },
  });

  const selectedPlanId = useWatch({ control, name: 'planId' });
  const selectedPriceType = useWatch({ control, name: 'priceType' });
  // 2026-10-26 — plan and cycle are now picked together, by clicking one
  // specific price row inside a package's own card (see the per-package
  // card rendering below), so there's no longer an intermediate "plan
  // picked, cycle still unresolved" state to guess a default for the way
  // the old standalone Billing Cycle dropdown had to. Whatever cycle the
  // click set is simply the effective one.
  const effectivePriceType: PriceType | undefined = selectedPriceType;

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
      <DialogContent className="max-h-[calc(var(--vh)*85)] overflow-y-auto sm:max-w-3xl">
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
              ? `Current: ${formatCurrency(currentAmount)} / ${subscription.billingCycle}`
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
                  // Plain, non-interactive — this is a reference card, not
                  // a choice. Deliberately NOT OptionCard (a real <button>,
                  // shared with CancelSubscriptionDialog's genuinely
                  // clickable options): that button still took focus/hover
                  // styling on click even with a no-op onSelect, making the
                  // current package look selectable when it never was.
                  <div className="flex cursor-default flex-col gap-2 rounded-lg border bg-muted/40 p-3 text-left text-xs opacity-75">
                    <div className="font-semibold text-foreground">
                      Current — {subscription.planName}
                    </div>
                    <p className="text-muted-foreground">
                      Current package · Billed {subscription.billingCycle}
                    </p>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t pt-2">
                      <span className="text-muted-foreground">Price</span>
                      <span className="font-semibold">
                        {formatCurrency(currentAmount)}/{subscription.billingCycle}
                      </span>
                    </div>
                  </div>
                ) : null}

                {/* 2026-10-26, explicit user decision — each package's own
                    available billing cycles (Weekly/Monthly, same YEARLY
                    exclusion the old standalone dropdown already enforced)
                    are now clickable rows INSIDE that package's own card,
                    replacing the separate "Billing Cycle" dropdown below it
                    entirely. Clicking a price picks the plan AND the cycle
                    together in one action. */}
                {eligiblePlans.map((p) => {
                  const cardPriceTypes = p.pricing.filter(
                    (pt) => pt.priceValue > 0 && pt.priceType !== 'YEARLY',
                  );
                  // Same "Payment Plan" cue the Packages list page shows
                  // (PlansPage.tsx's deriveBillingCycle) — so a package
                  // billed weekly-only, monthly-only, or both reads clearly
                  // here too, not just as separate price buttons below.
                  // Replaces the generic "Upgrade/Downgrade package" text
                  // entirely — the billing cycle is the useful information.
                  const billingCycleLabel = cardPriceTypes
                    .map((pt) => PRICE_TYPE_FULL_LABEL[pt.priceType])
                    .join(' / ');
                  return (
                    <div
                      key={p.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 text-left text-xs transition-colors border-border"
                    >
                      <div className="font-semibold text-foreground">{p.name}</div>
                      <p className="text-muted-foreground">
                        {billingCycleLabel ? `Billed ${billingCycleLabel}` : 'No pricing available'}
                      </p>
                      <div className="mt-auto flex gap-1.5 border-t pt-2">
                        {cardPriceTypes.length === 0 ? (
                          <span className="text-muted-foreground">No pricing available</span>
                        ) : (
                          cardPriceTypes.map((pt) => {
                            const isSelected = selectedPlanId === p.id && selectedPriceType === pt.priceType;
                            return (
                              <button
                                key={pt.priceType}
                                type="button"
                                onClick={() => {
                                  if (isSelected) {
                                    // Unselecting is a choice, not a mistake: back to
                                    // nothing picked, with no "Plan is required".
                                    setValue('planId', '');
                                    setValue('priceType', undefined);
                                    clearErrors();
                                  } else {
                                    setValue('planId', p.id, { shouldValidate: true });
                                    setValue('priceType', pt.priceType, { shouldValidate: true });
                                  }
                                }}
                                className={cn(
                                  'flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1.5 font-semibold transition-colors',
                                  isSelected
                                    ? 'border-primary bg-primary/5 text-primary'
                                    : 'border-transparent hover:border-primary/50',
                                )}
                              >
                                <span>
                                  {formatCurrency(pt.priceValue)}
                                  {PRICE_TYPE_LABEL[pt.priceType]}
                                </span>
                                {isSelected ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {eligiblePlans.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No {intent === 'upgrade' ? 'higher-priced' : 'lower-priced'} plans available in
                  this package category.
                </p>
              ) : null}
              {hiddenForStripe > 0 && stripeStatus ? (
                <p className="text-xs text-muted-foreground">
                  {hiddenForStripe} {hiddenForStripe === 1 ? 'package' : 'packages'} not shown — not
                  set up in the {stripeStatus.stripeMode} Stripe account yet.
                </p>
              ) : null}
              {errors.planId && <p className="text-xs text-destructive">{errors.planId.message}</p>}
              {errors.priceType && (
                <p className="text-xs text-destructive">{errors.priceType.message}</p>
              )}
            </div>

            {/* 2026-12-17 — nothing at all used to show here when the
                preview failed or came back as the other kind (UAT: migrated
                subscriptions); now it says why. */}
            {selectedPlanId && effectivePriceType && !preview ? (
              previewQ.isFetching ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Working out the price change…
                </p>
              ) : previewQ.isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    {parseApiError(previewQ.error, 'Could not preview this change.').message}
                  </AlertDescription>
                </Alert>
              ) : previewQ.data ? (
                <Alert variant="warning">
                  <AlertDescription>
                    Compared with what the client pays now (
                    {formatCurrency(previewQ.data.currentAmountCents / 100)}), this is a{' '}
                    {previewQ.data.kind}. Use “
                    {previewQ.data.kind === 'upgrade' ? 'Upgrade package' : 'Downgrade package'}”
                    instead.
                  </AlertDescription>
                </Alert>
              ) : null
            ) : null}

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

                {/* The gap the surcharge breakdown above never closes: it
                    shows Current total and New total as two separate
                    stacks, but never shows how they combine into the
                    single prorationAmountCents figure on the Save button —
                    which is NOT newAmountCents-currentAmountCents (that
                    ignores how much of the current billing period is
                    already used). Stripe's real proration instead credits
                    the unused time left on the current plan and charges
                    for the new plan's remaining time in the same period;
                    those two time-weighted amounts are what actually net
                    to the Save-button figure. Optional fields — omitted by
                    an older/not-yet-redeployed backend — so this section
                    only renders once they're present. */}
                {preview.kind === 'upgrade' &&
                preview.unusedTimeCreditCents !== undefined &&
                preview.remainingTimeChargeCents !== undefined ? (
                  <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                    <p className="mb-2 font-semibold text-foreground">
                      How the {formatCurrency(preview.prorationAmountCents / 100)} charge is calculated
                    </p>
                    {/* 2026-10-26, explicit user ask — spell out the actual
                        days-remaining math behind each amount (new daily
                        rate x days remaining = charge, old daily rate x
                        days remaining = credit) so a non-technical reader
                        can verify the two circled numbers by hand, not just
                        see them appear unexplained. Only renders when the
                        backend's day-count fields are present (older/not-
                        yet-redeployed backends omit them — the plain +/-
                        rows above still render either way). */}
                    {preview.totalDaysInPeriod !== undefined && preview.remainingDays !== undefined ? (
                      <div className="mb-2 space-y-1 rounded border border-dashed bg-background/60 px-2 py-1.5 text-muted-foreground">
                        <p>
                          {preview.remainingDays} of {preview.totalDaysInPeriod} days left in the current
                          billing period ({formatDate(new Date())} to{' '}
                          {subscription?.nextBillingDate ? formatDate(subscription.nextBillingDate) : '—'}).
                        </p>
                        <p>
                          New package: {formatCurrency(preview.newAmountCents / 100)} ÷ {preview.totalDaysInPeriod}{' '}
                          days = {formatCurrency(preview.newAmountCents / 100 / preview.totalDaysInPeriod)}/day ×{' '}
                          {preview.remainingDays} days remaining ={' '}
                          <span className="font-medium text-foreground">
                            {formatCurrency(preview.remainingTimeChargeCents / 100)}
                          </span>
                        </p>
                        <p>
                          Current package: {formatCurrency(preview.currentAmountCents / 100)} ÷{' '}
                          {preview.totalDaysInPeriod} days ={' '}
                          {formatCurrency(preview.currentAmountCents / 100 / preview.totalDaysInPeriod)}/day ×{' '}
                          {preview.remainingDays} days remaining ={' '}
                          <span className="font-medium text-foreground">
                            {formatCurrency(preview.unusedTimeCreditCents / 100)} credit
                          </span>
                        </p>
                      </div>
                    ) : null}
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-muted-foreground">
                        <span>Charge for new package (remaining time this period)</span>
                        <span className="shrink-0 tabular-nums text-foreground">
                          +{formatCurrency(preview.remainingTimeChargeCents / 100)}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 text-muted-foreground">
                        <span>Credit for unused time on current package</span>
                        <span className="shrink-0 tabular-nums text-foreground">
                          -{formatCurrency(preview.unusedTimeCreditCents / 100)}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 border-t pt-1.5 font-semibold text-foreground">
                        <span>Amount due today</span>
                        <span className="shrink-0 tabular-nums">
                          {formatCurrency(preview.prorationAmountCents / 100)}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-muted-foreground">
                      This is not simply the new package price minus the current package price — it
                      accounts for the time already used in the current billing period.
                    </p>
                  </div>
                ) : null}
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
              <Button
                type="submit"
                disabled={isLoading || !selectedPlanId || !effectivePriceType || !preview}
              >
                {isLoading ? 'Saving…' : saveLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
