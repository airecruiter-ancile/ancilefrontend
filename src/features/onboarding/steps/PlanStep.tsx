import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useGetPlansQuery, useGetProductsQuery } from '@/features/products/api';
import { formatCurrency } from '@/lib/format';
import type { Plan, ProductId } from '@/types/domain';

import { planSchema, type PlanFormInput } from '../schemas';
import type { PlanSection } from '../types';

interface PlanStepProps {
  initial?: PlanSection;
  productIds: ProductId[];
  onSubmit: (values: PlanFormInput) => void;
  onBack: () => void;
}

export function PlanStep({ initial, productIds, onSubmit, onBack }: PlanStepProps) {
  const { data: plans = [] } = useGetPlansQuery(productIds);
  const { data: productsList = [] } = useGetProductsQuery();

  const eligiblePlans = useMemo(
    () => plans.filter((p) => productIds.includes(p.productId)),
    [plans, productIds],
  );

  const form = useForm({
    resolver: zodResolver(planSchema),
    defaultValues: {
      planId: initial?.planId ?? eligiblePlans[0]?.id ?? '',
      notes: initial?.notes ?? '',
    },
  });

  const { register, handleSubmit, control, watch, formState: { errors } } = form;

  const selectedPlanId = watch('planId');
  const selectedPlan: Plan | undefined = eligiblePlans.find((p) => p.id === selectedPlanId);
  const productName = selectedPlan
    ? productsList.find((p) => p.id === selectedPlan.productId)?.name
    : undefined;

  const handleFormSubmit = handleSubmit((values) => {
    const plan = eligiblePlans.find((p) => p.id === values.planId);
    onSubmit({ ...values, planType: plan?.planType ?? 'monthly' });
  });

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Select plan</h2>
        <p className="text-sm text-muted-foreground">
          Only plans linked to the products you selected are shown.
        </p>
      </div>

      {eligiblePlans.length === 0 ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No plans are configured for the product mix you chose. Go back and
          adjust the product selection, or ask Product to publish a plan first.
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="plan-select">Plan *</Label>
            <Controller
              name="planId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="plan-select">
                    <SelectValue placeholder="Select a plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {eligiblePlans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.planType === 'monthly' ? 'Monthly' : 'Annual'}) —{' '}
                        {formatCurrency(p.price)}/{p.planType === 'monthly' ? 'mo' : 'yr'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.planId ? (
              <p className="text-xs font-medium text-destructive">
                {errors.planId.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan-notes">Plan notes (optional)</Label>
            <Textarea
              id="plan-notes"
              rows={3}
              placeholder="Any special pricing or notes for this client"
              {...register('notes')}
            />
          </div>

          {selectedPlan ? (
            <div className="rounded-lg border bg-muted/40 p-4 text-sm">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Summary
              </div>
              <SummaryRow label="Product" value={productName ?? '—'} />
              <SummaryRow label="Plan" value={selectedPlan.name} />
              <SummaryRow
                label="Billing type"
                value={selectedPlan.planType === 'monthly' ? 'Monthly' : 'Annual'}
              />
              <SummaryRow
                label="Price"
                value={`${formatCurrency(selectedPlan.price)} / ${selectedPlan.planType === 'monthly' ? 'mo' : 'yr'}`}
              />
              <SummaryRow
                label="Usage limit"
                value={
                  selectedPlan.usageLimit === 'unlimited'
                    ? 'Unlimited'
                    : `${selectedPlan.usageLimit.toLocaleString()} / month`
                }
              />
            </div>
          ) : null}
        </>
      )}

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={eligiblePlans.length === 0}>
          Next
        </Button>
      </div>
    </form>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
