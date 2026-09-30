import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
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
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrency, formatDate } from '@/lib/format';
import type { PriceType, Subscription } from '@/types/domain';

const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  WEEKLY: '/wk',
  MONTHLY: '/mo',
  YEARLY: '/yr',
};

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

interface ChangePlanDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
export function ChangePlanDialog({ subscription, open, onOpenChange }: ChangePlanDialogProps) {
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
  const eligiblePlans = useMemo(
    () =>
      allPackages.filter(
        (p) => p.packageCategoryId === currentCategoryId && p.name !== subscription?.planName,
      ),
    [allPackages, currentCategoryId, subscription?.planName],
  );

  const {
    handleSubmit,
    control,
    reset,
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
  const availablePriceTypes = useMemo(
    () => (selectedPlan?.pricing ?? []).filter((p) => p.priceValue > 0),
    [selectedPlan],
  );

  // Whatever the user explicitly picked, if it's still valid for the
  // CURRENTLY selected plan; otherwise that plan's own first available
  // tier — computed fresh every render rather than written back into form
  // state via `setValue`. Confirmed live: forcing the cycle field's value
  // programmatically (before its own dropdown has ever been opened) gets
  // silently reverted to '' a render or two later by this Select — a real,
  // observed 400 on GET .../update-plan-preview from the stale cycle
  // reaching the query, and (worse) a schema-valid submit becoming
  // impossible once required. Deriving the effective value here instead —
  // used for the query, the submit payload, and the displayed label — is
  // correct regardless of what the Select's own internal value ends up
  // being, and also naturally covers "plan just changed, old cycle isn't
  // offered anymore" the same way.
  const effectivePriceType: PriceType | undefined =
    selectedPriceType && availablePriceTypes.some((p) => p.priceType === selectedPriceType)
      ? selectedPriceType
      : availablePriceTypes[0]?.priceType;

  const hasPendingPlanChange = !!subscription?.pendingPlanChange;

  useEffect(() => {
    if (!open) return;
    reset({ planId: '', priceType: undefined });
  }, [open, reset]);

  const previewQ = useGetUpdatePlanPreviewQuery(
    { id: subscription?.id ?? '', planId: selectedPlanId, priceType: effectivePriceType },
    { skip: !open || !subscription || !selectedPlanId || !effectivePriceType || hasPendingPlanChange },
  );
  const preview = previewQ.data;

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
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Change plan</DialogTitle>
          <DialogDescription>
            Upgrading bills the client&apos;s saved card immediately for the prorated difference.
            Downgrading charges nothing today — the lower price takes effect automatically on the
            next billing date.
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
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              A downgrade to{' '}
              <span className="font-medium">{subscription.pendingPlanChange.planName}</span> is
              already scheduled, effective{' '}
              <span className="font-medium">
                {formatDate(subscription.pendingPlanChange.effectiveAt)}
              </span>
              . Only one plan change can be pending at a time.
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="cp-plan">
                New plan <span className="text-destructive">*</span>
              </Label>
              <Controller
                name="planId"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="cp-plan">
                      <SelectValue placeholder="Select plan…">
                        {field.value ? planLabel(field.value) : 'Select plan…'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {eligiblePlans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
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
                    value={effectivePriceType ?? ''}
                    onValueChange={field.onChange}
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
              <div className="space-y-1 rounded-md border bg-muted/40 px-3 py-2 text-xs">
                <div>Current price: {formatCurrency(preview.currentAmountCents / 100)}</div>
                <div>New price: {formatCurrency(preview.newAmountCents / 100)}</div>
                {preview.kind === 'upgrade' ? (
                  <div className="font-medium">
                    Charged today: {formatCurrency(preview.prorationAmountCents / 100)}
                  </div>
                ) : (
                  <div className="font-medium">
                    Nothing charged today — takes effect {formatDate(preview.effectiveAt)}.
                  </div>
                )}
              </div>
            ) : null}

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
