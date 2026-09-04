import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { ADDRESS_MAX_LENGTH } from '@/lib/validation';

import { externalCompanySchema, type ExternalCompanyFormInput } from '../schemas';

interface CompanyDetailsStepProps {
  initial?: ExternalCompanyFormInput;
  isSubmitting?: boolean;
  onSubmit: (values: ExternalCompanyFormInput) => Promise<void>;
  onBack: () => void;
}

/**
 * The backend's CreateCustomerDto field names don't all match this form's —
 * `primaryEmail`/`primaryContactName`/`phone` vs `contactEmail`/`contactName`/
 * `contactPhone` — same translation the internal wizard's CompanyStep.tsx
 * needs for the same reason (see BACKEND_TO_FORM_FIELD there).
 */
const BACKEND_TO_FORM_FIELD: Record<string, keyof ExternalCompanyFormInput> = {
  name: 'name',
  registrationNumber: 'registrationNumber',
  primaryContactName: 'contactName',
  jobTitle: 'jobTitle',
  primaryEmail: 'contactEmail',
  phone: 'contactPhone',
  address: 'address',
};

export function CompanyDetailsStep({ initial, isSubmitting = false, onSubmit, onBack }: CompanyDetailsStepProps) {
  const dispatch = useAppDispatch();
  const { register, control, handleSubmit, setError, formState: { errors } } = useForm<ExternalCompanyFormInput>({
    resolver: zodResolver(externalCompanySchema),
    mode: 'onChange',
    defaultValues: initial ?? {
      name: '',
      registrationNumber: '',
      contactName: '',
      jobTitle: '',
      contactEmail: '',
      contactPhone: '',
      address: '',
    },
  });
  const isFormValid = useIsFormValid(control, externalCompanySchema);

  // Live remaining-character count for the address field — same pattern as
  // the internal wizard's CompanyStep.tsx.
  const addressValue = useWatch({ control, name: 'address' }) ?? '';
  const addressRemaining = ADDRESS_MAX_LENGTH - addressValue.length;

  // Field-level state is preserved automatically — react-hook-form only
  // resets values on an explicit reset() call, and neither error path below
  // calls one, so a rejected submission leaves everything typed as-is.
  const handleFormSubmit = handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to create your registration. Please try again.');

      if (isDuplicateConflict(parsed)) {
        dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
        const formField = parsed.field ? BACKEND_TO_FORM_FIELD[parsed.field] : undefined;
        if (formField) {
          // No message here — the toast already says it. Setting the error
          // with no message still marks the field invalid (red border via
          // aria-invalid) without repeating the same text under the input.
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

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <Field label="Company / Organisation" required error={errors.name?.message}>
        <Input
          placeholder="e.g. NovaHire Technologies Pvt Ltd"
          disabled={isSubmitting}
          aria-invalid={!!errors.name}
          {...register('name')}
        />
      </Field>

      <Field label="Registration Number" error={errors.registrationNumber?.message}>
        <Input placeholder="Company registration number" disabled={isSubmitting} {...register('registrationNumber')} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Primary Contact Name" required error={errors.contactName?.message}>
          <Input
            placeholder="Full name"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactName}
            {...register('contactName')}
          />
        </Field>
        <Field label="Job Title" error={errors.jobTitle?.message}>
          <Input placeholder="e.g. HR Director" disabled={isSubmitting} {...register('jobTitle')} />
        </Field>
      </div>

      <Field label="Business Email" required error={errors.contactEmail?.message}>
        <Input
          type="email"
          placeholder="name@company.com"
          disabled={isSubmitting}
          aria-invalid={!!errors.contactEmail}
          {...register('contactEmail')}
        />
      </Field>

      <Field label="Phone Number" error={errors.contactPhone?.message}>
        <Input
          type="tel"
          placeholder="+1 (555) 000-0000"
          disabled={isSubmitting}
          aria-invalid={!!errors.contactPhone}
          {...register('contactPhone')}
        />
      </Field>

      <Field
        label="Company Address"
        error={errors.address?.message}
        hint={`${addressRemaining} characters left`}
        hintClassName={addressRemaining <= 10 ? 'text-destructive' : 'text-muted-foreground'}
      >
        <Textarea
          rows={3}
          maxLength={ADDRESS_MAX_LENGTH}
          placeholder="Street, City, State, Country"
          disabled={isSubmitting}
          aria-invalid={!!errors.address}
          {...register('address')}
        />
      </Field>

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={isSubmitting || !isFormValid}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  required,
  error,
  hint,
  hintClassName,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  hintClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>
          {label}
          {required ? ' *' : ''}
        </Label>
        {hint ? <span className={`text-xs ${hintClassName ?? 'text-muted-foreground'}`}>{hint}</span> : null}
      </div>
      {children}
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
    </div>
  );
}
