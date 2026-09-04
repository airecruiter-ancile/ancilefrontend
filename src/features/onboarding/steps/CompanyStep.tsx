import { zodResolver } from '@hookform/resolvers/zod';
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
import { Textarea } from '@/components/ui/textarea';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';

import { ADDRESS_MAX_LENGTH } from '@/lib/validation';

import { companySchema, type CompanyFormInput } from '../schemas';
import type { CompanySection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

interface CompanyStepProps {
  initial?: CompanySection;
  isSubmitting?: boolean;
  onSubmit: (values: CompanyFormInput) => Promise<void>;
}

const INDUSTRIES: CompanyFormInput['industry'][] = [
  'Technology',
  'Healthcare',
  'Financial Services',
  'Retail',
  'Manufacturing',
  'Services',
  'Other',
];

const SIZES: CompanyFormInput['companySize'][] = [
  '1-50',
  '51-200',
  '201-500',
  '501-2000',
  '2000+',
];

/**
 * The backend's CreateCustomerDto field names don't all match this form's —
 * `primaryEmail`/`primaryContactName`/`phone` vs `contactEmail`/`contactName`/
 * `contactPhone` — so a server-reported field name has to be translated
 * before it can be used with `setError`, or the highlight silently lands on
 * nothing.
 */
const BACKEND_TO_FORM_FIELD: Record<string, keyof CompanyFormInput> = {
  name: 'name',
  registrationNumber: 'registrationNumber',
  primaryContactName: 'contactName',
  jobTitle: 'jobTitle',
  primaryEmail: 'contactEmail',
  phone: 'contactPhone',
  address: 'address',
  industry: 'industry',
  companySize: 'companySize',
};

export function CompanyStep({ initial, isSubmitting = false, onSubmit }: CompanyStepProps) {
  const dispatch = useAppDispatch();
  const form = useForm<CompanyFormInput>({
    resolver: zodResolver(companySchema),
    mode: 'onChange',
    defaultValues: initial ?? {
      name: '',
      registrationNumber: '',
      contactName: '',
      jobTitle: '',
      contactEmail: '',
      contactPhone: '',
      address: '',
      industry: 'Technology',
      companySize: '51-200',
    },
  });

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = form;

  const isFormValid = useIsFormValid(control, companySchema);

  // Live remaining-character count for the address field — decrements on
  // every keystroke, independent of the "onChange" validation-error timing
  // above (this is a hint, not an error, so it should always be current).
  const addressValue = useWatch({ control, name: 'address' }) ?? '';
  const addressRemaining = ADDRESS_MAX_LENGTH - addressValue.length;

  // Field-level state is preserved automatically — react-hook-form only
  // resets values on an explicit reset() call, and neither the duplicate
  // nor validation error paths below ever call one, so a rejected
  // submission leaves everything the admin typed exactly as it was.
  const handleFormSubmit = handleSubmit(async (values) => {
    try {
      await onSubmit(values);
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

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Company details</h2>
        <p className="text-sm text-muted-foreground">
          Basic company + primary-contact information. Written to the customer
          record on activation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FieldRow label="Company / Organisation *" error={errors.name?.message}>
          <Input
            placeholder="Legal company name"
            disabled={isSubmitting}
            aria-invalid={!!errors.name}
            {...register('name')}
          />
        </FieldRow>
        <FieldRow
          label="Registration number"
          error={errors.registrationNumber?.message}
        >
          <Input
            placeholder="Company registration number"
            disabled={isSubmitting}
            aria-invalid={!!errors.registrationNumber}
            {...register('registrationNumber')}
          />
        </FieldRow>
        <FieldRow
          label="Primary contact name *"
          error={errors.contactName?.message}
        >
          <Input
            placeholder="Full name"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactName}
            {...register('contactName')}
          />
        </FieldRow>
        <FieldRow label="Job title" error={errors.jobTitle?.message}>
          <Input
            placeholder="e.g. HR Director"
            disabled={isSubmitting}
            aria-invalid={!!errors.jobTitle}
            {...register('jobTitle')}
          />
        </FieldRow>
        <FieldRow label="Primary email *" error={errors.contactEmail?.message}>
          <Input
            type="email"
            placeholder="name@company.com"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactEmail}
            {...register('contactEmail')}
          />
        </FieldRow>
        <FieldRow label="Phone" error={errors.contactPhone?.message}>
          <Input
            type="tel"
            placeholder="+1 (555) 000-0000"
            disabled={isSubmitting}
            aria-invalid={!!errors.contactPhone}
            {...register('contactPhone')}
          />
        </FieldRow>
        <div className="md:col-span-2">
          <FieldRow
            label="Company address *"
            error={errors.address?.message}
            hint={`${addressRemaining} characters left`}
            hintClassName={addressRemaining <= 10 ? 'text-destructive' : 'text-muted-foreground'}
          >
            <Textarea
              rows={3}
              maxLength={ADDRESS_MAX_LENGTH}
              placeholder="Street, City, State, ZIP, Country"
              disabled={isSubmitting}
              aria-invalid={!!errors.address}
              {...register('address')}
            />
          </FieldRow>
        </div>
        <FieldRow label="Industry" error={errors.industry?.message}>
          <Controller
            name="industry"
            control={control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={isSubmitting}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INDUSTRIES.map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FieldRow>
        <FieldRow label="Company size" error={errors.companySize?.message}>
          <Controller
            name="companySize"
            control={control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={isSubmitting}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SIZES.map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FieldRow>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting || !isFormValid}>
          {isSubmitting ? 'Creating…' : 'Next'}
        </Button>
      </div>
    </form>
  );
}

function FieldRow({
  label,
  error,
  hint,
  hintClassName,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  hintClassName?: string;
  children: React.ReactNode;
}) {
  const id = `f-${label.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  return (
    <div className="space-y-1.5">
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
