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

/**
 * The page each block really opens in the published form: field id → page
 * number (2, 3 …), by the same rule as `buildFormPages` — a `pageBreak` field
 * starts a new page only when the current page already has something on it,
 * and that field is itself the new page's first block. So a "new page"
 * heading at the very top opens nothing. Show-when / hide-when conditions are
 * ignored here (they depend on the answers); the builder shows the layout as
 * written.
 */
export function pageStarts(fields: FormField[]): Map<string, number> {
  const starts = new Map<string, number>();
  let page = 1;
  let pageHasContent = false;
  for (const field of fields) {
    if (field.pageBreak && pageHasContent) {
      page += 1;
      starts.set(field.id, page);
    }
    pageHasContent = true;
  }
  return starts;
}

/**
 * Whether "Start a new page here" can take effect on this field: something
 * must come before it (page 1 already starts at the top). A field not in the
 * list yet is one being added, which goes at the end.
 */
export function canStartPage(fields: FormField[], fieldId: string): boolean {
  const index = fields.findIndex((f) => f.id === fieldId);
  return index === -1 ? fields.length > 0 : index > 0;
}

