import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUpdateFormResponseMutation } from '@/features/clients/api';
import {
  buildDynamicFormSchema,
  DynamicField,
  dynamicFieldDefault,
  isFieldVisible,
} from '@/features/formBuilder/dynamicFields';
import { useStaffFormImageUploader } from '@/features/formBuilder/formImageUploaders';
import { FormImageUploadContext } from '@/features/formBuilder/formImages';
import { groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { hasChanges } from '@/lib/formChanges';
import { getFieldKind } from '@/types/domain';
import type { FormTemplate } from '@/types/domain';

interface EditFormResponseDialogProps {
  onboardingRequestId: string;
  productId: string;
  productName: string;
  template: FormTemplate | null;
  existingResponses: Record<string, unknown>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Client Detail page's Forms tab "Edit" button — lets staff correct one
 * product's already-submitted onboarding form answers. Reuses the exact
 * same field-rendering/validation the onboarding wizard's own
 * ProductFormStep.tsx uses (DynamicField/buildDynamicFormSchema/
 * isFieldVisible), pre-filled from the stored `responses` instead of the
 * wizard's autofill sources — this is a correction, not a fresh submission.
 */
export function EditFormResponseDialog({
  onboardingRequestId,
  productId,
  productName,
  template,
  existingResponses,
  open,
  onOpenChange,
}: EditFormResponseDialogProps) {
  const dispatch = useAppDispatch();
  const [updateFormResponse, { isLoading }] = useUpdateFormResponseMutation();
  const imageUploader = useStaffFormImageUploader();

  const fields = useMemo(() => template?.fields ?? [], [template]);
  const schema = useMemo(() => buildDynamicFormSchema(fields), [fields]);
  const defaultValues = useMemo(
    () =>
      Object.fromEntries(
        fields.map((f) => [
          f.id,
          f.id in existingResponses ? existingResponses[f.id] : dynamicFieldDefault(f),
        ]),
      ),
    // Only recompute when the dialog is opened for a (possibly different)
    // product — existingResponses/fields are stable for the dialog's
    // lifetime otherwise, and recomputing on every keystroke would fight
    // the form's own state via the reset() effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fields, open],
  );

  const { register, control, handleSubmit, reset, formState: { errors, defaultValues: openedWith } } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
  });
  const isFormValid = useIsFormValid(control, schema);

  useEffect(() => {
    if (open) reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultValues]);

  const watchedValues = (useWatch({ control }) ?? {}) as Record<string, unknown>;
  const visibleFields = fields.filter((f) => isFieldVisible(f, fields, watchedValues));
  const unchanged = !hasChanges(openedWith, watchedValues);

  const onSubmit = handleSubmit(async (values) => {
    const responses: Record<string, unknown> = {};
    for (const field of fields) {
      if (getFieldKind(field.type) === 'display') continue;
      if (!isFieldVisible(field, fields, values)) continue;
      responses[field.id] = values[field.id];
    }
    try {
      await updateFormResponse({ onboardingRequestId, productId, responses }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${productName} form answers updated.` }));
      onOpenChange(false);
    } catch (err) {
      const { message } = parseApiError(err, 'Could not save form answers.');
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  });

  return (
    <FormImageUploadContext.Provider value={imageUploader}>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-3xl max-h-[calc(var(--vh)*85)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Form Answers — {productName}</DialogTitle>
          </DialogHeader>

          {fields.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No form template found for this product — there's nothing to edit.
            </p>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4 pt-2">
              <div className="space-y-4">
                {groupFieldsIntoRows(visibleFields).map((row, rowIdx) => (
                  <div key={row.map((f) => f.id).join('-') || rowIdx} className="grid grid-cols-12 gap-4">
                    {row.map((field) => (
                      <div key={field.id} style={{ gridColumn: `span ${field.colSpan}` }}>
                        <DynamicField
                          field={field}
                          register={register}
                          control={control}
                          error={(errors[field.id] as { message?: string } | undefined)?.message}
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={isLoading}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isLoading || !isFormValid || unchanged}>
                  {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {isLoading ? 'Saving…' : 'Save Changes'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </FormImageUploadContext.Provider>
  );
}
