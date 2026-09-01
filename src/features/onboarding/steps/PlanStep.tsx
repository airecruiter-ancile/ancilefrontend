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
import { useGetPackagesQuery, useGetProductsQuery } from '@/features/products/api';
import { formatCurrency } from '@/lib/format';
import type { ProductId } from '@/types/domain';

import { planSchema, type PlanFormInput } from '../schemas';
import type { PlanSection } from '../types';

interface PlanStepProps {
  initial?: PlanSection;
  productIds: ProductId[];
  backendProductIds: string[];
  onSubmit: (values: PlanFormInput) => void;
  onBack: () => void;
}

export function PlanStep({ initial, productIds: _productIds, backendProductIds, onSubmit, onBack }: PlanStepProps) {
  const { data: packages = [] } = useGetPackagesQuery({
    include_inactive: false,
    ...(backendProductIds.length > 0 ? { product_id: backendProductIds } : {}),
  });
  const { data: productsList = [] } = useGetProductsQuery();

  const backendProductIdSet = useMemo(() => new Set(backendProductIds), [backendProductIds]);

  // Keep packages that include at least one of the selected products
  const eligiblePackages = useMemo(
    () =>
      packages.filter((pkg) =>
        pkg.products.some((pp) => backendProductIdSet.has(pp.productId)),
      ),
    [packages, backendProductIdSet],
  );

  const form = useForm({
    resolver: zodResolver(planSchema),
    defaultValues: {
      planId: initial?.planId ?? '',
      notes: initial?.notes ?? '',
    },
  });

  const { register, handleSubmit, control, watch, formState: { errors } } = form;

  const selectedPackageId = watch('planId');
  const selectedPackage = eligiblePackages.find((pkg) => pkg.id === selectedPackageId);

  // Resolve included product names for the summary
  const selectedProductNames = useMemo(() => {
    if (!selectedPackage) return [];
    return selectedPackage.products
      .map((pp) => productsList.find((p) => p.backendId === pp.productId)?.name)
      .filter(Boolean) as string[];
  }, [selectedPackage, productsList]);

  const handleFormSubmit = handleSubmit((values) => {
    const pkg = eligiblePackages.find((p) => p.id === values.planId);
    const planType =
      pkg && (!pkg.monthlyPrice || pkg.monthlyPrice <= 0) && pkg.annualPrice && pkg.annualPrice > 0
        ? 'annual'
        : 'monthly';
    onSubmit({ ...values, planType });
  });

  function packageLabel(pkg: (typeof eligiblePackages)[0]): string {
    const parts: string[] = [pkg.name];
    if (pkg.monthlyPrice > 0) parts.push(`${formatCurrency(pkg.monthlyPrice)}/mo`);
    if (pkg.annualPrice && pkg.annualPrice > 0) parts.push(`${formatCurrency(pkg.annualPrice)}/yr`);
    return parts.join(' — ');
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Select package</h2>
        <p className="text-sm text-muted-foreground">
          Only packages linked to the products you selected are shown.
        </p>
      </div>

      {eligiblePackages.length === 0 ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No packages are configured for the product mix you chose. Go back and
          adjust the product selection, or ask Product to publish a package first.
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="plan-select">Package *</Label>
            <Controller
              name="planId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="plan-select">
                    <SelectValue placeholder="Select a package" />
                  </SelectTrigger>
                  <SelectContent>
                    {eligiblePackages.map((pkg) => (
                      <SelectItem key={pkg.id} value={pkg.id}>
                        {packageLabel(pkg)}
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

          {selectedPackage ? (
            <div className="rounded-lg border bg-muted/40 p-4 text-sm">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Summary
              </div>
              <SummaryRow label="Package" value={selectedPackage.name} />
              <SummaryRow
                label="Products"
                value={selectedProductNames.length > 0 ? selectedProductNames.join(', ') : '—'}
              />
              {selectedPackage.monthlyPrice > 0 && (
                <SummaryRow
                  label="Monthly price"
                  value={`${formatCurrency(selectedPackage.monthlyPrice)}/mo`}
                />
              )}
              {selectedPackage.annualPrice && selectedPackage.annualPrice > 0 && (
                <SummaryRow
                  label="Annual price"
                  value={`${formatCurrency(selectedPackage.annualPrice)}/yr`}
                />
              )}
            </div>
          ) : null}
        </>
      )}

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={eligiblePackages.length === 0}>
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
