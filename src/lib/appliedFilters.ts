/** One filter in use, shown as a removable chip under a list's filters ("Status: Active ×"). */
export interface AppliedFilter {
  key: string;
  label: string;
  value: string;
  onClear: () => void;
}

/** A filter control's look while it's narrowing the list (anything but "All"). */
export const ACTIVE_FILTER_CLASS = 'border-primary font-medium text-primary';

/** A chip for a dropdown filter that isn't 'all' — its value shown by the option's label. */
export function optionChip(
  key: string,
  label: string,
  value: string,
  options: readonly { value: string; label: string }[] | undefined,
  onClear: () => void,
): AppliedFilter[] {
  if (value === 'all' || value === '') return [];
  return [{ key, label, value: options?.find((o) => o.value === value)?.label ?? value, onClear }];
}

/** A chip for a free-text filter (the search box), when it has text. */
export function textChip(key: string, label: string, value: string, onClear: () => void): AppliedFilter[] {
  const text = value.trim();
  return text ? [{ key, label, value: text, onClear }] : [];
}

/** A chip for a From → To date range (yyyy-mm-dd inputs), when either end is set. */
export function dateRangeChip(from: string, to: string, onClear: () => void): AppliedFilter[] {
  if (!from && !to) return [];
  const show = (iso: string) => {
    const [y, m, d] = iso.split('-');
    return y && m && d ? `${m}-${d}-${y}` : iso;
  };
  const value = from && to ? `${show(from)} → ${show(to)}` : from ? `from ${show(from)}` : `until ${show(to)}`;
  return [{ key: 'dates', label: 'Dates', value, onClear }];
}

/** The Active / Inactive status filter most catalog lists have. */
export const ACTIVE_INACTIVE_OPTIONS: { value: 'active' | 'inactive'; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];
