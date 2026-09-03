import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { useGetFormTemplatesByProductsQuery } from '@/features/formBuilder/api';
import { buildDynamicFormSchema, DynamicField, dynamicFieldDefault } from '@/features/formBuilder/dynamicFields';
import { groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
import { useGetProductsQuery } from '@/features/products/api';

import { useIsFormValid } from '../useIsFormValid';

export interface ProductFormResponse {
  productId: string;
  responses: Record<string, unknown>;
}

interface ProductFormStepProps {
  backendProductIds: string[];
  onSubmit: (formResponses: ProductFormResponse[]) => Promise<void>;
  onBack: () => void;
}

export function ProductFormStep({ backendProductIds, onSubmit, onBack }: ProductFormStepProps) {
  const { data: results = [], isLoading } = useGetFormTemplatesByProductsQuery(backendProductIds, {
    skip: backendProductIds.length === 0,
  });
  const { data: products = [] } = useGetProductsQuery();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const productName = (productId: string) =>
    products.find((p) => p.backendId === productId)?.name ?? 'Product';

  // Every selected product's fields flattened into one combined form. Field
  // ids are backend UUIDs, globally unique, so no cross-product collisions.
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

  // Templates load after mount, so the schema/defaultValues computed above
  // arrive later than useForm's initial (empty) snapshot — reset once they do.
  useEffect(() => {
    reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  const handleFormSubmit = handleSubmit(async (values) => {
    const formResponses: ProductFormResponse[] = results.map((r) => {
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
      <div>
        <h2 className="text-base font-semibold">Product onboarding form</h2>
        <p className="text-sm text-muted-foreground">
          Complete on behalf of the client. Answers are stored against the customer record and version-locked to the form revision.
        </p>
      </div>

      {backendProductIds.length === 0 ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            No products selected. Please go back and select at least one product.
          </div>
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        </div>
      ) : isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading form template…
        </div>
      ) : (
        <form onSubmit={handleFormSubmit} className="space-y-6">
          {results.map((r) => {
            if (!r.error && (!r.template || r.template.fields.length === 0)) {
              // No form configured for this product — nothing to show.
              return null;
            }

            return (
              <div key={r.productId} className="space-y-4">
                {results.length > 1 ? (
                  <h3 className="border-b border-border pb-2 text-sm font-semibold text-foreground">
                    {productName(r.productId)}
                  </h3>
                ) : null}

                {r.error ? (
                  <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    Failed to load the form template for this product. It will be submitted with no answers.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupFieldsIntoRows(r.template!.fields).map((row, rowIdx) => (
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
                )}
              </div>
            );
          })}

          <div className="flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
              Back
            </Button>
            <Button type="submit" disabled={isSubmitting || !isFormValid}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Submit forms
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
