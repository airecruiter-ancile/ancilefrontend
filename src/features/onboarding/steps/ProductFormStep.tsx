import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { productFormSchema, type ProductFormFormInput } from '../schemas';
import type { ProductFormSection } from '../types';

interface ProductFormStepProps {
  initial?: ProductFormSection;
  onSubmit: (values: ProductFormFormInput) => void;
  onBack: () => void;
}

/**
 * Phase 1: hardcoded to the AI Recruitment onboarding form (V2 prototype).
 * When `form-builder` ships, this component pulls its field definitions from
 * the published form definition for each selected product and renders them
 * dynamically. The Zod schema in `schemas.ts` becomes the fallback for
 * products without a form definition.
 */
export function ProductFormStep({
  initial,
  onSubmit,
  onBack,
}: ProductFormStepProps) {
  const form = useForm<ProductFormFormInput>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      monthlyVolume: initial?.monthlyVolume ?? '',
      operatingRegions: initial?.operatingRegions ?? '',
      currentAts: initial?.currentAts ?? '',
      useCase: initial?.useCase ?? '',
      hiringTeamSize: initial?.hiringTeamSize ?? '',
      goLiveDate: initial?.goLiveDate ?? '',
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = form;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Product onboarding form</h2>
        <p className="text-sm text-muted-foreground">
          Complete on behalf of the client. Answers are stored against the
          customer record and version-locked to the form revision.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          Fields shown are the AI Recruitment onboarding template. When the
          form-builder ships, this section becomes dynamic per selected
          product.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          label="Expected monthly volume *"
          error={errors.monthlyVolume?.message}
        >
          <Input
            placeholder="e.g. 2,000 candidates / month"
            {...register('monthlyVolume')}
          />
        </Field>
        <Field
          label="Operating regions *"
          error={errors.operatingRegions?.message}
        >
          <Input
            placeholder="e.g. United States, Canada"
            {...register('operatingRegions')}
          />
        </Field>
        <Field label="Current ATS" error={errors.currentAts?.message}>
          <Input placeholder="e.g. Workday, None" {...register('currentAts')} />
        </Field>
        <Field label="Hiring team size" error={errors.hiringTeamSize?.message}>
          <Input
            placeholder="Number of recruiters"
            {...register('hiringTeamSize')}
          />
        </Field>
        <div className="md:col-span-2">
          <Field label="Primary use case *" error={errors.useCase?.message}>
            <Textarea
              rows={3}
              placeholder="Describe the primary hiring use case and requirements"
              {...register('useCase')}
            />
          </Field>
        </div>
        <Field label="Go-live target date" error={errors.goLiveDate?.message}>
          <Input type="date" {...register('goLiveDate')} />
        </Field>
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit">Next: Add users</Button>
      </div>
    </form>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  const id = `pf-${label.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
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
