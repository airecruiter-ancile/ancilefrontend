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

import { DateQuestionInput } from './DateQuestionInput';
import { dateFieldOrder, datePlaceholder, parseStoredDate } from './datePicker';
import { FieldHelp } from './FieldHelp';
import { colSpanClass, packFieldOptions } from './formLayout';
import { imageAnswerProblem } from './formImages';
import { headingClassName } from './headingStyle';
import { ImageUploadInput } from './ImageUploadInput';
import { fieldOptionEntries } from './optionValues';

type OptionEntry = { label: string; value: string };

/** How a group of choices is named and described (the question label, its help text and error). */
interface GroupA11y {
  labelledBy: string;
  describedBy: string | undefined;
}

/** Options are laid out by stored value (unique); each row shows its label. */
function optionLabelLookup(options: OptionEntry[]): (value: string) => string {
  const labels = new Map(options.map((o) => [o.value, o.label]));
  return (value) => labels.get(value) ?? value;
}
import {
  joinPhoneValue,
  phoneDigitBounds,
  phoneDigitCount,
  phoneDigitMessage,
  splitPhoneValue,
} from './phoneField';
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

/** One answer from a list of radio buttons — the Single choice type
 * (2026-12-09, fbe.AC10), or the older Checkbox-with-options. Both save one
 * string and can be a "Show this field only when…" trigger. */
export function isSingleChoiceField(f: FormField): boolean {
  return f.type === 'radio' || isCheckboxRadioGroup(f);
}

/** Multi-select / Multi checkbox Min/Max selections (stored in
 * minLength/maxLength, fbe.AC9). Only checked once something is picked —
 * an empty answer is Required's business. */
function selectionCountValid(f: FormField, value: unknown): boolean {
  const count = Array.isArray(value) ? value.length : 0;
  if (count === 0) return true;
  if (f.minLength != null && count < f.minLength) return false;
  if (f.maxLength != null && count > f.maxLength) return false;
  return true;
}

function selectionCountMessage(f: FormField): string {
  const { minLength: min, maxLength: max, label } = f;
  if (min != null && max != null) {
    return min === max
      ? `Select exactly ${min} options for ${label}.`
      : `Select between ${min} and ${max} options for ${label}.`;
  }
  return min != null
    ? `Select at least ${min} options for ${label}.`
    : `Select at most ${max} options for ${label}.`;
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
      // The Date box reports a complete date as YYYY-MM-DD and an
      // unfinished one as its text, which must not pass.
      case 'date':
        return parseStoredDate(v) !== null;
      // Digits of the number part only (the field's country code prefix is
      // not counted), within the field's Min/Max digits — 7–15 when unset
      // (2026-12-09; was a fixed US 10-digit rule, which existing phone
      // fields keep via their migrated +1 / 10–10 settings).
      case 'phone': {
        const digits = phoneDigitCount(v, f.countryCode);
        const { min, max } = phoneDigitBounds(f);
        return digits >= min && digits <= max;
      }
      default:
        return true;
    }
  };
  const formatMessage =
    f.type === 'email' ? `Enter a valid email for ${label}.` :
    f.type === 'number' ? `Enter a valid number for ${label}.` :
    f.type === 'date' ? `Enter a valid date (${datePlaceholder(dateFieldOrder())})` :
    f.type === 'phone' ? phoneDigitMessage(f) :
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

  // Text input and Long text only — admin-configured character bounds, both
  // sides on both types (Long text gained Min characters 2026-12-09). On a
  // Phone field minLength/maxLength are digit bounds instead — checked by
  // formatCheck above, never here.
  // `.refine()` (not `base.min()`/`base.max()`) so these compose with the
  // other checks above, all of which are already `.refine()`s — zod's
  // `ZodString.min()`/`.max()` aren't callable once `.refine()` has already
  // wrapped the schema in a `ZodEffects`.
  const isLengthBounded = f.type === 'text' || f.type === 'textarea';
  const minLengthCheck = (v: string): boolean =>
    v === '' || !isLengthBounded || f.minLength == null || v.length >= f.minLength;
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
    if (f.type === 'image') {
      // Every image needs a name; Required means every document (or, with
      // no document names, at least one image) — see imageAnswerProblem.
      shape[f.id] = z
        .array(z.unknown())
        .optional()
        .superRefine((value, ctx) => {
          const problem = imageAnswerProblem(f, value, enforceRequired);
          if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
        });
    } else if (f.type === 'multicheckbox' || f.type === 'multiselect') {
      shape[f.id] = requireValue(
        z
          .array(z.string())
          .optional()
          .refine((v) => selectionCountValid(f, v), selectionCountMessage(f)),
      );
    } else if (isSingleChoiceField(f)) {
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
      if (f.type === 'image') {
        const problem = imageAnswerProblem(f, data[f.id], true);
        if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [f.id], message: problem });
        continue;
      }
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
  if (f.type === 'multicheckbox' || f.type === 'multiselect' || f.type === 'image') return [];
  // A stale defaultOption (e.g. that option was since removed from
  // `options`) falls back to nothing pre-selected, rather than submitting
  // a value that's no longer a valid choice.
  if (isSingleChoiceField(f)) {
    const values = fieldOptionEntries(f).map((entry) => entry.value);
    return f.defaultOption && values.includes(f.defaultOption) ? f.defaultOption : '';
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
    // An autofilled phone number is saved with the field's own country code,
    // the same shape a typed answer gets.
    if (f.type === 'phone' && typeof autofilled === 'string') {
      return joinPhoneValue(splitPhoneValue(autofilled, f.countryCode), f.countryCode);
    }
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
  a11y,
}: {
  options: OptionEntry[];
  optionColSpans?: number[];
  control: Control<FieldValues>;
  fieldId: string;
  a11y: GroupA11y;
}) {
  const rows = packFieldOptions(options.map((o) => o.value), optionColSpans);
  const labelOf = optionLabelLookup(options);
  return (
    <Controller
      name={fieldId}
      control={control}
      defaultValue={[]}
      render={({ field: cf }) => (
        <div
          role="group"
          aria-labelledby={a11y.labelledBy}
          aria-describedby={a11y.describedBy}
          className="space-y-2"
        >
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
                  {labelOf(opt.value)}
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
  a11y,
}: {
  options: OptionEntry[];
  optionColSpans?: number[];
  control: Control<FieldValues>;
  fieldId: string;
  a11y: GroupA11y;
}) {
  const rows = packFieldOptions(options.map((o) => o.value), optionColSpans);
  const labelOf = optionLabelLookup(options);
  return (
    <Controller
      name={fieldId}
      control={control}
      defaultValue=""
      render={({ field: cf }) => (
        <div
          role="radiogroup"
          aria-labelledby={a11y.labelledBy}
          aria-describedby={a11y.describedBy}
          className="space-y-2"
        >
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
                  {labelOf(opt.value)}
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
    field.type === 'number' ? 'number' : 'text';

  const id = `df-${field.id}`;
  const labelId = `${id}-label`;
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  // A plain single checkbox shows its help text as the text next to the tick
  // box (below), so it gets no ⓘ; every other question opens it from the ⓘ.
  const helpText = field.type === 'checkbox' && !isCheckboxRadioGroup(field) ? undefined : field.helpText;
  const describedBy = [helpText && helpId, error && errorId].filter(Boolean).join(' ') || undefined;
  const a11y = {
    'aria-describedby': describedBy,
    'aria-invalid': error ? true : undefined,
  };
  const groupA11y: GroupA11y = { labelledBy: labelId, describedBy };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1">
        <Label id={labelId} htmlFor={id}>
          {field.label}{field.required ? ' *' : ''}
        </Label>
        {helpText ? <FieldHelp text={helpText} label={field.label} describedById={helpId} /> : null}
      </div>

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
                {...a11y}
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
              <SelectTrigger id={id} aria-labelledby={labelId} {...a11y}>
                <SelectValue placeholder={field.placeholder ?? 'Select…'} />
              </SelectTrigger>
              <SelectContent>
                {/* Shows each label, saves its stored value (fbe.AC8). */}
                {fieldOptionEntries(field).map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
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
            <div role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
            <MultiSelect
              options={fieldOptionEntries(field).map((opt) => ({ id: opt.value, label: opt.label }))}
              selected={(cf.value as string[]) ?? []}
              onChange={cf.onChange}
              placeholder={field.placeholder ?? 'Select…'}
            />
            </div>
          )}
        />
      ) : field.type === 'multicheckbox' ? (
        // Always-visible tickbox list — pick as many as apply.
        <CheckboxGroupInput
          options={fieldOptionEntries(field)}
          optionColSpans={field.optionColSpans}
          control={control}
          fieldId={field.id}
          a11y={groupA11y}
        />
      ) : isSingleChoiceField(field) ? (
        // Single choice, or a Checkbox with configured options — radio
        // buttons, one answer. The plain single-boolean checkbox (no
        // options) stays the else-branch below, unchanged.
        <RadioGroupInput
          options={fieldOptionEntries(field)}
          optionColSpans={field.optionColSpans}
          control={control}
          fieldId={field.id}
          a11y={groupA11y}
        />
      ) : field.type === 'checkbox' ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            id={id}
            className="h-4 w-4 rounded border-gray-300"
            {...a11y}
            {...register(field.id)}
          />
          {field.helpText ?? field.label}
        </label>
      ) : field.type === 'file' ? (
        <div className="flex h-9 items-center rounded-md border border-dashed border-border px-3 text-sm text-muted-foreground">
          File upload — configure in form builder
        </div>
      ) : field.type === 'image' ? (
        <Controller
          name={field.id}
          control={control}
          defaultValue={[]}
          render={({ field: cf }) => (
            <ImageUploadInput id={id} field={field} value={cf.value} onChange={cf.onChange} />
          )}
        />
      ) : field.type === 'phone' ? (
        // The country code is a fixed prefix in front of the number box and
        // is saved with the answer ("+91 98765 43210"); without one the box
        // takes the whole number.
        <Controller
          name={field.id}
          control={control}
          render={({ field: cf }) => (
            <div className="flex">
              {field.countryCode && (
                <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
                  {field.countryCode}
                </span>
              )}
              <Input
                id={id}
                {...a11y}
                type="tel"
                inputMode="tel"
                className={cn(field.countryCode && 'rounded-l-none')}
                placeholder={field.placeholder ?? undefined}
                value={splitPhoneValue((cf.value as string | undefined) ?? '', field.countryCode)}
                onChange={(e) => cf.onChange(joinPhoneValue(e.target.value, field.countryCode))}
                onBlur={cf.onBlur}
              />
            </div>
          )}
        />
      ) : field.type === 'date' ? (
        // Our own picker (DateQuestionInput) instead of <input type="date">;
        // the answer is still stored as YYYY-MM-DD.
        <Controller
          name={field.id}
          control={control}
          render={({ field: cf }) => (
            <DateQuestionInput
              id={id}
              value={(cf.value as string | undefined) ?? ''}
              onChange={cf.onChange}
              onBlur={cf.onBlur}
              required={field.required}
              {...a11y}
            />
          )}
        />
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
          {...a11y}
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

      {error ? <p id={errorId} className="text-xs font-medium text-destructive">{error}</p> : null}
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
