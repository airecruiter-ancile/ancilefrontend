import { useEffect, useRef } from 'react';

import { getFieldKind, type FormField } from '@/types/domain';

import { dynamicFieldDefault, isFieldVisible } from './dynamicFields';

import type { FieldValues, UseFormClearErrors, UseFormSetValue } from 'react-hook-form';

/**
 * Clears a conditional field ("Show this field only when…") the moment its
 * condition hides it — e.g. Recruiting Contact Name/Email/Phone, filled in
 * under "No", then hidden by switching to "Yes": the typed values (and any
 * error on them) are dropped instead of lingering unseen, and the field
 * starts empty again if it's shown later. Only a shown → hidden change
 * clears: a field that starts hidden, or a pre-filled answer loaded with the
 * form, is left as it is. A cleared trigger hides its own dependents in
 * turn, which are then cleared on the next pass.
 */
export function useClearHiddenFields(
  fields: FormField[],
  values: Record<string, unknown>,
  setValue: UseFormSetValue<FieldValues>,
  clearErrors: UseFormClearErrors<FieldValues>,
): void {
  const wasVisible = useRef<Set<string>>(new Set());

  useEffect(() => {
    const nowVisible = new Set<string>();
    for (const field of fields) {
      if (!field.dependsOnFieldId || getFieldKind(field.type) === 'display') continue;
      if (isFieldVisible(field, fields, values)) {
        nowVisible.add(field.id);
      } else if (wasVisible.current.has(field.id)) {
        setValue(field.id, dynamicFieldDefault(field), { shouldDirty: true });
        clearErrors(field.id);
      }
    }
    wasVisible.current = nowVisible;
  }, [fields, values, setValue, clearErrors]);
}
