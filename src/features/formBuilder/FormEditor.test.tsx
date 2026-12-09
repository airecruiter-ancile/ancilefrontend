// Spec: ancilefrontend/.ai-context/specs/form-builder.spec.md
// Tasks: form-builder.T05 (palette), form-builder.T07 (preview renderer)
// ACs:   form-builder.AC1, form-builder.AC3, form-builder.AC4
// UTs:   form-builder.UT01, form-builder.UT03, form-builder.UT04
//
// RED PHASE — FieldTypePalette / PreviewField are not exported yet on first
// run (or don't yet branch on `kind`). Implementation in FormEditor.tsx turns
// this GREEN.

import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import { FieldTypePalette, getVisibleFieldControls } from './FormEditor';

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
      phone: false,
      imageDocuments: false,
      selectionBounds: false,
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
        phone: false,
        imageDocuments: false,
        selectionBounds: false,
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
      phone: false,
      imageDocuments: false,
      selectionBounds: false,
    });
  });

  // Spec: form-builder-field-enhancements.spec.md (fbe.UT04, fbe.UT08)
  it('shows Phone settings (country code + digits) for Phone fields only', () => {
    expect(getVisibleFieldControls('phone').phone).toBe(true);
    expect(getVisibleFieldControls('phone').textLength).toBe(false);
    expect(getVisibleFieldControls('text').phone).toBe(false);
  });

  // fbe.AC9 / fbe.AC10
  it('shows Min/Max selections for Multi-select and Multi Checkbox only', () => {
    expect(getVisibleFieldControls('multiselect').selectionBounds).toBe(true);
    expect(getVisibleFieldControls('multicheckbox').selectionBounds).toBe(true);
    expect(getVisibleFieldControls('dropdown').selectionBounds).toBe(false);
    expect(getVisibleFieldControls('multicheckbox').placeholder).toBe(false);
    expect(getVisibleFieldControls('multiselect').placeholder).toBe(true);
  });

  it('shows Options but no Placeholder for Single choice', () => {
    const controls = getVisibleFieldControls('radio');
    expect(controls.options).toBe(true);
    expect(controls.placeholder).toBe(false);
    expect(controls.selectionBounds).toBe(false);
  });

  it('shows Document names instead of Placeholder/Options for Image upload', () => {
    const controls = getVisibleFieldControls('image');
    expect(controls.imageDocuments).toBe(true);
    expect(controls.placeholder).toBe(false);
    expect(controls.options).toBe(false);
    expect(controls.required).toBe(true);
    expect(controls.conditional).toBe(true);
  });
});

describe('FieldTypePalette (form-builder.T05, UT01)', () => {
  const SECTIONS: Record<string, string[]> = {
    'Text & contact': ['Text input', 'Long text', 'Email', 'Phone', 'Number'],
    Choices: ['Dropdown', 'Multi-select', 'Single choice', 'Checkbox', 'Multi Checkbox'],
    'Date & files': ['Date', 'File upload', 'Image upload', 'Signature'],
    Layout: ['Heading', 'Sub heading', 'Paragraph'],
  };

  it('renders every field type, grouped into its section (form-builder.AC1)', () => {
    render(<FieldTypePalette activeType="text" onSelect={vi.fn()} />);

    for (const [section, labels] of Object.entries(SECTIONS)) {
      const region = screen.getByRole('region', { name: section });
      for (const label of labels) {
        // Exact name — "Checkbox" must not also match "Multi Checkbox".
        expect(within(region).getByRole('button', { name: label })).toBeInTheDocument();
      }
    }
  });

  it('marks the selected type and reports a click', () => {
    const onSelect = vi.fn();
    render(<FieldTypePalette activeType="email" onSelect={onSelect} />);

    expect(screen.getByRole('button', { name: 'Email' })).toHaveAttribute('aria-pressed', 'true');
    screen.getByRole('button', { name: 'Multi Checkbox' }).click();
    expect(onSelect).toHaveBeenCalledWith('multicheckbox');
  });

  // Spec: form-builder-field-enhancements.spec.md (fbe.UT03)
  it('shows a tick on the selected type and "+" on the others', () => {
    render(<FieldTypePalette activeType="textarea" onSelect={vi.fn()} />);

    const selected = screen.getByRole('button', { name: 'Long text' });
    expect(selected.querySelector('[data-icon="selected"]')).not.toBeNull();
    expect(selected.querySelector('[data-icon="add"]')).toBeNull();
    const other = screen.getByRole('button', { name: 'Email' });
    expect(other.querySelector('[data-icon="add"]')).not.toBeNull();
    expect(other.querySelector('[data-icon="selected"]')).toBeNull();
  });
});
