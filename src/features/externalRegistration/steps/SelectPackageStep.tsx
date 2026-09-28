import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

import { useGetExternalPackageCatalogQuery } from '../api';
import { externalPackageSchema, type ExternalBillingCycle } from '../schemas';
import type { PackageSelection } from '../types';

type BillingCycle = ExternalBillingCycle;

interface CycleOption {
  key: string; // `${packageId}:${cycle}`
  cycle: BillingCycle;
  displayLabel: string;
  price: number;
}

interface SelectPackageStepProps {
  initial?: PackageSelection;
  /** Locked, view-only mode — see CompanyDetailsStep's identical prop doc
   * comment. */
  readOnly?: boolean;
  onSubmit: (selection: PackageSelection) => void;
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

/**
 * 2026-09-15 — rewritten to mirror the internal onboarding wizard's own
 * PackageStep.tsx exactly: a registrant picks a package directly (each one
 * already bundles a fixed set of products, shown alongside its own
 * pricing) instead of picking products first and having packages filtered
 * down to match — that two-step flow is gone, along with SelectProductStep.
 */
export function SelectPackageStep({
  initial,
  readOnly = false,
  onSubmit,
  onBack,
}: SelectPackageStepProps) {
  const { data: packages = [], isLoading: packagesLoading } = useGetExternalPackageCatalogQuery();

  // Only packages with at least one priced cycle are selectable — one with
  // none has nothing a registrant could actually choose to subscribe to.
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

  const { control, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(externalPackageSchema),
    defaultValues: {
      planId: initial ? `${initial.packageId}:${initial.billingCycle}` : '',
    },
  });
  const isFormValid = useIsFormValid(control, externalPackageSchema);

  const toPackageSelection = (values: { planId: string }): PackageSelection | null => {
    const [pkgId, cycle] = values.planId.split(':') as [string, BillingCycle];
    const entry = availablePackages.find((e) => e.pkg.id === pkgId);
    const cycleOpt = entry?.cycles.find((c) => c.cycle === cycle);
    if (!entry || !cycleOpt) return null;
    return {
      packageId: entry.pkg.id,
      packageName: entry.pkg.name,
      billingCycle: cycle,
      price: cycleOpt.price,
      backendProductIds: entry.pkg.products.map((p) => p.productId),
    };
  };

  const handleFormSubmit = handleSubmit((values) => {
    const selection = toPackageSelection(values);
    if (selection) onSubmit(selection);
  });

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4 sm:space-y-5">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Package selection</p>
        <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Select package</h2>
        <p className="mt-1 text-[13px] text-muted-foreground sm:text-sm">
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
        <AppAlert variant="warning" description="No packages with active pricing are available yet." />
      ) : (
        <Controller
          name="planId"
          control={control}
          render={({ field }) => (
            <div
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              role="radiogroup"
              aria-label="Package options"
            >
              {availablePackages.map(({ pkg, cycles }) => {
                const productNames = pkg.products.map((p) => p.name);
                const isPackageSelected = cycles.some((c) => c.key === field.value);

                return (
                  <div
                    key={pkg.id}
                    className={cn(
                      'relative flex flex-col rounded-xl border-2 p-3 transition sm:p-4',
                      isPackageSelected
                        ? 'border-primary bg-primary/5 shadow-md ring-2 ring-primary/20'
                        : 'border-border bg-card hover:border-primary/40 hover:shadow-sm',
                    )}
                  >
                    {isPackageSelected ? (
                      <span className="absolute right-4 top-4 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    ) : null}

                    <div className="pr-8">
                      <div className="font-semibold">{pkg.name}</div>
                      {pkg.description ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">{pkg.description}</p>
                      ) : null}
                    </div>

                    {productNames.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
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

                    <div className="mt-3.5 flex flex-wrap gap-2">
                      {cycles.map((opt) => {
                        const isSelected = field.value === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            aria-label={`${opt.displayLabel} — ${formatCurrency(opt.price)} per ${CYCLE_LABEL[opt.cycle]}`}
                            onClick={() => field.onChange(isSelected ? '' : opt.key)}
                            disabled={readOnly}
                            className={cn(
                              'flex items-baseline gap-1 rounded-full border px-3 py-1.5 text-sm font-medium transition',
                              isSelected
                                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-primary/5',
                              readOnly && 'cursor-not-allowed opacity-70',
                            )}
                          >
                            <span>{formatCurrency(opt.price)}</span>
                            <span
                              className={cn(
                                'text-xs',
                                isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground',
                              )}
                            >
                              /{CYCLE_LABEL[opt.cycle]}
                            </span>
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

      {errors.planId ? <p className="text-xs font-medium text-destructive">{errors.planId.message}</p> : null}

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={readOnly || packagesLoading || !isFormValid}>
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
