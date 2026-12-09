// Spec: ancilefrontend/.ai-context/specs/form-builder.spec.md
// Task: form-builder.T04a — fix toFrontendField's type-case mapping bug
// ACs:  form-builder.AC3 (PreviewInput must render the real type, which requires
//       `type` to actually be lowercase once it reaches frontend consumers)
//
// RED PHASE — the backend's Prisma-generated FormFieldType enum is uppercase on
// the wire ("TEXT", "PARAGRAPH", ...); toFrontendField currently passes `type`
// through unchanged, so every frontend switch/lookup that compares against the
// lowercase FormFieldType union silently fails against real data. This test
// exercises toFrontendField directly against an uppercase backend payload.

import { describe, expect, it } from 'vitest';

import { toFrontendField } from './api';

describe('toFrontendField — backend/frontend type-case contract (form-builder.T04a)', () => {
  it.each([
    ['TEXT', 'text'],
    ['DROPDOWN', 'dropdown'],
    ['HEADING', 'heading'],
    ['SUBHEADING', 'subheading'],
    ['PARAGRAPH', 'paragraph'],
  ])('lowercases backend type %s to frontend type %s (form-builder.AC3)', (backendType, expectedType) => {
    const field = toFrontendField({
      id: 'fld-1',
      // Backend wire shape genuinely sends the uppercase Prisma enum value.
      type: backendType as never,
      label: 'Test field',
      required: false,
      options: [],
      fieldOrder: 0,
      colSpan: 12,
    });

    expect(field.type).toBe(expectedType);
  });

  it('derives kind: "display" for the new layout types and "input" for existing types', () => {
    const heading = toFrontendField({
      id: 'fld-1',
      type: 'HEADING' as never,
      label: 'Section title',
      required: false,
      options: [],
      fieldOrder: 0,
      colSpan: 12,
    });
    const text = toFrontendField({
      id: 'fld-2',
      type: 'TEXT' as never,
      label: 'Name',
      required: false,
      options: [],
      fieldOrder: 1,
      colSpan: 12,
    });

    expect(heading.kind).toBe('display');
    expect(text.kind).toBe('input');
  });
});

// Spec: .ai-context/specs/form-builder-field-enhancements.spec.md (fbe.UT12)
describe('toFrontendField — phone and Image upload settings', () => {
  it('maps the new settings', () => {
    const field = toFrontendField({
      id: 'fld-img',
      type: 'IMAGE',
      label: 'Documents',
      required: true,
      options: ['Aadhaar card'],
      optionImageUrls: ['/uploads/form-examples/a.png'],
      maxFileSizeMb: 10,
      countryCode: null,
      fieldOrder: 0,
      colSpan: 12,
    });
    expect(field).toMatchObject({
      type: 'image',
      kind: 'input',
      options: ['Aadhaar card'],
      optionImageUrls: ['/uploads/form-examples/a.png'],
      maxFileSizeMb: 10,
      countryCode: undefined,
    });
  });

  it('keeps a phone country code', () => {
    const field = toFrontendField({
      id: 'fld-phone',
      type: 'PHONE',
      label: 'Phone',
      required: false,
      options: [],
      countryCode: '+91',
      fieldOrder: 0,
      colSpan: 6,
    });
    expect(field.countryCode).toBe('+91');
  });
});
