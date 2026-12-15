import { describe, expect, it } from 'vitest';

import { buildFormPages, canStartPage, pageStarts } from './pageFlow';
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

// In this app a "page break" is the `pageBreak` flag on a Heading / Sub
// heading (there is no separate page-break block), and the flagged heading is
// itself the first block of its new page — so every field counts as content.
describe('pageStarts — the page each block really opens (same rule as buildFormPages)', () => {
  const text = (id: string) => makeField({ id });
  const heading = (id: string, pageBreak = false) =>
    makeField({ id, type: 'heading', kind: 'display', label: id, pageBreak });

  it('numbers the headings that start page 2, 3 …', () => {
    const fields = [text('a'), heading('vehicle', true), text('b'), heading('driver', true), text('c')];
    expect(Object.fromEntries(pageStarts(fields))).toEqual({ vehicle: 2, driver: 3 });
  });

  it('a "new page" heading at the very top starts nothing (the form already starts on page 1)', () => {
    expect(Object.fromEntries(pageStarts([heading('applicant', true)]))).toEqual({});
    expect(Object.fromEntries(pageStarts([heading('applicant', true), text('a')]))).toEqual({});
  });

  it('a heading with the flag off starts nothing', () => {
    expect(Object.fromEntries(pageStarts([text('a'), heading('h'), text('b')]))).toEqual({});
  });

  it('two "new page" headings in a row: the second starts page 2 (page 1 holds the first)', () => {
    const fields = [heading('applicant', true), heading('vehicle', true), text('a')];
    expect(Object.fromEntries(pageStarts(fields))).toEqual({ vehicle: 2 });
  });

  it.each([
    [[text('a'), heading('h1', true), text('b')]],
    [[heading('h0', true), text('a'), heading('h1', true), heading('h2', true), text('b')]],
    [[heading('h0', true), text('a')]],
    [[text('a'), text('b'), heading('h1', true)]],
    [[heading('h0'), text('a'), heading('h1', true), text('b'), heading('h2', true)]],
  ])('agrees with buildFormPages (%#)', (fields) => {
    const pages = buildFormPages(fields) ?? [{ fields }];
    const expected = Object.fromEntries(
      pages.slice(1).map((page, index) => [page.fields[0]?.id, index + 2]),
    );
    expect(Object.fromEntries(pageStarts(fields))).toEqual(expected);
  });
});

describe('canStartPage', () => {
  const text = (id: string) => makeField({ id });
  const heading = (id: string) => makeField({ id, type: 'heading', kind: 'display', label: id });

  it('is false for the first block of the form, true once anything comes before it', () => {
    const fields = [heading('applicant'), text('first'), heading('vehicle')];
    expect(canStartPage(fields, 'applicant')).toBe(false);
    expect(canStartPage(fields, 'vehicle')).toBe(true);
    expect(canStartPage(fields, 'first')).toBe(true);
  });

  it('is true for a field it does not know (a new field is added at the end)', () => {
    expect(canStartPage([text('a')], 'new')).toBe(true);
    expect(canStartPage([], 'new')).toBe(false);
  });
});

