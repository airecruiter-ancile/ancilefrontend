import { Controller, type Control, type FieldValues, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';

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
import { getFieldKind, type FormField } from '@/types/domain';

import { resolveFieldAutofillValue, type AutofillSource } from './requirementAutofill';

/**
 * Renders a form-builder `FormField` as a bound react-hook-form control, and
 * builds the matching zod schema/defaults. Shared between the internal
 * onboarding wizard's ProductFormStep and the public external registration
 * flow's ProductInfoStep — both render the exact same published form
 * templates and must stay pixel- and validation-identical. That's also why
 * the schema/default-value builders below live alongside the `DynamicField`
 * component instead of in their own file — same reasoning as the shared
 * `formLayout.ts`, just narrower in scope.
 */
/* eslint-disable react-refresh/only-export-components -- deliberate: the
   two builder functions below are only ever imported together with
   DynamicField (see file header) by exactly two call sites. */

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

export function buildDynamicFormSchema(fields: FormField[]): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    if (getFieldKind(f.type) === 'display') {
      continue;
    }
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

export function dynamicFieldDefault(f: FormField, autofillSource?: AutofillSource): unknown {
  if (getFieldKind(f.type) === 'display') return undefined;
  if (f.type === 'checkbox') return false;
  if (f.type === 'multiselect') return [];
  if (autofillSource) {
    const autofilled = resolveFieldAutofillValue(f, autofillSource);
    if (autofilled !== undefined) return autofilled;
  }
  return '';
}

export function DynamicField({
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
  if (getFieldKind(field.type) === 'display') {
    return <DisplayField field={field} />;
  }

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

// Layout/display types (heading/subheading/paragraph) render as plain
// styled text using `label` as the content — no Label wrapper, no input
// control, matching FormEditor.tsx's own canvas preview (PreviewDisplayField).
function DisplayField({ field }: { field: FormField }) {
  switch (field.type) {
    case 'heading':
      return <h3 className="text-lg font-semibold">{field.label}</h3>;
    case 'subheading':
      return <h4 className="text-sm font-medium text-muted-foreground">{field.label}</h4>;
    case 'paragraph':
    default:
      return <p className="text-sm text-muted-foreground">{field.label}</p>;
  }
}
