import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { cn } from '@/lib/utils';
import type { FormTemplate } from '@/types/domain';

import {
  buildDynamicFormSchema,
  DynamicField,
  dynamicFieldDefault,
  isFieldVisible,
} from './dynamicFields';
import { FormImageUploadContext, localFormImageUploader } from './formImages';
import { colSpanClass, groupFieldsIntoRows } from './formLayout';
import { FormPageProgressBar } from './FormPageProgressBar';
import { FormThankYouScreen } from './FormThankYouScreen';
import { buildFormPages } from './pageFlow';
import { useClearHiddenFields } from './useClearHiddenFields';
import { useFormCompletion } from './useFormCompletion';
import { useFormPagination } from './useFormPagination';

const EMPTY_WATCHED_VALUES: Record<string, unknown> = {};

/**
 * The Form Builder's Preview body + footer (form-builder-field-enhancements
 * fbe.AC1): a real, fillable form with the same validation and page gating
 * the client-facing form uses (ProductInfoStep.tsx / ProductFormStep.tsx) —
 * Next stays disabled until the page's visible required fields are valid.
 * Nothing is submitted, and images stay in the browser
 * (localFormImageUploader). Rendered inside FormEditor's Preview Dialog,
 * which unmounts it on close, so every opening starts blank.
 */
export function FormPreview({ form, onClose }: { form: FormTemplate; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const fields = form.fields;
  const schema = useMemo(() => buildDynamicFormSchema(fields), [fields]);
  const defaultValues = useMemo(
    () => Object.fromEntries(fields.map((f) => [f.id, dynamicFieldDefault(f)])),
    [fields],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    trigger,
    getFieldState,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues, mode: 'onTouched' });

  const watchedValues = (useWatch({ control }) ?? EMPTY_WATCHED_VALUES) as Record<string, unknown>;
  useClearHiddenFields(fields, watchedValues, setValue, clearErrors);

  const pages = useMemo(() => buildFormPages(fields), [fields]);
  const {
    isPaginated,
    currentPage,
    currentIndex,
    furthestIndex,
    isLastPage,
    progressPct,
    goNext,
    goBack,
    goToPage,
  } = useFormPagination(pages, control);
  const fieldsToRender = useMemo(
    () =>
      (isPaginated && currentPage ? currentPage.fields : fields).filter((f) =>
        isFieldVisible(f, fields, watchedValues),
      ),
    [isPaginated, currentPage, fields, watchedValues],
  );
  const currentPageFieldIds = useMemo(
    () => (isPaginated ? fieldsToRender.map((f) => f.id) : null),
    [isPaginated, fieldsToRender],
  );
  const { isFormValid, isPageValid } = useFormCompletion(schema, watchedValues, currentPageFieldIds);

  const [isNavigating, setIsNavigating] = useState(false);
  const [completed, setCompleted] = useState(false);

  // Each page opens at its top, same as the real form.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0 });
  }, [currentIndex]);

  const scrollToField = (fieldId: string) =>
    document.getElementById(`df-${fieldId}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });

  const validateCurrentPage = async (): Promise<boolean> => {
    if (!currentPage) return true;
    const visibleIds = currentPage.fields
      .filter((f) => isFieldVisible(f, fields, watchedValues))
      .map((f) => f.id);
    if (await trigger(visibleIds)) return true;
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: 'Please fill in the required fields on this page before continuing.',
      }),
    );
    const firstInvalidId = visibleIds.find((id) => getFieldState(id).invalid);
    if (firstInvalidId) scrollToField(firstInvalidId);
    return false;
  };

  const handleNextPage = async () => {
    if (isNavigating) return;
    setIsNavigating(true);
    try {
      if (await validateCurrentPage()) goNext();
    } finally {
      setIsNavigating(false);
    }
  };

  // Back is always free; jumping forward passes the same check as Next.
  const handlePageClick = async (index: number) => {
    if (index <= currentIndex) {
      goToPage(index);
      return;
    }
    if (await validateCurrentPage()) goToPage(index);
  };

  const handlePreviewSubmit = handleSubmit(
    () => {
      if (form.thankYouEnabled) {
        setCompleted(true);
        return;
      }
      dispatch(
        toastPushed({
          variant: 'success',
          message: 'Preview complete — every required field is filled. Nothing was saved.',
        }),
      );
    },
    () =>
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Please fill in the required fields before submitting.',
        }),
      ),
  );

  const startOver = () => {
    reset(defaultValues);
    goToPage(0);
    setCompleted(false);
  };

  return (
    <FormImageUploadContext.Provider value={localFormImageUploader}>
      <form
        onSubmit={(e) => void handlePreviewSubmit(e)}
        // Enter in a single-line input must not submit the preview (same
        // guard as the client-facing form).
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          const tag = (e.target as HTMLElement).tagName;
          if (tag === 'TEXTAREA' || tag === 'BUTTON') return;
          e.preventDefault();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-muted/40 p-4 sm:p-6">
          <div
            className={cn(
              'mx-auto overflow-hidden rounded-xl border bg-background shadow-sm',
              form.borderWidth === 'thin' && 'border',
              form.borderWidth === 'medium' && 'border-2',
              form.borderWidth === 'hard' && 'border-4',
            )}
            style={{
              maxWidth: form.widthPx ?? undefined,
              backgroundColor: form.backgroundColor ?? undefined,
            }}
          >
            <div className="h-1.5 bg-gradient-to-r from-primary to-sky-400" aria-hidden />
            <div
              className="space-y-5 p-6"
              style={{
                minHeight: form.heightPx ?? undefined,
                // A background color set in Appearance keeps the text dark.
                ...(form.backgroundColor
                  ? ({ '--foreground': '222 47% 11%', '--muted-foreground': '215 16% 47%' } as React.CSSProperties)
                  : null),
              }}
            >
              <div className="border-b pb-4">
                <h2 className="text-xl font-semibold text-foreground">{form.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {form.productName} · v{form.version}
                </p>
              </div>
              {completed ? (
                <FormThankYouScreen
                  heading={form.thankYouHeading}
                  message={form.thankYouMessage}
                  accentColor={form.thankYouAccentColor}
                  onContinue={startOver}
                  continueLabel="Start over"
                />
              ) : (
                <>
                  {isPaginated && pages && (
                    <FormPageProgressBar
                      pages={pages}
                      currentIndex={currentIndex}
                      furthestIndex={furthestIndex}
                      progressPct={progressPct}
                      onPageClick={(index) => void handlePageClick(index)}
                    />
                  )}
                  {fields.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">No fields added yet.</p>
                  ) : (
                    groupFieldsIntoRows(fieldsToRender).map((row, rowIdx) => (
                      <div
                        key={row.map((f) => f.id).join('-') || rowIdx}
                        className="grid grid-cols-1 gap-4 sm:grid-cols-12"
                      >
                        {row.map((field) => (
                          <div key={field.id} className={colSpanClass(field.colSpan)}>
                            <DynamicField
                              field={field}
                              register={register}
                              control={control}
                              error={(errors[field.id] as { message?: string } | undefined)?.message}
                            />
                          </div>
                        ))}
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        <DialogFooter className="border-t px-6 py-3 sm:justify-between">
          <div>
            {isPaginated && currentIndex > 0 && !completed && (
              <Button type="button" variant="outline" size="sm" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            {!completed && fields.length > 0 && (
              isPaginated && !isLastPage ? (
                // Distinct keys: Next and Submit swap in place, and a reused
                // DOM node can let one click land on the new Submit.
                <Button
                  key="preview-next"
                  type="button"
                  size="sm"
                  disabled={isNavigating || !isPageValid}
                  onClick={() => void handleNextPage()}
                >
                  Next
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              ) : (
                <Button key="preview-submit" type="submit" size="sm" disabled={!isFormValid}>
                  Submit (preview)
                </Button>
              )
            )}
          </div>
        </DialogFooter>
      </form>
    </FormImageUploadContext.Provider>
  );
}
