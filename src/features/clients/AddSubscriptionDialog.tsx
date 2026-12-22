import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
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
import { Textarea } from '@/components/ui/textarea';
import { useCreateSubscriptionMutation } from '@/features/clients/api';
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
import { parseApiError } from '@/lib/api/apiError';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import type { PriceType } from '@/types/domain';

const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  WEEKLY: '/wk',
  MONTHLY: '/mo',
  YEARLY: '/yr',
};

const schema = z.object({
  planId: z.string().min(1, 'Plan is required'),
  // Optional — `effectivePriceType` below always resolves a real value
  // whenever one exists, so this field is never actually required to
  // block submission. See that constant's own comment for why.
  priceType: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']).optional(),
  notes: z.string().optional(),
});

type Values = z.infer<typeof schema>;

interface AddSubscriptionDialogProps {
  /** OnboardingRequest uuid this Client Detail page is keyed on — used only
   * for this dialog's own cache-invalidation tag on submit. */
  clientId: string;
  /** The real `Client.id` — what the new subscription is actually created
   * against. Distinct from `clientId` above (see this component's own
   * comment) — the detail page's route param has always been the
   * OnboardingRequest's uuid, not the Client's. */
  realClientId: string;
  clientName: string;
  /** True when this Client already holds a non-terminal (pending/active/
   * paused/suspended) Main-category subscription — Primary Subscription
   * Rules (one Client, one active Main package at a time;
   * SubscriptionService.create()'s own server-side guard rejects this with
   * a 409 regardless). Main-category plans are hidden from the picker below
   * when true, so staff can't even select one the backend would reject —
   * Add-on plans stay fully available either way. */
  hasActiveMainPackage: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddSubscriptionDialog({
  clientId,
  realClientId,
  clientName,
  hasActiveMainPackage,
  open,
  onOpenChange,
}: AddSubscriptionDialogProps) {
  const dispatch = useAppDispatch();
  const { data: allPackagesRaw = [] } = useGetPackagesDropdownQuery();
  const { data: packageCategories = [] } = useGetPackageCategoriesDropdownQuery();
  const [createSubscription, { isLoading }] = useCreateSubscriptionMutation();

  const categoryById = useMemo(
    () => new Map(packageCategories.map((c) => [c.packageCategoryId, c])),
    [packageCategories],
  );

  // Primary Subscription Rules: once the Client already has an active Main
  // package, Main-category plans are removed from the picker entirely —
  // mirrors the backend's own create() guard so staff never see (and can't
  // submit) a choice that's guaranteed to 409. Add-on plans are never
  // filtered by this rule.
  const allPackages = useMemo(
    () =>
      hasActiveMainPackage
        ? allPackagesRaw.filter((p) => {
            const category = p.packageCategoryId ? categoryById.get(p.packageCategoryId) : undefined;
            return category?.isPrimary !== true;
          })
        : allPackagesRaw,
    [allPackagesRaw, categoryById, hasActiveMainPackage],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { planId: '', priceType: undefined, notes: '' },
  });

  const selectedPlanId = useWatch({ control, name: 'planId' });
  const selectedPriceType = useWatch({ control, name: 'priceType' });
  const selectedPlan = useMemo(
    () => allPackages.find((p) => p.id === selectedPlanId),
    [allPackages, selectedPlanId],
  );
  // Only the billing cycles this specific Plan actually has an active price
  // for — mirrors the same "no dead options" reasoning the old Product/Plan
  // cascade used, just one level flatter now that Plan is picked directly.
  const availablePriceTypes = useMemo(
    () => (selectedPlan?.pricing ?? []).filter((p) => p.priceValue > 0),
    [selectedPlan],
  );

  // Whatever the user explicitly picked, if it's still valid for the
  // CURRENTLY selected plan; otherwise that plan's own first available
  // tier — computed fresh every render rather than written back into form
  // state via `setValue`. Confirmed live (ChangePlanDialog, the same
  // pattern): forcing the cycle field's value programmatically before its
  // own dropdown has ever been opened gets silently reverted to '' a
  // render or two later by this Select, which would have made a
  // schema-required `priceType` impossible to submit in that state.
  // Deriving the effective value here instead — used for the submit
  // payload and the displayed label — is correct regardless of what the
  // Select's own internal value ends up being, and also naturally covers
  // "plan just changed, old cycle isn't offered anymore."
  const effectivePriceType: PriceType | undefined =
    selectedPriceType && availablePriceTypes.some((p) => p.priceType === selectedPriceType)
      ? selectedPriceType
      : availablePriceTypes[0]?.priceType;

  useEffect(() => {
    if (!open) return;
    reset({ planId: '', priceType: undefined, notes: '' });
  }, [open, reset]);

  const onSubmit = async (values: Values) => {
    if (!effectivePriceType) return;
    try {
      await createSubscription({
        clientId,
        realClientId,
        clientName,
        planId: values.planId,
        priceType: effectivePriceType,
        notes: values.notes,
      }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: 'Subscription created successfully.' }));
      onOpenChange(false);
    } catch (err) {
      const parsed = parseApiError(err, 'Could not create subscription.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const planLabel = (planId: string) => {
    const plan = allPackages.find((p) => p.id === planId);
    if (!plan) return '';
    const category = plan.packageCategoryId ? categoryById.get(plan.packageCategoryId) : undefined;
    const categoryLabel = category ? (category.isPrimary ? 'Main' : 'Add-on') : 'Uncategorized';
    return `${plan.name} (${categoryLabel})`;
  };

  // Radix only resolves a SelectItem's label once that item has actually
  // mounted (the dropdown opened at least once) — the cycle here is set
  // programmatically by handlePlanChange without ever opening this
  // dropdown, so relying on Radix's own label lookup left it showing the
  // placeholder despite a genuinely-selected value.
  const cycleLabel = (priceType: PriceType) => {
    const p = availablePriceTypes.find((pt) => pt.priceType === priceType);
    return p ? `${formatCurrency(p.priceValue)}${PRICE_TYPE_LABEL[p.priceType]}` : priceType;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add Subscription</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="as-plan">
              Plan <span className="text-destructive">*</span>
            </Label>
            {hasActiveMainPackage ? (
              <p className="text-xs text-muted-foreground">
                This client already has an active Main package — only Add-on plans are
                available here.
              </p>
            ) : null}
            <Controller
              name="planId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="as-plan">
                    <SelectValue placeholder="Select a plan">
                      {field.value ? planLabel(field.value) : 'Select plan…'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {allPackages.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {planLabel(p.id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.planId && <p className="text-xs text-destructive">{errors.planId.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="as-cycle">
              Billing Cycle <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="priceType"
              control={control}
              render={({ field }) => (
                <Select
                  // Radix Select's `value` must never be '' while controlled —
                  // '' is its own internal "nothing selected" sentinel, not a
                  // valid controlled value (same fix as ChangePlanDialog.tsx's
                  // identical pattern, which produced a confusing "Invalid
                  // enum value ... received ''" submit error).
                  value={effectivePriceType}
                  onValueChange={(value) => field.onChange(value === '' ? undefined : value)}
                  disabled={availablePriceTypes.length === 0}
                >
                  <SelectTrigger id="as-cycle">
                    <SelectValue placeholder="Select a billing cycle">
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

          <div className="space-y-1.5">
            <Label>Payment method</Label>
            <p className="text-xs text-muted-foreground">
              Billed automatically to the client's saved default card on file — no further
              payment step needed. If none is on file, this will show an error on submit.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="as-notes">Notes</Label>
            <Textarea
              id="as-notes"
              rows={4}
              placeholder="Optional notes about this subscription"
              className="resize-none"
              {...register('notes')}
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
              {isLoading ? 'Creating…' : 'Create Subscription'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
