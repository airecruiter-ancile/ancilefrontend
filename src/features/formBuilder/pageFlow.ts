import type { FormField } from '@/types/domain';

export interface FormPage {
  key: string;
  title: string;
  fields: FormField[];
}

/**
 * Splits an already-ordered, already-visible field list into pages using
 * each field's own `pageBreak` flag (set from the Form Builder on a
 * Heading/Sub heading field — form-modules.spec.md). Returns `null` when no
 * field in the list has `pageBreak` set, so the caller renders exactly as
 * before this feature: one continuous, unpaginated list.
 *
 * Works identically for a single product's fields or a multi-product
 * package's flattened field list (`ProductFormStep.tsx`'s `visibleFields`
 * already concatenates every selected product's fields in product order) —
 * a page break anywhere in the sequence just starts a new page, with no
 * per-product special-casing needed.
 */
/** A page's title comes from its own leading Heading/Sub heading field's
 * label when it has one — including page 1's, even though nothing marks
 * the very first field as a "page break" (there's no earlier page to break
 * away from). Any other field type falls back to the generic "Page N". */
function isTitleField(field: FormField): boolean {
  return field.type === 'heading' || field.type === 'subheading';
}

export function buildFormPages(fields: FormField[]): FormPage[] | null {
  const hasBreaks = fields.some((f) => f.pageBreak);
  if (!hasBreaks) return null;

  const pages: FormPage[] = [];
  let current: FormField[] = [];
  const first = fields[0];
  let title = (first && isTitleField(first) && first.label) || 'Page 1';

  for (const field of fields) {
    if (field.pageBreak && current.length > 0) {
      pages.push({ key: `page-${pages.length}`, title, fields: current });
      current = [];
      title = (isTitleField(field) && field.label) || `Page ${pages.length + 1}`;
    }
    current.push(field);
  }
  if (current.length > 0) {
    pages.push({ key: `page-${pages.length}`, title, fields: current });
  }
  return pages;
}
