import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';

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

import { companySchema, type CompanyFormInput } from '../schemas';
import type { CompanySection } from '../types';

interface CompanyStepProps {
  initial?: CompanySection;
  onSubmit: (values: CompanyFormInput) => void;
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

export function CompanyStep({ initial, onSubmit }: CompanyStepProps) {
  const form = useForm<CompanyFormInput>({
    resolver: zodResolver(companySchema),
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
    formState: { errors },
  } = form;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Company details</h2>
        <p className="text-sm text-muted-foreground">
          Basic company + primary-contact information. Written to the customer
          record on activation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FieldRow label="Company / Organisation *" error={errors.name?.message}>
          <Input placeholder="Legal company name" {...register('name')} />
        </FieldRow>
        <FieldRow
          label="Registration number"
          error={errors.registrationNumber?.message}
        >
          <Input
            placeholder="Company registration number"
            {...register('registrationNumber')}
          />
        </FieldRow>
        <FieldRow
          label="Primary contact name *"
          error={errors.contactName?.message}
        >
          <Input placeholder="Full name" {...register('contactName')} />
        </FieldRow>
        <FieldRow label="Job title" error={errors.jobTitle?.message}>
          <Input placeholder="e.g. HR Director" {...register('jobTitle')} />
        </FieldRow>
        <FieldRow label="Primary email *" error={errors.contactEmail?.message}>
          <Input
            type="email"
            placeholder="name@company.com"
            {...register('contactEmail')}
          />
        </FieldRow>
        <FieldRow label="Phone" error={errors.contactPhone?.message}>
          <Input placeholder="+1 (555) 000-0000" {...register('contactPhone')} />
        </FieldRow>
        <div className="md:col-span-2">
          <FieldRow label="Company address *" error={errors.address?.message}>
            <Textarea
              rows={3}
              placeholder="Street, City, State, ZIP, Country"
              {...register('address')}
            />
          </FieldRow>
        </div>
        <FieldRow label="Industry" error={errors.industry?.message}>
          <Controller
            name="industry"
            control={control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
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
              <Select value={field.value} onValueChange={field.onChange}>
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
        <Button type="submit">Next: Select products</Button>
      </div>
    </form>
  );
}

function FieldRow({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  const id = `f-${label.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div id={id}>{children}</div>
      {error ? (
        <p className="text-xs font-medium text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
