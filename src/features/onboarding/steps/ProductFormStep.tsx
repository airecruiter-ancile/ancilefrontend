import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Control, FieldValues, UseFormRegister } from 'react-hook-form';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useGetFormTemplatesByProductsQuery } from '@/features/formBuilder/api';
import { useGetProductsQuery } from '@/features/products/api';
import type { FormField } from '@/types/domain';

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

/**
 * Text-like field types get format validation matched to their `type`
 * (email/number/date/phone), not just a generic "non-empty string" check —
 * a field configured as type "Email" should actually reject a non-email
 * value, whether the field is required or not.
 */
function textFieldValidator(f: FormField): z.ZodTypeAny {
  const base = z.string().trim();
  const label = f.label;

  const formatCheck = (v: string): boolean => {
    if (v === '') return true; // emptiness is handled separately (required vs optional)
    switch (f.type) {
      case 'email':
        return z.string().email().safeParse(v).success;
      case 'number':
        return !Number.isNaN(Number(v));
      case 'date':
        return !Number.isNaN(Date.parse(v));
      case 'phone':
        return v.replace(/\D/g, '').length >= 7;
      default:
        return true;
    }
  };
  const formatMessage =
    f.type === 'email' ? `Enter a valid email for ${label}.` :
    f.type === 'number' ? `Enter a valid number for ${label}.` :
    f.type === 'date' ? `Enter a valid date for ${label}.` :
    f.type === 'phone' ? `Enter a valid phone number for ${label}.` :
    `Invalid value for ${label}.`;

  if (f.required) {
    return base.min(1, `${label} is required`).refine(formatCheck, formatMessage);
  }
  return base.optional().refine((v) => formatCheck(v ?? ''), formatMessage);
}

function buildSchema(fields: FormField[]): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    if (f.type === 'checkbox') {
      shape[f.id] = z.boolean().optional();
    } else if (f.type === 'multiselect') {
      shape[f.id] = z.array(z.string()).optional();
    } else if (f.type === 'file') {
      shape[f.id] = z.any().optional();
    } else {
      shape[f.id] = textFieldValidator(f);
    }
  }
  return z.object(shape);
}

function fieldDefault(f: FormField): unknown {
  if (f.type === 'checkbox') return false;
  if (f.type === 'multiselect') return [];
  return '';
}

function DynamicField({
  field,
  register,
  control,
  error,
}: {
  field: FormField;
  register: UseFormRegister<FieldValues>;
  control: Control<FieldValues>;
  error?: string;
}) {
  const inputType =
    field.type === 'email' ? 'email' :
    field.type === 'number' ? 'number' :
    field.type === 'date' ? 'date' :
    field.type === 'phone' ? 'tel' : 'text';

  const id = `df-${field.id}`;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {field.label}{field.required ? ' *' : ''}
      </Label>

      {field.type === 'textarea' ? (
        <Textarea id={id} rows={3} placeholder={field.placeholder ?? undefined} {...register(field.id)} />
      ) : field.type === 'dropdown' ? (
        <Controller
          name={field.id}
          control={control}
          render={({ field: cf }) => (
            <Select value={(cf.value as string) ?? ''} onValueChange={cf.onChange}>
              <SelectTrigger id={id}>
                <SelectValue placeholder={field.placeholder ?? 'Select…'} />
              </SelectTrigger>
              <SelectContent>
                {(field.options ?? []).map((opt) => (
                  <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      ) : field.type === 'multiselect' ? (
        <Controller
          name={field.id}
          control={control}
          defaultValue={[]}
          render={({ field: cf }) => (
            <div className="space-y-1">
              {(field.options ?? []).map((opt) => (
                <label key={opt} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-gray-300"
                    checked={((cf.value as string[]) ?? []).includes(opt)}
                    onChange={(e) => {
                      const current = (cf.value as string[]) ?? [];
                      cf.onChange(
                        e.target.checked ? [...current, opt] : current.filter((v) => v !== opt),
                      );
                    }}
                  />
                  {opt}
                </label>
              ))}
            </div>
          )}
        />
      ) : field.type === 'checkbox' ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            id={id}
            className="h-4 w-4 rounded border-gray-300"
            {...register(field.id)}
          />
          {field.helpText ?? field.label}
        </label>
      ) : field.type === 'file' ? (
        <div className="flex h-9 items-center rounded-md border border-dashed border-border px-3 text-sm text-muted-foreground">
          File upload — configure in form builder
        </div>
      ) : (
        <Input id={id} type={inputType} placeholder={field.placeholder ?? undefined} {...register(field.id)} />
      )}

      {field.helpText && field.type !== 'checkbox' ? (
        <p className="text-xs text-muted-foreground">{field.helpText}</p>
      ) : null}
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
    </div>
  );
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

  const schema = useMemo(() => buildSchema(allFields), [allFields]);
  const defaultValues = useMemo(
    () => Object.fromEntries(allFields.map((f) => [f.id, fieldDefault(f)])),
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
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {r.template!.fields.map((field) => (
                      <div key={field.id} className={field.type === 'textarea' ? 'md:col-span-2' : ''}>
                        <DynamicField
                          field={field}
                          register={register}
                          control={control}
                          error={(errors[field.id] as { message?: string } | undefined)?.message}
                        />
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
