import { describe, expect, it } from 'vitest';

import { buildFormPages } from './pageFlow';
import type { FormField } from '@/types/domain';

function makeField(overrides: Partial<FormField>): FormField {
  return {
    id: overrides.id ?? 'fld',
    type: 'text',
    kind: 'input',
    label: overrides.label ?? 'Field',
    required: false,
    colSpan: 12,
    ...overrides,
  };
}

describe('buildFormPages', () => {
  it('returns null when no field has pageBreak set', () => {
    const fields = [makeField({ id: '1' }), makeField({ id: '2' }), makeField({ id: '3' })];
    expect(buildFormPages(fields)).toBeNull();
  });

  it('splits into pages at each pageBreak field, using its label as the next page title — including page 1\'s own leading heading', () => {
    const fields = [
      makeField({ id: '1', type: 'heading', kind: 'display', label: 'Personal Info' }),
      makeField({ id: '2' }),
      makeField({ id: '3' }),
      makeField({ id: '4', type: 'heading', kind: 'display', label: 'Employment', pageBreak: true }),
      makeField({ id: '5' }),
    ];
    const pages = buildFormPages(fields);
    expect(pages).toHaveLength(2);
    expect(pages![0].title).toBe('Personal Info');
    expect(pages![0].fields.map((f) => f.id)).toEqual(['1', '2', '3']);
    expect(pages![1].title).toBe('Employment');
    expect(pages![1].fields.map((f) => f.id)).toEqual(['4', '5']);
  });

  it('a pageBreak field as the very first field does not create a leading empty page, and still titles page 1 from it', () => {
    const fields = [
      makeField({ id: '1', type: 'heading', kind: 'display', label: 'Intro', pageBreak: true }),
      makeField({ id: '2' }),
    ];
    const pages = buildFormPages(fields);
    expect(pages).toHaveLength(1);
    expect(pages![0].title).toBe('Intro');
    expect(pages![0].fields.map((f) => f.id)).toEqual(['1', '2']);
  });

  it('falls back to a generic "Page 1" title when the first field is not a heading/subheading', () => {
    const fields = [
      makeField({ id: '1' }),
      makeField({ id: '2', type: 'heading', kind: 'display', label: 'B', pageBreak: true }),
    ];
    const pages = buildFormPages(fields);
    expect(pages![0].title).toBe('Page 1');
    expect(pages![1].title).toBe('B');
  });

  it('splits a multi-product flat field list across the product boundary with no special-casing', () => {
    // Simulates ProductFormStep's `visibleFields` — product A's fields, then
    // product B's, concatenated in order — with product B's own heading
    // marked as a page break.
    const fields = [
      makeField({ id: 'a1' }),
      makeField({ id: 'a2' }),
      makeField({ id: 'b1', type: 'heading', kind: 'display', label: 'Product B details', pageBreak: true }),
      makeField({ id: 'b2' }),
    ];
    const pages = buildFormPages(fields);
    expect(pages).toHaveLength(2);
    expect(pages![0].fields.map((f) => f.id)).toEqual(['a1', 'a2']);
    expect(pages![1].fields.map((f) => f.id)).toEqual(['b1', 'b2']);
  });

  it('supports more than one break', () => {
    const fields = [
      makeField({ id: '1' }),
      makeField({ id: '2', type: 'heading', kind: 'display', label: 'B', pageBreak: true }),
      makeField({ id: '3' }),
      makeField({ id: '4', type: 'heading', kind: 'display', label: 'C', pageBreak: true }),
      makeField({ id: '5' }),
    ];
    const pages = buildFormPages(fields);
    expect(pages).toHaveLength(3);
    expect(pages!.map((p) => p.title)).toEqual(['Page 1', 'B', 'C']);
  });
});
