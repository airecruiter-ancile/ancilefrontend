// Spec: .ai-context/specs/form-builder-field-enhancements.spec.md
// fbe.AC1 (fbe.UT01, fbe.UT02); carries over form-builder.AC3/AC4 (display
// fields render as text, input fields are typeable) from the old static
// PreviewField tests.

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { store } from '@/app/store';
import type { FormField, FormTemplate } from '@/types/domain';

import { FormPreview } from './FormPreview';

function field(overrides: Partial<FormField> & Pick<FormField, 'id'>): FormField {
  return { type: 'text', kind: 'input', label: overrides.id, required: false, colSpan: 12, ...overrides };
}

function template(fields: FormField[]): FormTemplate {
  return {
    id: 'form-1',
    name: 'Onboarding intake',
    productId: 'product-1',
    productName: 'CDL Hiring',
    version: 'v1.0',
    status: 'draft',
    fields,
    submissionCount: 0,
    updatedAt: '2026-12-09T00:00:00Z',
  } as FormTemplate;
}

function renderPreview(fields: FormField[]) {
  return render(
    <Provider store={store}>
      <FormPreview form={template(fields)} onClose={() => undefined} />
    </Provider>,
  );
}

const PAGE_2 = field({ id: 'page2', type: 'heading', kind: 'display', label: 'Page two', pageBreak: true });

describe('FormPreview', () => {
  it('renders display fields as text and input fields as typeable inputs', () => {
    renderPreview([
      field({ id: 'intro', type: 'paragraph', kind: 'display', label: 'Some intro copy' }),
      field({ id: 'name', label: 'Name', placeholder: 'Jane Doe' }),
    ]);

    expect(screen.getByText('Some intro copy')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Jane Doe')).toBeEnabled();
  });

  it('keeps Next disabled until the page’s required fields are filled (fbe.UT01)', async () => {
    renderPreview([field({ id: 'phone', type: 'phone', label: 'Phone number', required: true }), PAGE_2]);

    const next = screen.getByRole('button', { name: /next/i });
    expect(next).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '5553189204' } });
    await waitFor(() => expect(next).toBeEnabled());

    fireEvent.click(next);
    await waitFor(() => expect(screen.getByText('Page two')).toBeInTheDocument());
  });

  it('does not let a hidden conditional required field block Next (fbe.UT02)', async () => {
    renderPreview([
      field({ id: 'same', type: 'checkbox', label: 'Same as billing?', options: ['Yes', 'No'], defaultOption: 'Yes' }),
      field({ id: 'other', label: 'Other contact', required: true, dependsOnFieldId: 'same', dependsOnValue: 'No' }),
      PAGE_2,
    ]);

    await waitFor(() => expect(screen.getByRole('button', { name: /next/i })).toBeEnabled());
    expect(screen.queryByLabelText(/other contact/i)).not.toBeInTheDocument();
  });
});
