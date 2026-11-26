import { Controller, type Control, type FieldValues, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';

import { RichTextContent } from '@/components/RichTextContent';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { getFieldKind, type FormField } from '@/types/domain';

import { colSpanClass, packFieldOptions } from './formLayout';
import { headingClassName } from './headingStyle';
import { resolveFieldAutofillValue, type AutofillSource } from './requirementAutofill';
import { SignaturePad } from './SignaturePad';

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

/** A Checkbox with configured `options` renders as a radio-button group —
 * single choice only (2026-09-22; see `FormFieldType`'s 'multicheckbox' doc
 * comment for the separate "pick several" type) — instead of a single
 * boolean toggle. `options` empty/undefined is the plain boolean case every
 * checkbox field used before this existed, unchanged. */
function isCheckboxRadioGroup(f: FormField): boolean {
  return f.type === 'checkbox' && (f.options?.length ?? 0) > 0;
}

/**
 * Conditional visibility ("show this field only when…") — `field.dependsOnFieldId`
 * unset means always shown (every field before this feature, unchanged). The
 * trigger is always a checkbox-radio-group field (see isCheckboxRadioGroup);
 * its current value is the single selected option string, so visibility is
 * equality. A trigger value that's still an array (a response saved before
 * 2026-09-22, when a checkbox-with-options was multi-select) is matched by
 * membership instead, so older submitted answers keep working. If the
 * trigger can't be found in `allFields` (e.g. ProductFormStep's cross-product
 * field merge assigned it a different synthetic id — a known, narrow edge
 * case), this fails OPEN (shows the field) rather than silently hiding
 * something the admin configured to always matter.
 */
export function isFieldVisible(
  field: FormField,
  allFields: FormField[],
  values: Record<string, unknown>,
): boolean {
  if (!field.dependsOnFieldId || !field.dependsOnValue) return true;
  const trigger = allFields.find((f) => f.id === field.dependsOnFieldId);
  if (!trigger) return true;
  const triggerValue = values[trigger.id];
  if (Array.isArray(triggerValue)) return triggerValue.includes(field.dependsOnValue);
  return triggerValue === field.dependsOnValue;
}

function isEmptyValue(value: unknown): boolean {
  // `false` too — a required single checkbox ("I agree") must be ticked.
  if (value === undefined || value === null || value === '' || value === false) return true;
  return Array.isArray(value) && value.length === 0;
}

/**
 * Text-like field types get format validation matched to their `type`
 * (email/number/date/phone), not just a generic "non-empty string" check —
 * a field configured as type "Email" should actually reject a non-email
 * value, whether the field is required or not.
 *
 * A conditionally-visible field (`dependsOnFieldId` set) is never made
 * required at this base-shape level, even when `f.required` is true —
 * whether it's actually required depends on a sibling field's live value,
 * which only the whole-object `superRefine` step below can see. Its
 * enforcement happens there instead.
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
      // US format only — 10 digits (area code + 7 digits), or 11 with a
      // leading country code '1' (e.g. "+1 (555) 318-9204"). Previously just
      // ">= 7 digits", which accepted obviously-truncated numbers.
      case 'phone': {
        const digits = v.replace(/\D/g, '');
        return digits.length === 10 || (digits.length === 11 && digits.startsWith('1'));
      }
      default:
        return true;
    }
  };
  const formatMessage =
    f.type === 'email' ? `Enter a valid email for ${label}.` :
    f.type === 'number' ? `Enter a valid number for ${label}.` :
    f.type === 'date' ? `Enter a valid date for ${label}.` :
    f.type === 'phone' ? `Enter a valid 10-digit US phone number for ${label}.` :
    `Invalid value for ${label}.`;

  // Number fields only — checked after formatCheck already confirmed the
  // value parses as a number at all, so Number(v) here is never NaN for a
  // non-empty value. Both bounds independent (either/both may be unset).
  const rangeCheck = (v: string): boolean => {
    if (v === '' || f.type !== 'number') return true;
    const n = Number(v);
    if (f.minValue != null && n < f.minValue) return false;
    if (f.maxValue != null && n > f.maxValue) return false;
    return true;
  };
  const rangeMessage =
    f.minValue != null && f.maxValue != null
      ? `${label} must be between ${f.minValue} and ${f.maxValue}.`
      : f.minValue != null
        ? `${label} must be at least ${f.minValue}.`
        : `${label} must be at most ${f.maxValue}.`;

  // Text input and Long text only — admin-configured character bounds.
  // minLength is Text-input-only (Long text's own live counter already
  // covers "too short" implicitly via Required); maxLength applies to both.
  // `.refine()` (not `base.min()`/`base.max()`) so these compose with the
  // other checks above, all of which are already `.refine()`s — zod's
  // `ZodString.min()`/`.max()` aren't callable once `.refine()` has already
  // wrapped the schema in a `ZodEffects`.
  const isLengthBounded = f.type === 'text' || f.type === 'textarea';
  const minLengthCheck = (v: string): boolean =>
    v === '' || f.type !== 'text' || f.minLength == null || v.length >= f.minLength;
  const minLengthMessage = `${label} must be at least ${f.minLength} characters.`;
  const maxLengthCheck = (v: string): boolean =>
    !isLengthBounded || f.maxLength == null || v.length <= f.maxLength;
  const maxLengthMessage = `${label} must be ${f.maxLength} characters or fewer.`;

  if (f.required && !f.dependsOnFieldId) {
    return base
      .min(1, `${label} is required`)
      .refine(formatCheck, formatMessage)
      .refine(rangeCheck, rangeMessage)
      .refine(minLengthCheck, minLengthMessage)
      .refine(maxLengthCheck, maxLengthMessage);
  }
  return base
    .optional()
    .refine((v) => formatCheck(v ?? ''), formatMessage)
    .refine((v) => rangeCheck(v ?? ''), rangeMessage)
    .refine((v) => minLengthCheck(v ?? ''), minLengthMessage)
    .refine((v) => maxLengthCheck(v ?? ''), maxLengthMessage);
}

export function buildDynamicFormSchema(fields: FormField[]): z.ZodTypeAny {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    if (getFieldKind(f.type) === 'display') {
      continue;
    }
    // Choice and file fields honour "required" as well (previously only
    // text-like fields did, so e.g. a required "I Agree" radio could be
    // submitted unanswered). A conditionally-visible one is enforced by the
    // superRefine below instead, only while it's shown.
    const enforceRequired = f.required && !f.dependsOnFieldId;
    const requiredMessage =
      f.type === 'checkbox' ? `${f.label} must be checked` : `${f.label} is required`;
    const requireValue = (schema: z.ZodTypeAny): z.ZodTypeAny =>
      enforceRequired ? schema.refine((v) => !isEmptyValue(v), requiredMessage) : schema;
    if (f.type === 'multicheckbox' || f.type === 'multiselect') {
      shape[f.id] = requireValue(z.array(z.string()).optional());
    } else if (isCheckboxRadioGroup(f)) {
      shape[f.id] = requireValue(z.string().optional());
    } else if (f.type === 'checkbox') {
      shape[f.id] = requireValue(z.boolean().optional());
    } else if (f.type === 'file') {
      shape[f.id] = requireValue(z.any().optional());
    } else {
      shape[f.id] = textFieldValidator(f);
    }
  }
  const objectSchema = z.object(shape);

  // Conditionally-visible fields need whole-object context (a sibling
  // field's current value decides whether they're even shown) — a plain
  // per-field validator in `shape` above can't see that, so it's handled
  // here: a required one is enforced only while shown, and a hidden one is
  // never checked at all — a value typed while it was shown (say an
  // unfinished email) must not block a form the registrant can no longer
  // see that field on. A hidden field's value is never submitted either.
  const conditional = fields.filter((f) => f.dependsOnFieldId);
  if (conditional.length === 0) {
    return objectSchema;
  }
  const conditionalRequired = conditional.filter((f) => f.required);
  // Not `objectSchema.superRefine(...)`: zod skips an object's refinements
  // whenever ANY of its fields fails — and on a paginated form the
  // still-empty required fields of later pages always fail, so a visible
  // required conditional field on the current page was never enforced by
  // that page's Next (2026-11-03). Running both checks independently means
  // every visible required field is always reported.
  return z.custom<Record<string, unknown>>().superRefine((raw, ctx) => {
    const data = (raw ?? {}) as Record<string, unknown>;
    const hiddenIds = new Set(
      conditional.filter((f) => !isFieldVisible(f, fields, data)).map((f) => f.id),
    );
    const parsed = objectSchema.safeParse(data);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (hiddenIds.has(String(issue.path[0]))) continue;
        ctx.addIssue({ ...issue, code: z.ZodIssueCode.custom, message: issue.message });
      }
    }
    for (const f of conditionalRequired) {
      if (!isFieldVisible(f, fields, data)) continue;
      if (isEmptyValue(data[f.id])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [f.id],
          message: f.type === 'checkbox' ? `${f.label} must be checked` : `${f.label} is required`,
        });
      }
    }
  }).transform((raw) => {
    // Hand the form the same cleaned values (trimmed strings etc.) the
    // object schema produces.
    const parsed = objectSchema.safeParse(raw);
    return parsed.success ? (parsed.data as Record<string, unknown>) : raw;
  });
}

export function dynamicFieldDefault(f: FormField, autofillSource?: AutofillSource): unknown {
  if (getFieldKind(f.type) === 'display') return undefined;
  if (f.type === 'multicheckbox' || f.type === 'multiselect') return [];
  // A stale defaultOption (e.g. that option was since removed from
  // `options`) falls back to nothing pre-selected, rather than submitting
  // a value that's no longer a valid choice.
  if (isCheckboxRadioGroup(f)) {
    return f.defaultOption && f.options?.includes(f.defaultOption) ? f.defaultOption : '';
  }
  if (f.type === 'checkbox') return false;
  // Never autofilled from AutofillSource — a signature/file value must only
  // ever come from the person actually filling out the form. Without this
  // guard, a field of either type could silently start non-blank if its
  // label or Requirement code ever happened to match one of the text-based
  // autofill entries (company/contact/client name, email, phone) — a
  // Signature field showing a pre-existing stroke instead of a blank canvas
  // is exactly that failure mode.
  if (f.type === 'signature' || f.type === 'file') return undefined;
  if (autofillSource) {
    // Bug fix, found live 2026-10-26: a conditionally-visible field
    // (`dependsOnFieldId` set — e.g. "Recruiting Contact Name/Email/Phone",
    // only shown when "Is recruiting contact same as billing contact?" is
    // answered No) used to still match the generic bare-label fallback
    // table ("Name"/"Email"/"Phone") and silently start pre-filled with the
    // PRIMARY contact's own info — wrong: that section exists specifically
    // because this is meant to be a DIFFERENT person, and an admin could
    // just as easily label it "Billing Contact Name" for a different
    // alternate-contact block, which the bare-label table would
    // misattribute to the client's own billing email instead. A
    // conditional field was then still autofilled from its Requirement
    // Code tags — but those tags (CONTACT_NAME/EMAIL/PHONE) describe what the
    // answer MEANS for the data mapping, not that it's the same person
    // (2026-11-02, found live: the "No" branch of "Is recruiting contact
    // and billing contact same?" opened pre-filled with the billing
    // contact). A conditional field is never autofilled now; the "Yes"
    // branch still copies the billing contact in at submit time
    // (resolveHiddenAlternateContactValue). Every other field is unaffected.
    if (f.dependsOnFieldId) return '';
    const autofilled = resolveFieldAutofillValue(f, autofillSource);
    if (autofilled !== undefined) return autofilled;
  }
  return '';
}

/** Multi Checkbox's own UI — collects a `string[]` of ticked option values
 * via a plain always-visible tickbox list (2026-09-22: this used to also be
 * shared with Multi-select and a Checkbox-with-options, before each got its
 * own distinct type/behavior — see FormFieldType's doc comments). */
function CheckboxGroupInput({
  options,
  optionColSpans,
  control,
  fieldId,
}: {
  options: string[];
  optionColSpans?: number[];
  control: Control<FieldValues>;
  fieldId: string;
}) {
  const rows = packFieldOptions(options, optionColSpans);
  return (
    <Controller
      name={fieldId}
      control={control}
      defaultValue={[]}
      render={({ field: cf }) => (
        <div className="space-y-2">
          {rows.map((row, rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-1 gap-x-3 gap-y-1 sm:grid-cols-12">
              {row.map((opt) => (
                <label
                  key={opt.value}
                  className={cn('flex items-center gap-2 text-sm', colSpanClass(opt.colSpan))}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 rounded border-gray-300"
                    checked={((cf.value as string[]) ?? []).includes(opt.value)}
                    onChange={(e) => {
                      const current = (cf.value as string[]) ?? [];
                      cf.onChange(
                        e.target.checked
                          ? [...current, opt.value]
                          : current.filter((v) => v !== opt.value),
                      );
                    }}
                  />
                  {opt.value}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    />
  );
}

/** A Checkbox with configured options (`isCheckboxRadioGroup`) — single
 * choice only, rendered as native radio buttons so "pick exactly one" is
 * visually unambiguous, sharing the `name` attribute across the group so the
 * browser itself enforces exclusivity. Collects a single option string
 * (empty string = nothing picked yet), distinct from Multi Checkbox's
 * `string[]`. */
function RadioGroupInput({
  options,
  optionColSpans,
  control,
  fieldId,
}: {
  options: string[];
  optionColSpans?: number[];
  control: Control<FieldValues>;
  fieldId: string;
}) {
  const rows = packFieldOptions(options, optionColSpans);
  return (
    <Controller
      name={fieldId}
      control={control}
      defaultValue=""
      render={({ field: cf }) => (
        <div className="space-y-2">
          {rows.map((row, rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-1 gap-x-3 gap-y-1 sm:grid-cols-12">
              {row.map((opt) => (
                <label
                  key={opt.value}
                  className={cn('flex items-center gap-2 text-sm', colSpanClass(opt.colSpan))}
                >
                  <input
                    type="radio"
                    name={fieldId}
                    className="h-4 w-4 shrink-0 border-gray-300"
                    checked={cf.value === opt.value}
                    onChange={() => cf.onChange(opt.value)}
                  />
                  {opt.value}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    />
  );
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
        // Controller (not plain register) only so the live character count
        // below has a value to render against on every keystroke — RHF's
        // uncontrolled `register` path doesn't re-render this component as
        // the user types.
        <Controller
          name={field.id}
          control={control}
          render={({ field: cf }) => (
            <>
              <Textarea
                id={id}
                rows={3}
                placeholder={field.placeholder ?? undefined}
                maxLength={field.maxLength ?? undefined}
                value={(cf.value as string | undefined) ?? ''}
                onChange={cf.onChange}
                onBlur={cf.onBlur}
              />
              {field.maxLength != null && (
                <p className="text-right text-xs text-muted-foreground">
                  {((cf.value as string | undefined) ?? '').length}/{field.maxLength}
                </p>
              )}
            </>
          )}
        />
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
        // A real closed/collapsed dropdown (2026-09-22) — selected options
        // show as removable chips, a "+ Add" menu of checkboxes adds more.
        // Distinct from Multi Checkbox below, which is always-visible.
        <Controller
          name={field.id}
          control={control}
          defaultValue={[]}
          render={({ field: cf }) => (
            <MultiSelect
              options={(field.options ?? []).map((opt) => ({ id: opt, label: opt }))}
              selected={(cf.value as string[]) ?? []}
              onChange={cf.onChange}
              placeholder={field.placeholder ?? 'Select…'}
            />
          )}
        />
      ) : field.type === 'multicheckbox' ? (
        // Always-visible tickbox list — pick as many as apply.
        <CheckboxGroupInput
          options={field.options ?? []}
          optionColSpans={field.optionColSpans}
          control={control}
          fieldId={field.id}
        />
      ) : isCheckboxRadioGroup(field) ? (
        // A Checkbox with configured options — radio buttons, single choice
        // only. The plain single-boolean checkbox (no options) stays the
        // else-branch below, unchanged from before this existed.
        <RadioGroupInput
          options={field.options ?? []}
          optionColSpans={field.optionColSpans}
          control={control}
          fieldId={field.id}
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
      ) : field.type === 'signature' ? (
        <Controller
          name={field.id}
          control={control}
          render={({ field: cf }) => (
            <SignaturePad value={cf.value as string | undefined} onChange={cf.onChange} />
          )}
        />
      ) : (
        <Input
          id={id}
          type={inputType}
          placeholder={field.placeholder ?? undefined}
          {...(field.type === 'number' ? { min: field.minValue ?? undefined, max: field.maxValue ?? undefined } : null)}
          // Belt-and-suspenders for Number fields only: native
          // type="number" already filters most keystrokes in every evergreen
          // browser, but it doesn't stop a paste — this also rejects pasted
          // non-numeric text, closing the gap that let a field like "dasdasd"
          // end up typed into what should have been a numbers-only input
          // (confirmed live, though that specific case was actually a field
          // mistakenly saved with type 'email' — this guard is for when the
          // type genuinely is 'number').
          onKeyDown={
            field.type === 'number'
              ? (e) => {
                  if (
                    ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) ||
                    e.ctrlKey ||
                    e.metaKey
                  ) {
                    return;
                  }
                  if (!/^[0-9.\-eE+]$/.test(e.key)) {
                    e.preventDefault();
                  }
                }
              : undefined
          }
          onPaste={
            field.type === 'number'
              ? (e) => {
                  const text = e.clipboardData.getData('text');
                  if (Number.isNaN(Number(text))) {
                    e.preventDefault();
                  }
                }
              : undefined
          }
          {...register(field.id)}
        />
      )}

      {field.helpText && !(field.type === 'checkbox' && !isCheckboxRadioGroup(field)) ? (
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
      return <h3 className={headingClassName(field)}>{field.label}</h3>;
    case 'subheading':
      return <h4 className={headingClassName(field)}>{field.label}</h4>;
    case 'paragraph':
    default:
      return <RichTextContent value={field.label} />;
  }
}
