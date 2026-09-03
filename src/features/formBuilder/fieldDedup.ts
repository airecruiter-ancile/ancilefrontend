import type { FormField, FormFieldType, FormTemplate } from '@/types/domain';

/**
 * Detects fields that ask the same underlying question across two or more
 * products' independently-authored form templates, so the onboarding
 * wizard's combined Forms step (ProductFormStep) can render — and collect —
 * the answer once instead of once per product.
 *
 * Two-tier match, cheapest/most-authoritative first:
 *  1. Shared `dataRequirementId`/`requirementCode` — an admin-declared link
 *     (BRD-007). Always correct when present on both sides.
 *  2. A fixed synonym table for the small set of near-universal
 *     contact/identity concepts every onboarding form tends to duplicate
 *     (name/email/phone/company/address). Deliberately narrow — exact
 *     normalized-label lookup only, no fuzzy/substring matching — so two
 *     fields never merge just because they share a word.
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

interface FieldWithProduct {
  productId: string;
  field: FormField;
}

function dataRequirementKey(f: FormField): string | null {
  if (f.dataRequirementId != null) return `dr:${f.dataRequirementId}`;
  if (f.requirementCode) return `rc:${f.requirementCode}`;
  return null;
}

export function mergeFieldsAcrossProducts(
  results: { productId: string; template: FormTemplate | null }[],
): MergedFieldGroup[] {
  const ordered: FieldWithProduct[] = [];
  for (const r of results) {
    for (const field of r.template?.fields ?? []) {
      ordered.push({ productId: r.productId, field });
    }
  }

  const groups: MergedFieldGroup[] = [];
  // Tier-1 groups keyed by dataRequirementId/requirementCode; tier-2 keyed by synonym concept.
  const byDataRequirement = new Map<string, MergedFieldGroup>();
  const bySynonym = new Map<string, MergedFieldGroup>();

  for (const { productId, field } of ordered) {
    const drKey = dataRequirementKey(field);
    if (drKey) {
      const existing = byDataRequirement.get(drKey);
      if (existing) {
        existing.members.push({ productId, field });
        existing.field = { ...existing.field, required: existing.field.required || field.required };
        continue;
      }
      const group: MergedFieldGroup = { key: `dr:${field.id}`, field, members: [{ productId, field }] };
      byDataRequirement.set(drKey, group);
      groups.push(group);
      continue;
    }

    const synKey = synonymKeyFor(normalizeLabel(field.label));
    if (synKey) {
      const existing = bySynonym.get(synKey);
      if (existing) {
        existing.members.push({ productId, field });
        existing.field = {
          ...existing.field,
          required: existing.field.required || field.required,
        };
        continue;
      }
      const group: MergedFieldGroup = {
        key: `syn:${synKey}`,
        field: { ...field, type: SYNONYM_GROUPS[synKey]!.type },
        members: [{ productId, field }],
      };
      bySynonym.set(synKey, group);
      groups.push(group);
      continue;
    }

    // No tier-1 or tier-2 match — single-member group keyed by the field's own id.
    groups.push({ key: field.id, field, members: [{ productId, field }] });
  }

  // A tier-1/tier-2 bucket that ended up with exactly one member never had an
  // actual duplicate to merge with — collapse it back to an untouched
  // identity group so a lone field renders with its authored type/id exactly
  // as before this module existed (e.g. a single selected product's "full
  // name" field must stay PHONE-typed, not get pinned to the "name" synonym's
  // text type, when there's no second "name"-like field to reconcile with).
  return groups.map((group) =>
    group.members.length === 1
      ? { key: group.members[0]!.field.id, field: group.members[0]!.field, members: group.members }
      : group,
  );
}
