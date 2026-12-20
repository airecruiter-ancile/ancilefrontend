import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';

import { useGetExternalPackageCatalogQuery, useGetExternalPackageCategoriesDropdownQuery } from '../api';
import { CollapsibleDescription } from '../CollapsibleDescription';
import { externalPackageSchema, type ExternalBillingCycle, type ExternalPackageFormInput } from '../schemas';
import type { PackageSelection, PackageSelectionEntry } from '../types';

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
  /** ATS Funnl "Add a facility" link: offer only this category's packages. */
  packageCategoryId?: number;
  /** …and open with this package selected (its monthly cycle when it has one). */
  preselectPackageId?: string;
  /** The package is already chosen: shown, not changeable — Continue just moves on. */
  locked?: boolean;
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

/** One entry in the form's `selections` array — `key` is `${packageId}:${cycle}`. */
type SelectionEntry = { key: string; isMain: boolean };

// Stable empty-array reference for useWatch's `?? []` fallback — a fresh `[]`
// literal every render would change identity each time, defeating every
// useMemo below that depends on watchedSelections.
const EMPTY_SELECTIONS: SelectionEntry[] = [];

function entryToKey(packageId: string, cycle: BillingCycle): string {
  return `${packageId}:${cycle}`;
}

function keyToPackageId(key: string): string {
  return key.split(':')[0]!;
}

// One package's selectable card — shared by the Main and Add-on sections.
// `isMainSection` decides the toggle semantics: Main is a 0-1 radio (picking
// one clears any previously-picked Main package, but leaves Add-ons alone);
// Add-on is a genuine multi-select (picking one never touches any other
// selection). Within a single card, its own cycle buttons stay mutually
// exclusive — picking a different cycle for the same package swaps it,
// never adds a second entry for that package. Mirrors the internal
// onboarding wizard's own PackageStep.tsx exactly (feature parity,
// 2026-09-29).
function PackageCard({
  pkg,
  cycles,
  isMainSection,
  selections,
  selectedMainPackageId,
  readOnly,
  onToggle,
}: {
  pkg: { id: string; name: string; description?: string | null; products: { name: string }[] };
  cycles: CycleOption[];
  isMainSection: boolean;
  selections: SelectionEntry[];
  /** The currently-selected Main package's id, or null — while set, every
   * OTHER Main Packages card is fully locked out (all of its buttons,
   * regardless of cycle), not just cycle-mismatched ones. A true 0-1 radio:
   * the registrant must deselect the current Main pick before a different
   * Main package becomes clickable again. Never applies to the Add-on
   * section. */
  selectedMainPackageId: string | null;
  readOnly: boolean;
  onToggle: (packageId: string, cycle: BillingCycle, isMainSection: boolean) => void;
}) {
  const productNames = pkg.products.map((p) => p.name);
  const selectedEntry = selections.find((s) => keyToPackageId(s.key) === pkg.id);
  const isPackageSelected = !!selectedEntry;
  const isLockedOutByOtherMain =
    isMainSection && selectedMainPackageId !== null && selectedMainPackageId !== pkg.id;

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-xl border-2 p-2.5 transition sm:p-4',
        isPackageSelected
          ? 'border-primary bg-primary/5 shadow-md ring-2 ring-primary/20'
          : isLockedOutByOtherMain
            ? 'border-border bg-card opacity-60'
            : 'border-border bg-card hover:border-primary/40 hover:shadow-sm',
      )}
    >
      {isPackageSelected ? (
        <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground sm:right-4 sm:top-4 sm:h-6 sm:w-6">
          <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
        </span>
      ) : null}

      <div className="pr-7 sm:pr-8">
        <div className="text-[13px] font-semibold sm:text-sm">{pkg.name}</div>
        {pkg.description ? (
          <p className="mt-0.5 text-[11px] text-muted-foreground sm:text-xs">{pkg.description}</p>
        ) : null}
      </div>

      {productNames.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1 sm:mt-2.5 sm:gap-1.5">
          {productNames.map((name) => (
            <span
              key={name}
              className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs"
            >
              {name}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-1.5 sm:mt-3.5 sm:gap-2">
        {cycles.map((opt) => {
          const isSelected = selectedEntry?.key === opt.key;
          const isLockedOut = readOnly || isLockedOutByOtherMain;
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
                'flex items-baseline gap-1 rounded-full border px-2.5 py-1 text-[13px] font-medium transition sm:px-3 sm:py-1.5 sm:text-sm',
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
                  'text-[11px] sm:text-xs',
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
  pkg: { id: string; name: string; description?: string | null; products: { name: string }[] };
  cycles: CycleOption[];
}

function PackageSectionGroup({
  title,
  entries,
  isMainSection,
  selections,
  selectedMainPackageId,
  readOnly,
  onToggle,
}: {
  title: string;
  entries: PackageEntry[];
  isMainSection: boolean;
  selections: SelectionEntry[];
  selectedMainPackageId: string | null;
  readOnly: boolean;
  onToggle: (packageId: string, cycle: BillingCycle, isMainSection: boolean) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:mb-3 sm:text-xs">
        {title}
      </h3>
      <div
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3"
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
            selectedMainPackageId={selectedMainPackageId}
            readOnly={readOnly}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

export function SelectPackageStep({
  initial,
  readOnly = false,
  packageCategoryId,
  preselectPackageId,
  locked = false,
  onSubmit,
  onBack,
}: SelectPackageStepProps) {
  // `refetchOnMountOrArgChange: true` — same fix as the internal wizard's
  // own PackageStep.tsx (2026-10-25): this step can be re-entered (Back
  // then forward again) well within the cache's default 5-minute window
  // (baseApi.ts's `keepUnusedDataFor`), and a package may have been
  // created/changed by staff meanwhile — it must show up the moment the
  // registrant lands back on this step, not only once the stale cache
  // entry eventually expires on its own.
  const { data: packages = [], isLoading: packagesLoading } = useGetExternalPackageCatalogQuery(
    undefined,
    { refetchOnMountOrArgChange: true },
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
  const { data: packageCategories = [] } = useGetExternalPackageCategoriesDropdownQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });

  // Only packages with at least one priced cycle are selectable — one with
  // none has nothing a registrant could actually choose to subscribe to.
  const availablePackages = useMemo(
    () =>
      packages
        .filter((pkg) => packageCategoryId === undefined || pkg.packageCategoryId === packageCategoryId)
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
    [packages, packageCategoryId],
  );
  const availablePackageById = useMemo(
    () => new Map(availablePackages.map((e) => [e.pkg.id, e])),
    [availablePackages],
  );

  // Main/Add-on split by each package's own Package Category (isPrimary) —
  // same rule as internal's PackageStep.tsx: a Main package's category has
  // isPrimary true; everything else (an Add-on category, or no category
  // assigned at all) falls into Add-on Packages.
  const isPrimaryByCategoryId = useMemo(() => {
    const map = new Map<number, boolean>();
    for (const c of packageCategories) {
      map.set(c.packageCategoryId, c.isPrimary);
    }
    return map;
  }, [packageCategories]);

  const mainPackages = useMemo(
    () =>
      availablePackages.filter(
        ({ pkg }) =>
          pkg.packageCategoryId != null && isPrimaryByCategoryId.get(pkg.packageCategoryId) === true,
      ),
    [availablePackages, isPrimaryByCategoryId],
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
        key: entryToKey(s.packageId, s.billingCycle),
        isMain: s.isMain,
      })),
    [initial],
  );

  const form = useForm<ExternalPackageFormInput>({
    resolver: zodResolver(externalPackageSchema),
    defaultValues: { selections: initialSelections },
  });
  const { control, handleSubmit, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, externalPackageSchema);

  // Same "initial arrives after mount" gotcha as CompanyDetailsStep — a
  // resumed draft's `initial` is only known once it finishes loading
  // asynchronously, after this step has already mounted with react-hook-
  // form's one-time `defaultValues` read.
  useEffect(() => {
    if (initial) {
      form.reset({ selections: initialSelections });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  // The package ATS Funnl picked, selected once the catalog has loaded —
  // unless the registrant already has a selection to come back to.
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current || initial || !preselectPackageId) {
      return;
    }
    const entry = availablePackageById.get(preselectPackageId);
    const cycle = entry?.cycles.find((c) => c.cycle === 'monthly') ?? entry?.cycles[0];
    if (!entry || !cycle || isPrimaryByCategoryId.size === 0) {
      return;
    }
    preselected.current = true;
    const isMain =
      entry.pkg.packageCategoryId != null && isPrimaryByCategoryId.get(entry.pkg.packageCategoryId) === true;
    form.reset({ selections: [{ key: cycle.key, isMain }] });
  }, [availablePackageById, isPrimaryByCategoryId, initial, preselectPackageId, form]);

  const watchedSelections = useWatch({ control, name: 'selections' }) ?? EMPTY_SELECTIONS;
  const selectedMainPackageId = useMemo(() => {
    const main = watchedSelections.find((s) => s.isMain);
    return main ? keyToPackageId(main.key) : null;
  }, [watchedSelections]);

  const handleToggle = (packageId: string, cycle: BillingCycle, isMainSection: boolean) => {
    const key = entryToKey(packageId, cycle);
    const current = form.getValues('selections') ?? [];
    const existingForPackage = current.find((s) => keyToPackageId(s.key) === packageId);

    let next: SelectionEntry[];
    if (existingForPackage?.key === key) {
      // Same package, same cycle already selected — toggle off.
      next = current.filter((s) => s.key !== key);
    } else if (existingForPackage) {
      // Same package, different cycle selected — swap in place, preserving isMain.
      next = current.map((s) => (s.key === existingForPackage.key ? { key, isMain: s.isMain } : s));
    } else if (isMainSection) {
      // Main is a 0-1 radio — picking one replaces any previous Main pick,
      // but never touches Add-on selections.
      next = [...current.filter((s) => !s.isMain), { key, isMain: true }];
    } else {
      next = [...current, { key, isMain: false }];
    }
    form.setValue('selections', next, { shouldValidate: true, shouldDirty: true });
  };

  const toPackageSelection = (values: ExternalPackageFormInput): PackageSelection | null => {
    const selections: PackageSelectionEntry[] = [];
    for (const s of values.selections) {
      const [packageId, cycle] = s.key.split(':') as [string, BillingCycle];
      const entry = availablePackageById.get(packageId);
      const cycleOpt = entry?.cycles.find((c) => c.cycle === cycle);
      if (!entry || !cycleOpt) return null;
      selections.push({
        packageId: entry.pkg.id,
        packageName: entry.pkg.name,
        billingCycle: cycle,
        price: cycleOpt.price,
        // Required (Main) product first, then the package's own order — the
        // same order the client resume page gets from the backend
        // (findRequestPackageProductUuids), so the Forms step shows the same
        // form whether reached right after payment or via the email link.
        backendProductIds: [...entry.pkg.products]
          .sort((a, b) => Number(b.isRequired) - Number(a.isRequired))
          .map((p) => p.productId),
        isMain: s.isMain,
      });
    }
    return selections.length > 0 ? { selections } : null;
  };

  const handleFormSubmit = handleSubmit((values) => {
    const selection = toPackageSelection(values);
    if (selection) onSubmit(selection);
  });

  return (
    // `h-full min-h-0 flex-col` — mirrors the internal onboarding wizard's
    // own PackageStep.tsx: the header and the Back/Continue footer stay
    // fixed in place, and only the package grid scrolls, in its own bounded
    // region below.
    <form onSubmit={handleFormSubmit} className="flex h-full min-h-0 flex-col gap-4 sm:gap-5">
      <div className="shrink-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Package selection</p>
        <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Select package</h2>
        <CollapsibleDescription>
          {locked
            ? 'Your package has already been chosen — shown here with its included products and price.'
            : 'Pick at most one Main package, plus any number of Add-on packages. Each package bundles a fixed set of products — its included products and pricing for every available billing cycle are shown below. Funnel (client visibility portal) is always bundled — never separately purchasable.'}
        </CollapsibleDescription>
      </div>

      {/* `px-1` — without it a package card's own focus ring gets clipped by
          this scroll container's edge, since `overflow-y-auto` forces
          `overflow-x` to `auto` too per the CSS spec. Same fix already
          applied to the internal onboarding wizard's own step components
          (PackageStep.tsx et al.). */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
      {packagesLoading ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-xl border-2 border-border p-2.5 space-y-2 sm:p-4">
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
          name="selections"
          control={control}
          render={({ field }) => (
            <div className="space-y-4 sm:space-y-6">
              <PackageSectionGroup
                title="Main Packages"
                entries={mainPackages}
                isMainSection
                selections={field.value ?? []}
                selectedMainPackageId={selectedMainPackageId}
                readOnly={readOnly || locked}
                onToggle={handleToggle}
              />
              <PackageSectionGroup
                title="Add-on Packages"
                entries={addonPackages}
                isMainSection={false}
                selections={field.value ?? []}
                selectedMainPackageId={selectedMainPackageId}
                readOnly={readOnly || locked}
                onToggle={handleToggle}
              />
            </div>
          )}
        />
      )}
      </div>

      {errors.selections ? (
        <p className="shrink-0 text-xs font-medium text-destructive">{errors.selections.message}</p>
      ) : null}

      <div className="flex shrink-0 justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={readOnly || packagesLoading || !isFormValid}>
          Continue
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
