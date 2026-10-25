import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
import { useGetHasActiveMainPackageQuery } from '@/features/subscriptions/api';
import { formatCurrency } from '@/lib/format';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';
import type { Package } from '@/types/domain';

import { packageSchema, type PackageFormInput } from '../schemas';
import type { PackageSection, PackageSelectionEntry } from '../types';
import { useIsFormValid } from '../useIsFormValid';

type BillingCycle = 'weekly' | 'monthly' | 'annual';

interface CycleOption {
  key: string; // `${packageId}:${cycle}`
  cycle: BillingCycle;
  displayLabel: string;
  price: number;
}

/** One entry in the form's `selections` array — `key` is `${packageId}:${cycle}`. */
type SelectionEntry = { key: string; isMain: boolean };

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
  /** The same existing client's real Client UUID — used to check whether
   * they already have an active Main package (Primary Subscription Rules:
   * one Client, one Main package at a time), so Main packages can be hidden
   * from the picker here the same way AddSubscriptionDialog.tsx already
   * does on the Client detail page, instead of only discovering the 409 at
   * submit time. */
  existingClientId?: string;
  onSubmit: (values: PackageSection) => void;
  /** Persists the current selection without advancing — same shape as `onSubmit`. */
  onSaveDraft: (values: PackageSection) => void;
  onBack: () => void;
  /** Mirrors the form's live, not-yet-submitted selection into the wizard's
   * own `draft` state (debounced) — same purpose as `CompanyStep.tsx`'s
   * identical prop, see that file's own doc comment. Same `PackageSection`
   * shape `onSubmit`/`onSaveDraft` already use, not the raw form input —
   * the caller's `draft.package` slot expects decoded selections
   * (planId/planType/backendProductIds), not the form's own `key`-encoded
   * entries. */
  onLiveChange?: (values: PackageSection) => void;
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

// Stable empty-array reference for useWatch's `?? []` fallback — a fresh `[]`
// literal every render would change identity each time, defeating every
// useMemo below that depends on watchedSelections.
const EMPTY_SELECTIONS: SelectionEntry[] = [];

function entryToKey(pkgId: string, cycle: BillingCycle): string {
  return `${pkgId}:${cycle}`;
}

function keyToPkgId(key: string): string {
  return key.split(':')[0]!;
}

// One package's selectable card — shared by the Main and Add-on sections.
// `isMainSection` decides the toggle semantics: Main is a 0-1 radio (picking
// one clears any previously-picked Main package, but leaves Add-ons alone);
// Add-on is a genuine multi-select (picking one never touches any other
// selection). Within a single card, its own cycle buttons stay mutually
// exclusive — picking a different cycle for the same package swaps it,
// never adds a second entry for that package.
function PackageCard({
  pkg,
  cycles,
  isMainSection,
  selections,
  selectedMainPkgId,
  onToggle,
}: {
  pkg: Package;
  cycles: CycleOption[];
  isMainSection: boolean;
  selections: SelectionEntry[];
  /** The currently-selected Main package's id, or null — while set, every
   * OTHER Main Packages card is fully locked out (all of its buttons,
   * regardless of cycle), not just cycle-mismatched ones. A true 0-1 radio:
   * the admin must deselect the current Main pick before a different Main
   * package becomes clickable again, rather than a click-to-swap. Never
   * applies to the Add-on section. */
  selectedMainPkgId: string | null;
  onToggle: (pkgId: string, cycle: BillingCycle, isMainSection: boolean) => void;
}) {
  const productNames = pkg.products.map((p) => p.name);
  const selectedEntry = selections.find((s) => keyToPkgId(s.key) === pkg.id);
  const isPackageSelected = !!selectedEntry;
  const isLockedOutByOtherMain =
    isMainSection && selectedMainPkgId !== null && selectedMainPkgId !== pkg.id;

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-xl border-2 p-4 transition',
        isPackageSelected
          ? 'border-primary bg-primary/5 shadow-md ring-2 ring-primary/20'
          : isLockedOutByOtherMain
            ? 'border-border bg-card opacity-60'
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
          const isSelected = selectedEntry?.key === opt.key;
          const isLockedOut = isLockedOutByOtherMain;
          return (
            <button
              key={opt.key}
              type="button"
              role={isMainSection ? 'radio' : 'checkbox'}
              aria-checked={isSelected}
              aria-label={`${opt.displayLabel} — ${formatCurrency(opt.price)} per ${CYCLE_LABEL[opt.cycle]}`}
              disabled={isLockedOut}
              onClick={() => onToggle(pkg.id, opt.cycle, isMainSection)}
              title={
                isLockedOutByOtherMain
                  ? 'Deselect the current Main package first — only one Main package may be selected.'
                  : undefined
              }
              className={cn(
                'flex items-baseline gap-1 rounded-full border px-3 py-1.5 text-sm font-medium transition',
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : isLockedOut
                    ? 'cursor-not-allowed border-border bg-muted text-muted-foreground/50'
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
}

interface PackageEntry {
  pkg: Package;
  cycles: CycleOption[];
}

function PackageSectionGroup({
  title,
  entries,
  isMainSection,
  selections,
  selectedMainPkgId,
  onToggle,
}: {
  title: string;
  entries: PackageEntry[];
  isMainSection: boolean;
  selections: SelectionEntry[];
  selectedMainPkgId: string | null;
  onToggle: (pkgId: string, cycle: BillingCycle, isMainSection: boolean) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <div>
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        role={isMainSection ? 'radiogroup' : 'group'}
        aria-label={title}
      >
        {entries.map(({ pkg, cycles }) => (
          <PackageCard
            key={pkg.id}
            pkg={pkg}
            cycles={cycles}
            isMainSection={isMainSection}
            selections={selections}
            selectedMainPkgId={selectedMainPkgId}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

export function PackageStep({
  initial,
  isSubmitting = false,
  existingClientName,
  existingClientId,
  onSubmit,
  onSaveDraft,
  onBack,
  onLiveChange,
}: PackageStepProps) {
  // `refetchOnMountOrArgChange: true` — this step can be re-entered (Back
  // then forward again) well within the cache's default 5-minute window
  // (baseApi.ts's `keepUnusedDataFor`), and an admin may have created or
  // reordered a package in another tab meanwhile; a brand-new package must
  // show up the moment the admin lands back on this step, not only once the
  // stale cache entry eventually expires on its own.
  const { data: packages = [], isLoading: packagesLoading } = useGetPackagesDropdownQuery(
    undefined,
    { refetchOnMountOrArgChange: true },
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
  const { data: packageCategories = [] } = useGetPackageCategoriesDropdownQuery();
  // Primary Subscription Rules: a Client may hold at most one active Main
  // package at a time — same guard SubscriptionService.create() enforces
  // server-side (409 otherwise). Skipped entirely for a brand-new client
  // (nothing to conflict with yet).
  const { data: hasActiveMainPackage = false } = useGetHasActiveMainPackageQuery(
    existingClientId ?? '',
    { skip: !existingClientId },
  );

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
  const availablePackageById = useMemo(
    () => new Map(availablePackages.map((e) => [e.pkg.id, e])),
    [availablePackages],
  );

  // Main/Add-on split by each package's own Package Category (isPrimary),
  // per Package Composition Rules: a Main package's category has isPrimary
  // true; everything else — an Add-on category, or no category assigned at
  // all (most pre-existing packages predate this field) — falls into
  // Add-on Packages, since that's the natural residual bucket rather than
  // hiding uncategorized packages from the wizard entirely.
  const isPrimaryByCategoryId = useMemo(() => {
    const map = new Map<number, boolean>();
    for (const c of packageCategories) {
      map.set(c.packageCategoryId, c.isPrimary);
    }
    return map;
  }, [packageCategories]);

  // Hidden entirely (not just disabled) once the existing client already has
  // one — mirrors AddSubscriptionDialog.tsx's own hasActiveMainPackage
  // filter exactly, so staff can't even select a Main package here the
  // backend is guaranteed to reject with a 409 on submit.
  const mainPackages = useMemo(
    () =>
      hasActiveMainPackage
        ? []
        : availablePackages.filter(
            ({ pkg }) =>
              pkg.packageCategoryId != null &&
              isPrimaryByCategoryId.get(pkg.packageCategoryId) === true,
          ),
    [availablePackages, isPrimaryByCategoryId, hasActiveMainPackage],
  );
  const addonPackages = useMemo(
    () =>
      availablePackages.filter(
        ({ pkg }) =>
          !(pkg.packageCategoryId != null && isPrimaryByCategoryId.get(pkg.packageCategoryId) === true),
      ),
    [availablePackages, isPrimaryByCategoryId],
  );

  const initialSelections: SelectionEntry[] = useMemo(
    () =>
      (initial?.selections ?? []).map((s) => ({
        key: entryToKey(s.planId, s.planType),
        isMain: s.isMain,
      })),
    [initial],
  );

  const form = useForm<PackageFormInput>({
    resolver: zodResolver(packageSchema),
    defaultValues: {
      selections: initialSelections,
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
      reset({ selections: initialSelections, notes: initial.notes ?? '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const watchedSelections = useWatch({ control, name: 'selections' }) ?? EMPTY_SELECTIONS;
  const selectedMainPkgId = useMemo(() => {
    const main = watchedSelections.find((s) => s.isMain);
    return main ? keyToPkgId(main.key) : null;
  }, [watchedSelections]);

  const selectedSummaries = useMemo(
    () =>
      watchedSelections
        .map((s) => {
          const [pkgId, cycle] = s.key.split(':') as [string, BillingCycle];
          const entry = availablePackageById.get(pkgId);
          if (!entry) return null;
          const cycleOpt = entry.cycles.find((c) => c.cycle === cycle);
          return { name: entry.pkg.name, cycleLabel: cycleOpt?.displayLabel, isMain: s.isMain };
        })
        .filter((s): s is { name: string; cycleLabel: string | undefined; isMain: boolean } => !!s),
    [watchedSelections, availablePackageById],
  );

  const handleToggle = (pkgId: string, cycle: BillingCycle, isMainSection: boolean) => {
    const key = entryToKey(pkgId, cycle);
    const current = form.getValues('selections') ?? [];
    const existingForPkg = current.find((s) => keyToPkgId(s.key) === pkgId);

    let next: SelectionEntry[];
    if (existingForPkg?.key === key) {
      // Same package, same cycle already selected — toggle off.
      next = current.filter((s) => s.key !== key);
    } else if (existingForPkg) {
      // Same package, different cycle selected — swap in place, preserving isMain.
      next = current.map((s) => (s.key === existingForPkg.key ? { key, isMain: s.isMain } : s));
    } else if (isMainSection) {
      // Main is a 0-1 radio — picking one replaces any previous Main pick,
      // but never touches Add-on selections.
      next = [...current.filter((s) => !s.isMain), { key, isMain: true }];
    } else {
      next = [...current, { key, isMain: false }];
    }
    form.setValue('selections', next, { shouldValidate: true, shouldDirty: true });
  };

  const toPackageSection = (values: PackageFormInput): PackageSection => {
    const selections: PackageSelectionEntry[] = values.selections.map((s) => {
      const [pkgId, planType] = s.key.split(':') as [string, BillingCycle];
      const entry = availablePackageById.get(pkgId);
      const backendProductIds = entry?.pkg.products.map((p) => p.productId) ?? [];
      return { planId: pkgId, planType, backendProductIds, isMain: s.isMain };
    });
    return {
      selections,
      ...(values.notes !== undefined && { notes: values.notes }),
    };
  };

  const handleFormSubmit = handleSubmit((values) => onSubmit(toPackageSection(values)));
  const handleSaveDraft = handleSubmit((values) => onSaveDraft(toPackageSection(values)));

  // Mirrors every live change (debounced) into the wizard's own local
  // crash/tab-close recovery snapshot — see CompanyStep.tsx's identical
  // effect for the full rationale. Unlike that step, this form's own
  // `selections` isn't independently validatable (zod only cares about the
  // whole array), so `toPackageSection` runs on whatever's currently
  // watched even if `handleSubmit` itself would reject it — an in-progress
  // selection is still worth restoring exactly as picked.
  const liveFormValues = useWatch({ control });
  useEffect(() => {
    if (!onLiveChange) return;
    const timeout = window.setTimeout(() => {
      onLiveChange(toPackageSection(liveFormValues as PackageFormInput));
    }, 400);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveFormValues]);

  return (
    <form onSubmit={handleFormSubmit} className="flex h-full min-h-0 flex-col gap-5">
      <div className="shrink-0">
        <h2 className="text-base font-semibold">Select package</h2>
        <p className="text-sm text-muted-foreground">
          Pick at most one Main package, plus any number of Add-on packages. Each package bundles
          a fixed set of products — its included products and pricing for every available billing
          cycle are shown below. Funnel (client visibility portal) is always bundled — never
          separately purchasable.
        </p>
      </div>

      {/* Header above and the Back/Save Draft/Next footer below stay fixed
          in place — this region takes whatever space is actually left in
          the wizard's viewport (not a guessed pixel/vh cap, which can't
          account for a given browser's own chrome) and scrolls internally
          only if its own content doesn't fit. */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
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
          name="selections"
          control={control}
          render={({ field }) => (
            <div className="space-y-6">
              {hasActiveMainPackage ? (
                <AppAlert
                  variant="info"
                  description="This client already has an active Main package — only Add-on packages are available here."
                />
              ) : (
                <PackageSectionGroup
                  title="Main Packages"
                  entries={mainPackages}
                  isMainSection
                  selections={field.value ?? []}
                  selectedMainPkgId={selectedMainPkgId}
                  onToggle={handleToggle}
                />
              )}
              <PackageSectionGroup
                title="Add-on Packages"
                entries={addonPackages}
                isMainSection={false}
                selections={field.value ?? []}
                selectedMainPkgId={selectedMainPkgId}
                onToggle={handleToggle}
              />
            </div>
          )}
        />
      )}
      </div>

      {errors.selections ? (
        <p className="text-xs font-medium text-destructive">{errors.selections.message}</p>
      ) : null}

      {existingClientName && selectedSummaries.length > 0 ? (
        <div className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
          <p className="text-sm font-medium text-emerald-900">
            Adding {selectedSummaries.length === 1 ? 'a new subscription' : `${selectedSummaries.length} new subscriptions`} (
            {selectedSummaries
              .map((s) => `${s.name}${s.cycleLabel ? ` — ${s.cycleLabel}` : ''}`)
              .join(', ')}
            ) for {existingClientName}.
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
