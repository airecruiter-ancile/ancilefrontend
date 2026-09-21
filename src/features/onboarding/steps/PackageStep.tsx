import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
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
  /** Set when this package is being chosen for an ALREADY-EXISTING client
   * (see CompanyStep.tsx's "Use an existing client" picker) — once a
   * package is picked, shows a confirmation naming the client and the
   * specific subscription about to be opened for them. The "subscription"
   * framing lives here, not on Company (nothing to name a subscription
   * after until a package is actually picked). */
  existingClientName?: string;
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

export function PackageStep({
  initial,
  isSubmitting = false,
  existingClientName,
  onSubmit,
  onSaveDraft,
  onBack,
}: PackageStepProps) {
  const { data: packages = [], isLoading: packagesLoading } = useGetPackagesDropdownQuery();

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

  const { handleSubmit, control, reset, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, packageSchema);

  // Same "initial arrives after mount" gotcha as CompanyStep — a resumed
  // draft's `initial` is only known once the draft finishes loading
  // asynchronously, after this step (and react-hook-form's one-time
  // `defaultValues` read) has already mounted.
  useEffect(() => {
    if (initial) {
      reset({ planId: `${initial.planId}:${initial.planType}`, notes: initial.notes ?? '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  // Only meaningful once a package is actually picked — there's nothing to
  // name a subscription after before then. See `existingClientName` above.
  const watchedPlanId = useWatch({ control, name: 'planId' });
  const selectedPackageSummary = useMemo(() => {
    if (!watchedPlanId) return null;
    const [pkgId, cycle] = watchedPlanId.split(':') as [string, BillingCycle];
    const entry = availablePackages.find((e) => e.pkg.id === pkgId);
    if (!entry) return null;
    const cycleOpt = entry.cycles.find((c) => c.cycle === cycle);
    return { name: entry.pkg.name, cycleLabel: cycleOpt?.displayLabel };
  }, [watchedPlanId, availablePackages]);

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
    <form onSubmit={handleFormSubmit} className="flex h-full min-h-0 flex-col gap-5">
      <div className="shrink-0">
        <h2 className="text-base font-semibold">Select package</h2>
        <p className="text-sm text-muted-foreground">
          Each package bundles a fixed set of products — its included products and pricing for every available
          billing cycle are shown below. Funnel (client visibility portal) is always bundled — never separately
          purchasable.
        </p>
      </div>

      {/* Header above and the Back/Save Draft/Next footer below stay fixed
          in place — this region takes whatever space is actually left in
          the wizard's viewport (not a guessed pixel/vh cap, which can't
          account for a given browser's own chrome) and scrolls internally
          only if its own content doesn't fit. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-1">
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
                      'relative flex flex-col rounded-xl border-2 p-4 transition',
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
                            className={cn(
                              'flex items-baseline gap-1 rounded-full border px-3 py-1.5 text-sm font-medium transition',
                              isSelected
                                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-primary/5',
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
      </div>

      {errors.planId ? (
        <p className="text-xs font-medium text-destructive">{errors.planId.message}</p>
      ) : null}

      {existingClientName && selectedPackageSummary ? (
        <div className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
          <p className="text-sm font-medium text-emerald-900">
            Adding a new subscription ({selectedPackageSummary.name}
            {selectedPackageSummary.cycleLabel ? ` — ${selectedPackageSummary.cycleLabel}` : ''}) for{' '}
            {existingClientName}.
          </p>
        </div>
      ) : null}

      <div className="flex shrink-0 items-center justify-between">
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
