import type { FormField } from '@/types/domain';

/**
 * Groups an ordered field list into visual rows purely from cumulative
 * colSpan — no separate row id is persisted. A new row starts once adding
 * the next field's width would exceed 12.
 *
 * Shared between FormEditor's own canvas/preview and the onboarding wizard's
 * ProductFormStep so a form always renders in the same layout it was built
 * in — one algorithm, not two that can drift apart.
 */
export function groupFieldsIntoRows(fields: FormField[]): FormField[][] {
  const rows: FormField[][] = [];
  let current: FormField[] = [];
  let currentSum = 0;
  for (const field of fields) {
    const span = field.colSpan ?? 12;
    if (current.length > 0 && currentSum + span > 12) {
      rows.push(current);
      current = [];
      currentSum = 0;
    }
    current.push(field);
    currentSum += span;
  }
  if (current.length > 0) rows.push(current);
  return rows;
}
