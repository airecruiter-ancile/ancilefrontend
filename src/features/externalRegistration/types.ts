import type { ExternalBillingCycle, ExternalBillingFormInput, ExternalCompanyFormInput } from './schemas';

/**
 * 2026-09-15 — a package is picked directly now (internal wizard's own
 * PackageStep.tsx pattern), not derived from a separate product-selection
 * step — `backendProductIds` comes from the *picked package's own* bundled
 * products, same as internal's `PackageSection.backendProductIds`. There's
 * no more standalone `ProductsSelection` in the draft at all.
 *
 * 2026-09-29 — one entry per selected package (feature parity with the
 * internal wizard's own multi-package selection): 0-1 entry may set
 * `isMain: true` (the Main Packages section is a true radio, at most one
 * pick), any number may come from Add-on Packages. Each entry keeps its own
 * independent `billingCycle` — no shared-cycle requirement across
 * selections, same as internal.
 */
export interface PackageSelectionEntry {
  packageId: string;
  packageName: string;
  billingCycle: ExternalBillingCycle;
  price: number;
  backendProductIds: string[];
  isMain: boolean;
}

export interface PackageSelection {
  selections: PackageSelectionEntry[];
}

/**
 * 2026-09-29 — which single package's bundled products drive the "Other
 * Info" step's forms: the Main package if one is selected, else (Main is
 * optional) the first Add-on the registrant selected. `selections` is built
 * in selection order (`SelectPackageStep.tsx`'s `handleToggle` pure-appends
 * new Add-ons and never reorders on a cycle swap), so when no Main is
 * present every entry is an Add-on and `selections[0]` already *is* "the
 * first Add-on selected" — no separate branch needed. Every other selected
 * package is still billed/provisioned as normal; it just contributes no
 * form fields here.
 *
 * 2026-09-29 (later same day) — `productsWithForm`, when passed, adds a
 * fall-through: the top-priority package (Main, else first-selected Add-on)
 * might itself have no product with a published onboarding form configured
 * (e.g. Main-less registration where the first Add-on picked has no form but
 * a later one does) — in that case, skip forward through the same priority
 * order to the first package that DOES have at least one product with a
 * form, rather than showing a blank Other Info step for a package that was
 * never going to render anything. Falls back to the top-priority package
 * (the no-arg behavior) if none of the selected packages have any form at
 * all — same empty-state result either way, since none of them have fields
 * to show.
 */
export function getWinningPackageSelection(
  pkg: PackageSelection | undefined,
  productsWithForm?: ReadonlySet<string>,
): PackageSelectionEntry | undefined {
  const selections = pkg?.selections ?? [];
  if (selections.length === 0) return undefined;
  const main = selections.find((s) => s.isMain);
  const priorityOrdered = main ? [main, ...selections.filter((s) => s !== main)] : selections;
  if (!productsWithForm) return priorityOrdered[0];
  return (
    priorityOrdered.find((s) => s.backendProductIds.some((id) => productsWithForm.has(id))) ??
    priorityOrdered[0]
  );
}

export interface ExternalDraft {
  company?: ExternalCompanyFormInput;
  package?: PackageSelection;
  billing?: ExternalBillingFormInput;
}

// 2026-09-15 — collapsed from 7 steps to these exact 5, originally matching
// the internal onboarding wizard's own WIZARD_STEPS one-for-one (same keys,
// same labels): 'package' now picks a package directly (no separate
// product-selection screen, same as internal's own PackageStep.tsx). The
// primary ClientUser row is created atomically with the customer server-side
// (see CustomerRepository.createWithPrimaryUser) — there is no separate
// "add users" step/phase in this flow at all.
//
// 2026-09-24 — the last step's LABEL (not its key) diverged from the
// internal wizard's "Forms" as part of the "Client Operations" rebrand of
// this external page only; the internal wizard's own step still reads
// "Forms". `key: 'forms'` is unchanged — it's used programmatically
// throughout ExternalRegistrationPage.tsx's `switch`/`goToStep` calls.
export const EXTERNAL_STEPS = [
  { key: 'company', label: 'Company' },
  { key: 'package', label: 'Package' },
  { key: 'billing', label: 'Billing' },
  { key: 'payment', label: 'Payment' },
  { key: 'forms', label: 'Other Info' },
] as const;

export type ExternalStepKey = (typeof EXTERNAL_STEPS)[number]['key'];
