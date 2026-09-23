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

// A literal lookup, not a template-string class name (`sm:col-span-${n}`) —
// Tailwind's JIT scanner only picks up classes it finds as plain string
// literals in the source; a dynamically-built class name that only exists
// at runtime gets purged and silently does nothing. This map exists so
// every possible class string appears literally here, once.
const COL_SPAN_CLASSES: Record<number, string> = {
  1: 'col-span-12 sm:col-span-1',
  2: 'col-span-12 sm:col-span-2',
  3: 'col-span-12 sm:col-span-3',
  4: 'col-span-12 sm:col-span-4',
  5: 'col-span-12 sm:col-span-5',
  6: 'col-span-12 sm:col-span-6',
  7: 'col-span-12 sm:col-span-7',
  8: 'col-span-12 sm:col-span-8',
  9: 'col-span-12 sm:col-span-9',
  10: 'col-span-12 sm:col-span-10',
  11: 'col-span-12 sm:col-span-11',
  12: 'col-span-12 sm:col-span-12',
};

/**
 * A form-builder colSpan (1-12, on a `sm:grid-cols-12` row) as a responsive
 * Tailwind class: always full width below the `sm` breakpoint, the
 * configured width at `sm` and up. Replaces a bare inline
 * `style={{ gridColumn: `span ${colSpan}` }}`, which has no breakpoint of
 * its own — a half-width field stayed half-width (cramped, sometimes
 * unreadable) even at phone widths. Every caller that lays out
 * colSpan-bearing cells in a `grid-cols-12`-family row should use this
 * instead of building the style/class inline.
 */
export function colSpanClass(colSpan: number): string {
  return COL_SPAN_CLASSES[colSpan] ?? COL_SPAN_CLASSES[12]!;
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
