import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { useIsFormValid } from '@/features/onboarding/useIsFormValid';

import { externalCompanySchema, type ExternalCompanyFormInput } from '../schemas';

interface CompanyDetailsStepProps {
  initial?: ExternalCompanyFormInput;
  isSubmitting?: boolean;
  onSubmit: (values: ExternalCompanyFormInput) => void;
  onBack: () => void;
}

export function CompanyDetailsStep({ initial, isSubmitting = false, onSubmit, onBack }: CompanyDetailsStepProps) {
  const { register, control, handleSubmit, formState: { errors } } = useForm<ExternalCompanyFormInput>({
    resolver: zodResolver(externalCompanySchema),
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

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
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
        <Input placeholder="+1 (555) 000-0000" disabled={isSubmitting} {...register('contactPhone')} />
      </Field>

      <Field label="Company Address" error={errors.address?.message}>
        <Textarea rows={3} placeholder="Street, City, State, Country" disabled={isSubmitting} {...register('address')} />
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
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}
        {required ? ' *' : ''}
      </Label>
      {children}
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
    </div>
  );
}
