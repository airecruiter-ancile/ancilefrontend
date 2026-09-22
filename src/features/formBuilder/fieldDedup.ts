import type { FormField, FormFieldType, FormTemplate } from '@/types/domain';

/**
 * Was: detects fields that ask the same underlying question across two or
 * more products' independently-authored form templates, so the onboarding
 * wizard's combined Forms step (ProductFormStep) can render — and collect —
 * the answer once instead of once per product.
 *
 * 2026-09-22 — that merging is currently disabled (see
 * `mergeFieldsAcrossProducts`'s own doc comment below); every product's
 * fields render separately, one set per product. The two-tier match this
 * comment used to describe (shared `dataRequirementId`/`requirementCode`,
 * then a synonym table for name/email/phone/company/address) is kept here
 * only as a record of what re-enabling it would restore.
 */

export interface MergedFieldGroup {
  /** Stable key for this group — used as the react-hook-form field name. */
  key: string;
  /** The field rendered to represent this group. */
  field: FormField;
  /** Every underlying (product, field) this group's single answer must be written back to. */
  members: { productId: string; field: FormField }[];
}

const SYNONYM_GROUPS: Record<string, { variants: string[]; type: FormFieldType }> = {
  name: {
    variants: ['name', 'full name', 'fullname', 'customer name', 'contact name', 'your name'],
    type: 'text',
  },
  email: {
    variants: ['email', 'email address', 'e-mail'],
    type: 'email',
  },
  phone: {
    variants: ['phone', 'phone number', 'mobile', 'mobile number', 'contact number'],
    type: 'phone',
  },
  company: {
    variants: ['company', 'company name', 'organization', 'organisation'],
    type: 'text',
  },
  address: {
    variants: ['address', 'company address', 'mailing address'],
    type: 'text',
  },
};

const VARIANT_TO_SYNONYM_KEY: Map<string, string> = new Map();
for (const [key, { variants }] of Object.entries(SYNONYM_GROUPS)) {
  for (const variant of variants) VARIANT_TO_SYNONYM_KEY.set(variant, key);
}

export function normalizeLabel(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');
}

/** Returns the canonical synonym key (e.g. `"name"`) for a normalized label, or null if it matches no known concept. */
export function synonymKeyFor(normalizedLabel: string): string | null {
  return VARIANT_TO_SYNONYM_KEY.get(normalizedLabel) ?? null;
}

/**
 * 2026-09-22 — cross-product merging disabled for now (explicit ask: a
 * client with a multi-product package answers every product's form fields
 * separately, one set per product, even when two products happen to ask the
 * same underlying question like "Name" — no more asked-once deduplication).
 * Every field becomes its own single-member group, in product order, exactly
 * as authored. `normalizeLabel`/`synonymKeyFor`/`SYNONYM_GROUPS` above are
 * left in place (unused by this function) so re-enabling the tier-1/tier-2
 * merge is a small, self-contained revert rather than rewriting it from
 * scratch — see git history for this function's prior merging body.
 */
export function mergeFieldsAcrossProducts(
  results: { productId: string; template: FormTemplate | null }[],
): MergedFieldGroup[] {
  const groups: MergedFieldGroup[] = [];
  for (const r of results) {
    for (const field of r.template?.fields ?? []) {
      groups.push({ key: field.id, field, members: [{ productId: r.productId, field }] });
    }
  }
  return groups;
}
