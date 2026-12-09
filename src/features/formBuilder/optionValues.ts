import type { FormField } from '@/types/domain';

/**
 * A Dropdown option's default stored value, derived from its label:
 * "Yes, please!" → "yes-please" (form-builder-field-enhancements fbe.AC8).
 */
export function optionValueSlug(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Each option's label (shown) and stored value (saved). A dropdown without
 * stored values — every one before this feature — saves the label itself. */
export function fieldOptionEntries(field: Pick<FormField, 'options' | 'optionValues'>): {
  label: string;
  value: string;
}[] {
  return (field.options ?? []).map((label, i) => ({
    label,
    value: field.optionValues?.[i] || label,
  }));
}

/** The label to show for a saved answer; an unknown value is shown as-is. */
export function optionLabelFor(field: Pick<FormField, 'options' | 'optionValues'>, value: string): string {
  return fieldOptionEntries(field).find((entry) => entry.value === value)?.label ?? value;
}
