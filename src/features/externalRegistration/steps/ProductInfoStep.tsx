import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { buildDynamicFormSchema, DynamicField, dynamicFieldDefault } from '@/features/formBuilder/dynamicFields';
import { groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';

import { useGetExternalFormTemplatesByProductsQuery } from '../api';

interface ProductInfoStepProps {
  backendProductId: string;
  onSubmit: (formResponses: { productId: string; responses: Record<string, unknown> }[]) => Promise<void>;
  onBack: () => void;
}

export function ProductInfoStep({ backendProductId, onSubmit, onBack }: ProductInfoStepProps) {
  const { data: results = [], isLoading } = useGetExternalFormTemplatesByProductsQuery([backendProductId]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const allFields = useMemo(() => results.flatMap((r) => r.template?.fields ?? []), [results]);
  const schema = useMemo(() => buildDynamicFormSchema(allFields), [allFields]);
  const defaultValues = useMemo(
    () => Object.fromEntries(allFields.map((f) => [f.id, dynamicFieldDefault(f)])),
    [allFields],
  );

  const { register, control, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
  });
  const isFormValid = useIsFormValid(control, schema);

  useEffect(() => {
    reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  const handleFormSubmit = handleSubmit(async (values) => {
    const formResponses = results.map((r) => {
      const fieldIds = r.template?.fields.map((f) => f.id) ?? [];
      const responses: Record<string, unknown> = {};
      for (const id of fieldIds) responses[id] = (values as Record<string, unknown>)[id];
      return { productId: r.productId, responses };
    });
    setIsSubmitting(true);
    try {
      await onSubmit(formResponses);
    } finally {
      setIsSubmitting(false);
    }
  });

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600">
        Please complete the product-specific onboarding information below. These questions are configured by Ancile
        based on your selected product.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading form…
        </div>
      ) : (
        <form onSubmit={handleFormSubmit} className="space-y-5">
          {results.map((r) =>
            r.error ? (
              <div key={r.productId} className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Failed to load the form for this product. It will be submitted with no answers.
              </div>
            ) : (
              <div key={r.productId} className="space-y-4">
                {groupFieldsIntoRows(r.template?.fields ?? []).map((row, rowIdx) => (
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
            ),
          )}

          <div className="flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <Button type="submit" disabled={isSubmitting || !isFormValid}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Submit Registration
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
