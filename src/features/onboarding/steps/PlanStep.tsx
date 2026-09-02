import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { useGetPackagesByProductsQuery, useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ProductId } from '@/types/domain';

import { planSchema, type PlanFormInput } from '../schemas';
import type { PlanSection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

type BillingCycle = 'weekly' | 'monthly' | 'annual';


interface PackageOption {
  key: string;
  packageId: string;
  packageName: string;
  cycle: BillingCycle;
  displayLabel: string; // proper-cased directly from chargeCycle e.g. "Monthly", "Yearly", "Weekly"
  price: number;
}

interface PlanStepProps {
  initial?: PlanSection;
  productIds: ProductId[];
  backendProductIds: string[];
  onSubmit: (values: PlanFormInput) => void;
  onBack: () => void;
}

const CYCLE_LABEL: Record<BillingCycle, string> = {
  weekly: 'wk',
  monthly: 'mo',
  annual: 'yr',
};

export function PlanStep({ initial, productIds: _productIds, backendProductIds, onSubmit, onBack }: PlanStepProps) {
  const dispatch = useAppDispatch();
  const productType = backendProductIds.length === 1 ? 'INDIVIDUAL' : 'BUNDLED';

  const { data: eligiblePackages = [], isLoading: packagesLoading } = useGetPackagesByProductsQuery(
    { productIds: backendProductIds, productType },
    { skip: backendProductIds.length === 0 },
  );
  const { data: productsList = [] } = useGetProductsQuery();

  const redirectedRef = useRef(false);

  useEffect(() => {
    if (!packagesLoading && backendProductIds.length > 0 && eligiblePackages.length === 0 && !redirectedRef.current) {
      redirectedRef.current = true;
      // dispatch(toastPushed(...)) goes through the global Redux-backed
      // ToastRegion, independent of the wizard's own React state — unlike
      // the old wizard-level banner, it can't be wiped out by goToStep's
      // setBanner(null) landing in the same batch, so call order here no
      // longer matters.
      onBack();
      dispatch(toastPushed({ variant: 'destructive', message: 'No packages are available for the selected products. Please choose a different product.' }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packagesLoading, eligiblePackages.length]);

  // One card per pricing entry per package
  const packageOptions = useMemo<PackageOption[]>(() => {
    const PRICE_TYPE_TO_CYCLE: Record<string, BillingCycle> = {
      WEEKLY: 'weekly',
      MONTHLY: 'monthly',
      YEARLY: 'annual',
    };
    const PRICE_TYPE_TO_LABEL: Record<string, string> = {
      WEEKLY: 'Weekly',
      MONTHLY: 'Monthly',
      YEARLY: 'Yearly',
    };
    const opts: PackageOption[] = [];
    for (const pkg of eligiblePackages) {
      for (const p of pkg.pricing) {
        const cycle = PRICE_TYPE_TO_CYCLE[p.priceType];
        if (!cycle || p.priceValue <= 0) continue;
        opts.push({
          key: `${pkg.id}:${cycle}`,
          packageId: pkg.id,
          packageName: pkg.name,
          cycle,
          displayLabel: PRICE_TYPE_TO_LABEL[p.priceType] ?? p.priceType,
          price: p.priceValue,
        });
      }
    }
    return opts;
  }, [eligiblePackages]);

  const form = useForm({
    resolver: zodResolver(planSchema),
    defaultValues: {
      // Restore composite key when navigating back
      planId: initial ? `${initial.planId}:${initial.planType}` : '',
      notes: initial?.notes ?? '',
    },
  });

  const { handleSubmit, control, watch, formState: { errors } } = form;

  const isFormValid = useIsFormValid(control, planSchema);

  const selectedKey = watch('planId');
  const selectedOption = packageOptions.find((o) => o.key === selectedKey);
  const selectedPackage = eligiblePackages.find((pkg) => pkg.id === selectedOption?.packageId);

  const selectedProductNames = useMemo(() => {
    if (!selectedPackage) return [];
    return selectedPackage.products
      .map((pp) => productsList.find((p) => p.backendId === pp.productId)?.name)
      .filter(Boolean) as string[];
  }, [selectedPackage, productsList]);

  const handleFormSubmit = handleSubmit((values) => {
    const [pkgId] = values.planId.split(':') as [string, BillingCycle];
    const pkg = eligiblePackages.find((p) => p.id === pkgId);
    const cc = pkg?.chargeCycle ?? 'MONTHLY';
    const planType: BillingCycle = cc === 'WEEKLY' ? 'weekly' : cc === 'YEARLY' ? 'annual' : 'monthly';
    onSubmit({ ...values, planId: pkgId, planType });
  });

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Select package</h2>
        <p className="text-sm text-muted-foreground">
          Only packages linked to the products you selected are shown. Choose a package and billing cycle.
        </p>
      </div>

      {packagesLoading ? (
        <AppAlert variant="info" description="Fetching available packages for your selected products…" />
      ) : (
        <>
          <Controller
            name="planId"
            control={control}
            render={({ field }) => (
              <div className="space-y-2" role="radiogroup" aria-label="Package options">
                {packageOptions.map((opt) => {
                  const isSelected = field.value === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => field.onChange(opt.key)}
                      className={cn(
                        'relative flex w-full items-center justify-between rounded-xl border-2 p-4 text-left transition',
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card hover:border-primary/40 hover:bg-primary/[0.02]',
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold">{opt.packageName}</div>
                        <div className="text-xs text-muted-foreground">{opt.displayLabel}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium">
                          {formatCurrency(opt.price)}/{CYCLE_LABEL[opt.cycle]}
                        </span>
                        <div
                          className={cn(
                            'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors',
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-muted-foreground/40',
                          )}
                        >
                          {isSelected ? <Check className="h-3 w-3" /> : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          />

          {errors.planId ? (
            <p className="text-xs font-medium text-destructive">{errors.planId.message}</p>
          ) : null}

          {selectedOption && selectedPackage ? (
            <div className="rounded-lg border bg-muted/40 p-4 text-sm">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Summary
              </div>
              <SummaryRow label="Package" value={selectedPackage.name} />
              <SummaryRow
                label="Products"
                value={selectedProductNames.length > 0 ? selectedProductNames.join(', ') : '—'}
              />
              <SummaryRow
                label="Price"
                value={`${formatCurrency(selectedOption.price)}/${CYCLE_LABEL[selectedOption.cycle]}`}
              />
              <SummaryRow
                label="Billing cycle"
                value={
                  selectedPackage.chargeCycle
                    ? selectedPackage.chargeCycle.charAt(0).toUpperCase() + selectedPackage.chargeCycle.slice(1).toLowerCase()
                    : selectedOption.displayLabel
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
        <Button type="submit" disabled={packagesLoading || packageOptions.length === 0 || !isFormValid}>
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
