import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetPackagesQuery } from '@/features/products/api';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

import { packageSchema, type PackageFormInput } from '../schemas';
import type { PackageSection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

type BillingCycle = 'weekly' | 'monthly' | 'annual';

interface CycleOption {
  key: string; // `${packageId}:${cycle}`
  cycle: BillingCycle;
  displayLabel: string;
  price: number;
}

interface PackageStepProps {
  initial?: PackageSection;
  isSubmitting?: boolean;
  onSubmit: (values: PackageSection) => void;
  /** Persists the current selection without advancing — same shape as `onSubmit`. */
  onSaveDraft: (values: PackageSection) => void;
  onBack: () => void;
}

const CYCLE_LABEL: Record<BillingCycle, string> = {
  weekly: 'wk',
  monthly: 'mo',
  annual: 'yr',
};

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

export function PackageStep({ initial, isSubmitting = false, onSubmit, onSaveDraft, onBack }: PackageStepProps) {
  const { data: packages = [], isLoading: packagesLoading } = useGetPackagesQuery({});

  // Only packages with at least one priced cycle are selectable — one with
  // none has nothing an admin could actually choose to bill.
  const availablePackages = useMemo(
    () =>
      packages
        .map((pkg) => ({
          pkg,
          cycles: pkg.pricing
            .filter((p) => p.priceValue > 0 && PRICE_TYPE_TO_CYCLE[p.priceType])
            .map(
              (p): CycleOption => ({
                key: `${pkg.id}:${PRICE_TYPE_TO_CYCLE[p.priceType]!}`,
                cycle: PRICE_TYPE_TO_CYCLE[p.priceType]!,
                displayLabel: PRICE_TYPE_TO_LABEL[p.priceType] ?? p.priceType,
                price: p.priceValue,
              }),
            ),
        }))
        .filter((entry) => entry.cycles.length > 0),
    [packages],
  );

  const form = useForm<PackageFormInput>({
    resolver: zodResolver(packageSchema),
    defaultValues: {
      planId: initial ? `${initial.planId}:${initial.planType}` : '',
      notes: initial?.notes ?? '',
    },
  });

  const { handleSubmit, control, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, packageSchema);

  const toPackageSection = (values: PackageFormInput): PackageSection => {
    const [pkgId, planType] = values.planId.split(':') as [string, BillingCycle];
    const selected = availablePackages.find((e) => e.pkg.id === pkgId);
    const backendProductIds = selected?.pkg.products.map((p) => p.productId) ?? [];
    const chargeCycle = selected?.pkg.chargeCycle === 'WEEKLY' ? 'weekly' : 'monthly';
    return {
      planId: pkgId,
      planType,
      chargeCycle,
      backendProductIds,
      ...(values.notes !== undefined && { notes: values.notes }),
    };
  };

  const handleFormSubmit = handleSubmit((values) => onSubmit(toPackageSection(values)));
  const handleSaveDraft = handleSubmit((values) => onSaveDraft(toPackageSection(values)));

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Select package</h2>
        <p className="text-sm text-muted-foreground">
          Each package bundles a fixed set of products — its included products and pricing for every available
          billing cycle are shown below. Funnel (client visibility portal) is always bundled — never separately
          purchasable.
        </p>
      </div>

      {packagesLoading ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-xl border-2 border-border p-4 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      ) : availablePackages.length === 0 ? (
        <AppAlert
          variant="warning"
          description="No packages with active pricing are available yet. Create one from the Packages admin page first."
        />
      ) : (
        <Controller
          name="planId"
          control={control}
          render={({ field }) => (
            <div className="space-y-3" role="radiogroup" aria-label="Package options">
              {availablePackages.map(({ pkg, cycles }) => {
                const productNames = pkg.products.map((p) => p.name);
                const isPackageSelected = cycles.some((c) => c.key === field.value);

                return (
                  <div
                    key={pkg.id}
                    className={cn(
                      'rounded-xl border-2 p-4 transition',
                      isPackageSelected ? 'border-primary bg-primary/5' : 'border-border bg-card',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold">{pkg.name}</div>
                        {pkg.description ? (
                          <div className="mt-0.5 text-xs text-muted-foreground">{pkg.description}</div>
                        ) : null}
                        {productNames.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {productNames.map((name) => (
                              <span
                                key={name}
                                className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {cycles.map((opt) => {
                        const isSelected = field.value === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => field.onChange(isSelected ? '' : opt.key)}
                            className={cn(
                              'flex items-center justify-between rounded-lg border-2 px-3 py-2 text-left text-sm transition',
                              isSelected
                                ? 'border-primary bg-primary/10'
                                : 'border-border bg-background hover:border-primary/40',
                            )}
                          >
                            <span>
                              <span className="font-medium">{opt.displayLabel}</span>
                              <span className="ml-1.5 text-muted-foreground">
                                {formatCurrency(opt.price)}/{CYCLE_LABEL[opt.cycle]}
                              </span>
                            </span>
                            <div
                              className={cn(
                                'grid h-4 w-4 shrink-0 place-items-center rounded-full border-2',
                                isSelected
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-muted-foreground/40',
                              )}
                            >
                              {isSelected ? <Check className="h-2.5 w-2.5" /> : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        />
      )}

      {errors.planId ? (
        <p className="text-xs font-medium text-destructive">{errors.planId.message}</p>
      ) : null}

      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
          Back
        </Button>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={packagesLoading || !isFormValid || isSubmitting}
            onClick={handleSaveDraft}
          >
            {isSubmitting ? 'Saving…' : 'Save Draft'}
          </Button>
          <Button type="submit" disabled={packagesLoading || !isFormValid || isSubmitting}>
            {isSubmitting ? 'Creating…' : 'Next'}
          </Button>
        </div>
      </div>
    </form>
  );
}
