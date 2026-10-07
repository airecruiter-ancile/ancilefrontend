// Spec: ancilefrontend/.ai-context/specs/form-builder.spec.md
// Tasks: form-builder.T05 (palette), form-builder.T07 (preview renderer)
// ACs:   form-builder.AC1, form-builder.AC3, form-builder.AC4
// UTs:   form-builder.UT01, form-builder.UT03, form-builder.UT04
//
// RED PHASE — FieldTypePalette / PreviewField are not exported yet on first
// run (or don't yet branch on `kind`). Implementation in FormEditor.tsx turns
// this GREEN.

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { FieldTypePalette, getVisibleFieldControls, PreviewField } from './FormEditor';
import type { FormField } from '@/types/domain';

// AC2_REV1 (client feedback on the live properties panel, 2026-09-03)
// UTs: form-builder.UT06, form-builder.UT07
//
// RED PHASE — `getVisibleFieldControls` does not exist yet on first run.
describe('getVisibleFieldControls (form-builder.T09, AC2_REV1)', () => {
  it('shows every control for an existing input type (form-builder.AC2 baseline)', () => {
    expect(getVisibleFieldControls('text')).toEqual({
      label: true,
      text: false,
      placeholder: true,
      helpText: true,
      required: true,
      options: false,
      conditional: true,
      dataRequirement: true,
      pageBreak: false,
      textStyle: false,
      numberRange: false,
      textLength: true,
    });
  });

  it('shows the Min/Max value range control for Number fields only', () => {
    expect(getVisibleFieldControls('number').numberRange).toBe(true);
    expect(getVisibleFieldControls('text').numberRange).toBe(false);
    expect(getVisibleFieldControls('email').numberRange).toBe(false);
  });

  it('shows the character-length control for Text input and Long text fields only', () => {
    expect(getVisibleFieldControls('text').textLength).toBe(true);
    expect(getVisibleFieldControls('textarea').textLength).toBe(true);
    expect(getVisibleFieldControls('email').textLength).toBe(false);
    expect(getVisibleFieldControls('number').textLength).toBe(false);
  });

  it.each(['heading', 'subheading'] as const)(
    'shows only Label for %s — placeholder/help/required/dataRequirement hidden (form-builder.UT06)',
    (type) => {
      expect(getVisibleFieldControls(type)).toEqual({
        label: true,
        text: false,
        placeholder: false,
        helpText: false,
        required: false,
        options: false,
        conditional: type === 'subheading',
        dataRequirement: false,
        pageBreak: true,
        textStyle: true,
        numberRange: false,
        textLength: false,
      });
    },
  );

  it('shows only Text (replacing Label) for paragraph (form-builder.UT07)', () => {
    expect(getVisibleFieldControls('paragraph')).toEqual({
      label: false,
      text: true,
      placeholder: false,
      helpText: false,
      required: false,
      options: false,
      conditional: false,
      dataRequirement: false,
      pageBreak: false,
      textStyle: false,
      numberRange: false,
      textLength: false,
    });
  });
});

describe('FieldTypePalette (form-builder.T05, UT01)', () => {
  it('renders all 10 existing field types plus the 3 new layout types (form-builder.AC1)', () => {
    render(<FieldTypePalette activeType="text" onSelect={vi.fn()} />);

    for (const label of ['Text input', 'Number', 'Email', 'Phone', 'Date', 'Dropdown', 'Multi-select', 'Checkbox', 'Long text', 'File upload']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    for (const label of ['Heading', 'Sub heading', 'Paragraph']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });
});

function makeField(overrides: Partial<FormField>): FormField {
  return {
    id: 'fld-1',
    type: 'text',
    kind: 'input',
    label: 'Test label',
    required: false,
    colSpan: 12,
    ...overrides,
  };
}

describe('PreviewField — display kind rendering (form-builder.T07, UT03/UT04)', () => {
  it('renders a paragraph field as plain text, not an input control (form-builder.AC3)', () => {
    const field = makeField({ type: 'paragraph', kind: 'display', label: 'Some intro copy' });
    render(<PreviewField field={field} />);

    expect(screen.getByText('Some intro copy')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('renders a heading field as plain text using the label as content (form-builder.AC3)', () => {
    const field = makeField({ type: 'heading', kind: 'display', label: 'Section title' });
    render(<PreviewField field={field} />);

    expect(screen.getByText('Section title')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('leaves an existing input type (text) rendering as a disabled Input, unchanged (form-builder.AC4)', () => {
    const field = makeField({ type: 'text', kind: 'input', label: 'Name', placeholder: 'Jane Doe' });
    render(<PreviewField field={field} />);

    const input = screen.getByPlaceholderText('Jane Doe');
    expect(input.tagName).toBe('INPUT');
    expect(input).toBeDisabled();
  });
});
