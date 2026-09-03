import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

import { useGetExternalPackagesByProductsQuery, useGetExternalProductsQuery } from '../api';
import { externalPackageSchema, type ExternalBillingCycle } from '../schemas';
import type { PackageSelection, ProductsSelection } from '../types';

interface PackageOption {
  key: string;
  packageId: string;
  packageName: string;
  cycle: ExternalBillingCycle;
  displayLabel: string;
  price: number;
}

const CYCLE_LABEL: Record<ExternalBillingCycle, string> = {
  weekly: 'wk',
  monthly: 'mo',
  annual: 'yr',
};

interface SelectPackageStepProps {
  initial?: PackageSelection;
  products: ProductsSelection;
  onSubmit: (selection: PackageSelection) => void;
  onBack: () => void;
}

/**
 * Mirrors the internal onboarding wizard's PlanStep.tsx: one or more
 * products in, `productType` derived from how many were selected
 * (INDIVIDUAL for exactly one, BUNDLED for two or more), one package+cycle
 * chosen for the whole selection.
 */
export function SelectPackageStep({ initial, products, onSubmit, onBack }: SelectPackageStepProps) {
  const dispatch = useAppDispatch();
  const productType = products.backendProductIds.length === 1 ? 'INDIVIDUAL' : 'BUNDLED';

  const { data: eligiblePackages = [], isLoading: packagesLoading } = useGetExternalPackagesByProductsQuery({
    productIds: products.backendProductIds,
    productType,
  });
  const { data: productsList = [] } = useGetExternalProductsQuery();

  const redirectedRef = useRef(false);

  useEffect(() => {
    if (!packagesLoading && products.backendProductIds.length > 0 && eligiblePackages.length === 0 && !redirectedRef.current) {
      redirectedRef.current = true;
      onBack();
      dispatch(toastPushed({ variant: 'destructive', message: 'No packages are available for the selected products. Please choose a different product.' }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packagesLoading, eligiblePackages.length]);

  const selectedProductNames = useMemo(
    () =>
      products.backendProductIds
        .map((id) => productsList.find((p) => p.backendId === id)?.name)
        .filter(Boolean) as string[],
    [products.backendProductIds, productsList],
  );

  const packageOptions = useMemo<PackageOption[]>(() => {
    const PRICE_TYPE_TO_CYCLE: Record<string, ExternalBillingCycle> = {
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

  const { control, handleSubmit, watch, formState: { errors } } = useForm({
    resolver: zodResolver(externalPackageSchema),
    defaultValues: {
      planId: initial ? `${initial.packageId}:${initial.billingCycle}` : '',
    },
  });
  const isFormValid = useIsFormValid(control, externalPackageSchema);

  const selectedKey = watch('planId');
  const selectedOption = packageOptions.find((o) => o.key === selectedKey);

  const handleFormSubmit = handleSubmit((values) => {
    const opt = packageOptions.find((o) => o.key === values.planId);
    if (!opt) return;
    onSubmit({ packageId: opt.packageId, packageName: opt.packageName, billingCycle: opt.cycle, price: opt.price });
  });

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <p className="text-sm text-slate-600">
        Only packages linked to the products you selected are shown. Choose a package and billing cycle.
      </p>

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
                          : 'border-slate-200 bg-white hover:border-primary/40 hover:bg-primary/[0.02]',
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-slate-900">{opt.packageName}</div>
                        <div className="text-xs text-slate-500">{opt.displayLabel}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium text-slate-900">
                          {formatCurrency(opt.price)}/{CYCLE_LABEL[opt.cycle]}
                        </span>
                        <div
                          className={cn(
                            'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors',
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-slate-300',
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
          {errors.planId ? <p className="text-xs font-medium text-destructive">{errors.planId.message}</p> : null}

          {selectedOption ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Summary</div>
              <SummaryRow label="Package" value={selectedOption.packageName} />
              <SummaryRow label="Products" value={selectedProductNames.length > 0 ? selectedProductNames.join(', ') : '—'} />
              <SummaryRow label="Price" value={`${formatCurrency(selectedOption.price)}/${CYCLE_LABEL[selectedOption.cycle]}`} />
            </div>
          ) : null}
        </>
      )}

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={packagesLoading || !selectedOption || !isFormValid}>
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-900">{value}</span>
    </div>
  );
}
