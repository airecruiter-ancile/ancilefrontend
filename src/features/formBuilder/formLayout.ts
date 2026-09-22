import type { FormField } from '@/types/domain';

/**
 * Packs an ordered list of colSpan-bearing items into visual rows purely
 * from cumulative colSpan — no separate row id is persisted. A new row
 * starts once adding the next item's width would exceed 12. Generic so the
 * same algorithm serves both a template's fields (`groupFieldsIntoRows`
 * below) and a single Checkbox/Multi Checkbox field's own options (each
 * option has its own width, same 12-column scale).
 */
export function packByColSpan<T extends { colSpan?: number }>(items: T[]): T[][] {
  const rows: T[][] = [];
  let current: T[] = [];
  let currentSum = 0;
  for (const item of items) {
    const span = item.colSpan ?? 12;
    if (current.length > 0 && currentSum + span > 12) {
      rows.push(current);
      current = [];
      currentSum = 0;
    }
    current.push(item);
    currentSum += span;
  }
  if (current.length > 0) rows.push(current);
  return rows;
}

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
  return packByColSpan(fields);
}

export interface SizedOption {
  value: string;
  colSpan: number;
}

/**
 * Pairs a Checkbox/Multi Checkbox field's `options` with their per-option
 * `optionColSpans` (falling back to 12/full-width for any option that
 * doesn't have one — every option on every field before this feature) and
 * packs them into rows the same way fields themselves are packed, so
 * options can render side-by-side in a grid instead of always stacked
 * one-per-line.
 */
export function packFieldOptions(options: string[], optionColSpans?: number[]): SizedOption[][] {
  const sized: SizedOption[] = options.map((value, idx) => ({
    value,
    colSpan: optionColSpans?.[idx] ?? 12,
  }));
  return packByColSpan(sized);
}
