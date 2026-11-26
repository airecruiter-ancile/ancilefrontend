import { act, renderHook } from '@testing-library/react';
import { useForm, useWatch } from 'react-hook-form';
import { describe, expect, it } from 'vitest';

import type { FormField } from '@/types/domain';

import { useClearHiddenFields } from './useClearHiddenFields';

function field(overrides: Partial<FormField>): FormField {
  return { id: 'f', type: 'text', kind: 'input', label: 'F', required: false, colSpan: 12, ...overrides };
}

// "Is recruiting contact and billing contact same?" → Name / Email / Phone
// shown only for "No".
const FIELDS: FormField[] = [
  field({ id: 'same', type: 'checkbox', label: 'Same?', required: true, options: ['Yes', 'No'] }),
  field({ id: 'rName', label: 'Name', dependsOnFieldId: 'same', dependsOnValue: 'No' }),
  field({ id: 'rEmail', type: 'email', label: 'Email', dependsOnFieldId: 'same', dependsOnValue: 'No' }),
  field({ id: 'rPhone', type: 'phone', label: 'Phone', dependsOnFieldId: 'same', dependsOnValue: 'No' }),
];

function useTestForm(defaults: Record<string, unknown>) {
  const form = useForm({ defaultValues: defaults });
  const values = useWatch({ control: form.control }) as Record<string, unknown>;
  useClearHiddenFields(FIELDS, values, form.setValue, form.clearErrors);
  return form;
}

describe('useClearHiddenFields', () => {
  it('No → type Name/Email/Phone (invalid ones too) → Yes: all three are cleared, errors too', () => {
    const { result } = renderHook(() =>
      useTestForm({ same: 'Yes', rName: '', rEmail: '', rPhone: '' }),
    );

    act(() => result.current.setValue('same', 'No'));
    act(() => {
      result.current.setValue('rName', 'Test Recruiter');
      result.current.setValue('rEmail', 'asdfg');
      result.current.setValue('rPhone', '5687');
      result.current.setError('rEmail', { type: 'validate', message: 'Enter a valid email' });
    });
    act(() => result.current.setValue('same', 'Yes'));

    expect(result.current.getValues()).toEqual({ same: 'Yes', rName: '', rEmail: '', rPhone: '' });
    expect(result.current.getFieldState('rEmail').invalid).toBe(false);
  });

  it('switching back to No shows the fields empty, not the old values', () => {
    const { result } = renderHook(() =>
      useTestForm({ same: 'No', rName: '', rEmail: '', rPhone: '' }),
    );

    act(() => result.current.setValue('rEmail', 'asdfg'));
    act(() => result.current.setValue('same', 'Yes'));
    act(() => result.current.setValue('same', 'No'));

    expect(result.current.getValues('rEmail')).toBe('');
  });

  it('leaves a field that starts hidden alone (e.g. a pre-filled answer loaded with the form)', () => {
    const { result } = renderHook(() =>
      useTestForm({ same: 'Yes', rName: 'Saved earlier', rEmail: '', rPhone: '' }),
    );

    expect(result.current.getValues('rName')).toBe('Saved earlier');
  });
});
