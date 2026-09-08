import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle } from 'lucide-react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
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
import { useGetCompaniesDropdownQuery } from '@/features/clients/directoryApi';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

import { companySchema, type CompanyFormInput } from '../schemas';
import type { CompanySection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

interface CompanyStepProps {
  initial?: CompanySection;
  isSubmitting?: boolean;
  onSubmit: (values: CompanyFormInput) => Promise<void>;
  /** Persists the current form values without advancing to the next step —
   * same backend write as `onSubmit`, just no navigation afterward. */
  onSaveDraft: (values: CompanyFormInput) => Promise<void>;
  /** Abandons the wizard entirely — Company is step 1, so there's no prior
   * step to go "Back" to; this is the wizard's own exit instead. */
  onCancel: () => void;
}

/**
 * The backend's CreateCustomerDto field names don't all match this form's —
 * `primaryEmail`/`primaryContactName`/`phone` vs `contactEmail`/`contactName`/
 * `contactPhone` — so a server-reported field name has to be translated
 * before it can be used with `setError`, or the highlight silently lands on
 * nothing. `companyName` is CompanyService's own duplicate-name conflict
 * field (thrown when "new company" collides with an existing one) — it maps
 * to `name`, the only visible input in "new" mode.
 */
const BACKEND_TO_FORM_FIELD: Record<string, keyof CompanyFormInput> = {
  name: 'name',
  clientName: 'clientName',
  clientEmail: 'clientEmail',
  primaryContactName: 'contactName',
  primaryEmail: 'contactEmail',
  phone: 'contactPhone',
  companyId: 'companyId',
  newCompanyName: 'name',
  companyName: 'name',
};

export function CompanyStep({ initial, isSubmitting = false, onSubmit, onSaveDraft, onCancel }: CompanyStepProps) {
  const dispatch = useAppDispatch();
  const { data: companies = [], isLoading: companiesLoading } = useGetCompaniesDropdownQuery();

  const form = useForm<CompanyFormInput>({
    resolver: zodResolver(companySchema),
    mode: 'onChange',
    defaultValues: initial ?? {
      // No mode pre-selected — the admin must explicitly choose Existing or
      // New before the company field becomes usable. Cast is needed because
      // the field itself is typed as a required enum; leaving it unset here
      // is what drives "neither chip selected, field disabled" on first
      // render, and the schema already fails validation (Next stays
      // disabled) until a real choice is made.
      companyMode: undefined as unknown as CompanyFormInput['companyMode'],
      companyId: undefined,
      name: '',
      clientName: '',
      contactName: '',
      contactEmail: '',
      contactPhone: '',
    },
  });

  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    formState: { errors },
  } = form;

  const companyMode = useWatch({ control, name: 'companyMode' });
  const hasChosenMode = companyMode === 'existing' || companyMode === 'new';

  const isFormValid = useIsFormValid(control, companySchema);

  // Field-level state is preserved automatically — react-hook-form only
  // resets values on an explicit reset() call, and neither the duplicate
  // nor validation error paths below ever call one, so a rejected
  // submission leaves everything the admin typed exactly as it was.
  // Shared by both "Next" and "Save Draft" — the only difference between
  // them is which callback runs (advance vs. stay), the persistence and
  // server-error handling underneath is identical either way.
  const buildSubmitHandler = (cb: (values: CompanyFormInput) => Promise<void>) =>
    handleSubmit(async (values) => {
      try {
        await cb(values);
      } catch (err) {
        const parsed = parseApiError(err, 'Failed to create customer record.');

        if (isDuplicateConflict(parsed)) {
          dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
          const formField = parsed.field ? BACKEND_TO_FORM_FIELD[parsed.field] : undefined;
          if (formField) {
            // No message here — the banner above already says it. Setting the
            // error with an empty message still marks the field invalid (red
            // border via aria-invalid), it just skips the redundant repeat
            // underneath the input.
            setError(formField, { type: 'server' });
          }
          return;
        }

        if (isFieldValidationError(parsed)) {
          for (const fieldError of parsed.fields!) {
            const formField = BACKEND_TO_FORM_FIELD[fieldError.field];
            if (formField) {
              setError(formField, { type: 'server', message: fieldError.message });
            }
          }
          return;
        }

        // Anything else (network error, 5xx) is already surfaced by the
        // parent's toast — nothing further to show inline here.
      }
    });

  const handleFormSubmit = buildSubmitHandler(onSubmit);
  const handleSaveDraft = buildSubmitHandler(onSaveDraft);

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Company details</h2>
        <p className="text-sm text-muted-foreground">
          Basic company information. Written to the customer record on
          activation.
        </p>
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="f-company-mode">Company / Organisation *</Label>
          <Select
            value={companyMode ?? undefined}
            onValueChange={(v) => {
              const mode = v as CompanyFormInput['companyMode'];
              // Not validated on selection alone — switching modes shouldn't
              // flash a "required" error on the field it just revealed
              // before the admin has had a chance to fill it in. It'll
              // validate normally once they type, or on Next.
              setValue('companyMode', mode);
              setValue('companyId', undefined);
              setValue('name', '');
            }}
            disabled={isSubmitting}
          >
            <SelectTrigger id="f-company-mode">
              <SelectValue placeholder="Select Existing or New Company" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="existing">Existing Company</SelectItem>
              <SelectItem value="new">New Company</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {!hasChosenMode ? (
          <p className="rounded-md border border-dashed border-border bg-muted/30 px-3.5 py-2.5 text-sm text-muted-foreground">
            Choose "Existing Company" or "New Company" above to continue.
          </p>
        ) : companyMode === 'existing' ? (
          <div className="space-y-1.5">
            <Label htmlFor="f-company-existing">Select company *</Label>
            <Controller
              name="companyId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value !== undefined ? String(field.value) : undefined}
                  onValueChange={(v) => {
                    const id = Number(v);
                    field.onChange(id);
                    const picked = companies.find((c) => c.companyId === id);
                    setValue('name', picked?.companyName ?? '', { shouldValidate: true });
                  }}
                  disabled={isSubmitting || companiesLoading}
                >
                  <SelectTrigger id="f-company-existing" aria-invalid={!!errors.companyId}>
                    <SelectValue
                      placeholder={companiesLoading ? 'Loading companies…' : 'Select a company'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((c) => (
                      <SelectItem key={c.companyId} value={String(c.companyId)}>
                        {c.companyName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.companyId ? (
              <p className="text-xs font-medium text-destructive">{errors.companyId.message}</p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="f-company-new">Company name *</Label>
            <Input
              id="f-company-new"
              placeholder="Legal company name"
              disabled={isSubmitting}
              aria-invalid={!!errors.name}
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
            ) : null}
          </div>
        )}

        <FieldRow label="Client" error={errors.clientName?.message}>
          <Input
            placeholder="Client name"
            disabled={isSubmitting}
            aria-invalid={!!errors.clientName}
            {...register('clientName')}
          />
        </FieldRow>

        <FieldRow label="Client Email Address" error={errors.clientEmail?.type !== 'custom' ? errors.clientEmail?.message : undefined}>
          <Input
            type="email"
            placeholder="client@company.com"
            disabled={isSubmitting}
            aria-invalid={!!errors.clientEmail}
            {...register('clientEmail')}
          />
        </FieldRow>

        {/* Elevated above FieldRow's usual small inline text — this is the
            one error on this step that isn't obvious from the field alone
            (both emails individually look valid), so it needs to actually
            read as an alert, not a caption. Gated on `type === 'custom'`
            (superRefine's issue type) so this field's own ordinary "enter a
            valid email" error still uses FieldRow's normal small text above,
            not this box — mirrored on User Email below (superRefine attaches
            the same issue to both fields). */}
        {errors.clientEmail?.type === 'custom' ? (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errors.clientEmail.message}
          </div>
        ) : null}
      </div>

      <div>
        <h2 className="text-base font-semibold">Primary User Details</h2>
        <p className="text-sm text-muted-foreground">
          The main contact for this client — seeded as the primary client
          user on activation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FieldRow label="User Name *" error={errors.contactName?.message}>
          <Input
            placeholder="Full name"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactName}
            {...register('contactName')}
          />
        </FieldRow>
        <FieldRow label="User Email *" error={errors.contactEmail?.type !== 'custom' ? errors.contactEmail?.message : undefined}>
          <Input
            type="email"
            placeholder="name@company.com"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactEmail}
            {...register('contactEmail')}
          />
        </FieldRow>

        {/* Same duplicate-email alert as Client Email Address above, mirrored
            here (superRefine attaches the issue to both fields) — otherwise
            User Email would look untouched/valid while Next stays disabled
            for a reason only visible on the other field. Gated on `type ===
            'custom'` (superRefine's issue type) rather than plain presence,
            so this field's own ordinary "valid email required" error still
            uses FieldRow's normal small text above, not this box. */}
        {errors.contactEmail?.type === 'custom' ? (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 md:col-span-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errors.contactEmail.message}
          </div>
        ) : null}

        <FieldRow className="md:col-span-2" label="User Phone Number" error={errors.contactPhone?.message}>
          <Input
            type="tel"
            placeholder="+1 (555) 000-0000"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactPhone}
            {...register('contactPhone')}
          />
        </FieldRow>
      </div>

      <div className="flex items-center justify-between border-t border-border pt-5">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting || !isFormValid}
            onClick={handleSaveDraft}
          >
            {isSubmitting ? 'Saving…' : 'Save Draft'}
          </Button>
          <Button type="submit" disabled={isSubmitting || !isFormValid}>
            {isSubmitting ? 'Creating…' : 'Next'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function FieldRow({
  label,
  error,
  hint,
  hintClassName,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  hintClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const id = `f-${label.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {hint ? <span className={`text-xs ${hintClassName ?? 'text-muted-foreground'}`}>{hint}</span> : null}
      </div>
      <div id={id}>{children}</div>
      {error ? (
        <p className="text-xs font-medium text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
