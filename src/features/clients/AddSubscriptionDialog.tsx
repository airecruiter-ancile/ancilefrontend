import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import { useCreateSubscriptionMutation } from '@/features/clients/api';
import { useGetPackagesDropdownQuery, useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import type { BillingCycle, PriceType, ProductId } from '@/types/domain';

const BILLING_CYCLES: { value: BillingCycle; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
];

// This dialog only offers monthly/annual (its own BillingCycle type has no
// 'weekly') — a Package's WEEKLY pricing tier, if any, is simply not offered
// here, same as PackageStep.tsx skipping cycles a caller doesn't support.
const PRICE_TYPE_TO_CYCLE: Partial<Record<PriceType, BillingCycle>> = {
  MONTHLY: 'monthly',
  YEARLY: 'annual',
};

interface PlanOption {
  /** Real Package UUID (`/packages`) — Plans are no longer a separate
   * per-product catalogue; a "plan" here is just a Package priced for the
   * selected billing cycle. */
  id: string;
  name: string;
  price: number;
}

const schema = z.object({
  productId: z.enum(
    ['manual-recruitment', 'ai-recruitment', 'video-interview'],
    { required_error: 'Product is required' },
  ),
  planId: z.string().min(1, 'Plan is required'),
  billingCycle: z.enum(['monthly', 'annual']),
  startDate: z.string().min(1, 'Start date is required'),
  notes: z.string().optional(),
});

type Values = z.infer<typeof schema>;

interface AddSubscriptionDialogProps {
  clientId: string;
  clientName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddSubscriptionDialog({
  clientId,
  clientName,
  open,
  onOpenChange,
}: AddSubscriptionDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const { data: allProducts = [] } = useGetProductsQuery();
  const { data: allPackages = [] } = useGetPackagesDropdownQuery();
  const [createSubscription, { isLoading }] = useCreateSubscriptionMutation();

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      productId: 'ai-recruitment',
      planId: '',
      billingCycle: 'monthly',
      startDate: '',
      notes: '',
    },
  });

  const selectedProductId = useWatch({ control, name: 'productId' });
  const selectedBillingCycle = useWatch({ control, name: 'billingCycle' });

  // A "plan" is a Package that bundles the selected product, priced for the
  // selected billing cycle — Packages (not a separate per-product Plan
  // catalogue) are the real, backend-synced source of pricing.
  const filteredPlans = useMemo<PlanOption[]>(() => {
    const product = allProducts.find((p) => p.id === selectedProductId);
    if (!product) return [];
    const options: PlanOption[] = [];
    for (const pkg of allPackages) {
      if (!pkg.products.some((pp) => pp.productId === product.backendId)) continue;
      const pricing = pkg.pricing.find(
        (pr) => PRICE_TYPE_TO_CYCLE[pr.priceType] === selectedBillingCycle && pr.priceValue > 0,
      );
      if (pricing) options.push({ id: pkg.id, name: pkg.name, price: pricing.priceValue });
    }
    return options;
  }, [allProducts, allPackages, selectedProductId, selectedBillingCycle]);

  // Reset plan when product changes
  useEffect(() => {
    setValue('planId', '');
  }, [selectedProductId, setValue]);

  useEffect(() => {
    if (!open) return;
    reset({
      productId: 'ai-recruitment',
      planId: '',
      billingCycle: 'monthly',
      startDate: '',
      notes: '',
    });
  }, [open, reset]);

  const onSubmit = async (values: Values) => {
    const plan = filteredPlans.find((p) => p.id === values.planId);
    const product = allProducts.find((p) => p.id === values.productId);
    if (!plan || !product) return;
    try {
      await createSubscription({
        clientId,
        clientName,
        productId: values.productId as ProductId,
        productName: product.name,
        planId: plan.id,
        planName: plan.name,
        amount: plan.price,
        billingCycle: values.billingCycle as BillingCycle,
        startDate: values.startDate,
        notes: values.notes,
        actor: session?.displayName ?? 'BM Admin',
      }).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: 'Subscription created successfully.' }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not create subscription.' }),
      );
    }
  };

  const planLabel = (planId: string) => {
    const plan = filteredPlans.find((p) => p.id === planId);
    if (!plan) return '';
    const price = selectedBillingCycle === 'annual'
      ? `${formatCurrency(plan.price)}/yr`
      : `${formatCurrency(plan.price)}/mo`;
    return `${plan.name} — ${price}`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add Subscription</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">

          {/* Row 1: Product + Plan */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="as-product">
                Product <span className="text-destructive">*</span>
              </Label>
              <Controller
                name="productId"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="as-product">
                      <SelectValue placeholder="Select product…" />
                    </SelectTrigger>
                    <SelectContent>
                      {allProducts.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.productId && (
                <p className="text-xs text-destructive">{errors.productId.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="as-plan">
                Plan <span className="text-destructive">*</span>
              </Label>
              <Controller
                name="planId"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={filteredPlans.length === 0}
                  >
                    <SelectTrigger id="as-plan">
                      <SelectValue placeholder="Select plan…">
                        {field.value ? planLabel(field.value) : 'Select plan…'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {filteredPlans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} —{' '}
                          {selectedBillingCycle === 'annual'
                            ? formatCurrency(p.price) + '/yr'
                            : formatCurrency(p.price) + '/mo'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.planId && (
                <p className="text-xs text-destructive">{errors.planId.message}</p>
              )}
            </div>
          </div>

          {/* Row 2: Billing Cycle + Start Date */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="as-cycle">
                Billing Cycle <span className="text-destructive">*</span>
              </Label>
              <Controller
                name="billingCycle"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="as-cycle">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BILLING_CYCLES.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="as-start-date">
                Start Date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="as-start-date"
                type="date"
                {...register('startDate')}
              />
              {errors.startDate && (
                <p className="text-xs text-destructive">{errors.startDate.message}</p>
              )}
            </div>
          </div>

          {/* Notes */}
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
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Creating…' : 'Create Subscription'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
