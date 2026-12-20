import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';

import { CollapsibleDescription } from '../CollapsibleDescription';
import { externalBillingSchema, type ExternalBillingFormInput, type ExternalBillingCycle } from '../schemas';
import type { PackageSelection } from '../types';

interface BillingDetailsStepProps {
  initial?: ExternalBillingFormInput;
  defaultBillingEmail?: string;
  pkg: PackageSelection;
  /** Locked, view-only mode — see CompanyDetailsStep's identical prop doc
   * comment. */
  readOnly?: boolean;
  /** Billing is already set: shown, not changeable — Continue just moves on. */
  locked?: boolean;
  onSubmit: (values: ExternalBillingFormInput) => void;
  onBack: () => void;
}

const CYCLE_LABEL: Record<ExternalBillingCycle, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  annual: 'Annual',
};

/** Read-only cycle display — each selected package keeps its own
 * independent billing cycle (2026-09-29), so this is a single label only
 * when every selection actually shares one; otherwise it lists each
 * distinct cycle present, mirroring the internal onboarding wizard's own
 * `packageCycleSummary`. */
function cycleSummary(pkg: PackageSelection): string {
  const distinct = [...new Set((pkg.selections ?? []).map((s) => s.billingCycle))];
  if (distinct.length <= 1) return CYCLE_LABEL[distinct[0] ?? 'monthly'];
  return `Mixed (${distinct.map((c) => CYCLE_LABEL[c]).join(', ')})`;
}

/**
 * 2026-09-15 — rewritten to mirror the internal onboarding wizard's own
 * BillingStep.tsx exactly: billing cycle/currency as read-only display
 * fields, billing email required, notes optional — no product/package/price
 * summary box (that's shown on the previous Package step instead, same as
 * internal never repeats it here either).
 */
export function BillingDetailsStep({
  initial,
  defaultBillingEmail,
  pkg,
  readOnly = false,
  locked = false,
  onSubmit,
  onBack,
}: BillingDetailsStepProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<ExternalBillingFormInput>({
    resolver: zodResolver(externalBillingSchema),
    defaultValues: {
      billingEmail: initial?.billingEmail ?? defaultBillingEmail ?? '',
      notes: initial?.notes ?? '',
    },
  });
  const isFormValid = useIsFormValid(control, externalBillingSchema);

  // Same "initial/defaultBillingEmail may arrive after mount" gotcha as the
  // internal wizard's own BillingStep.tsx.
  useEffect(() => {
    if (initial || defaultBillingEmail) {
      reset({
        billingEmail: initial?.billingEmail ?? defaultBillingEmail ?? '',
        notes: initial?.notes ?? '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, defaultBillingEmail]);

  return (
    // `h-full min-h-0 flex-col` — mirrors SelectPackageStep.tsx/
    // CompanyDetailsStep.tsx's own fix: header and Back/Continue footer stay
    // fixed, only the field grid scrolls in its own bounded region below.
    <form onSubmit={handleSubmit(onSubmit)} className="flex h-full min-h-0 flex-col gap-4 sm:gap-5">
      <div className="shrink-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Billing details</p>
        <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Billing configuration</h2>
        <CollapsibleDescription>
          Billing cycle is determined by the package selected in the previous step. The first billing date is set
          automatically once payment is completed.
        </CollapsibleDescription>
      </div>

      {/* `px-1` — without it the first/last field's own focus ring gets
          clipped by this scroll container's edge, since `overflow-y-auto`
          forces `overflow-x` to `auto` too per the CSS spec. Same fix
          already applied to the internal onboarding wizard's own step
          components (CompanyStep.tsx et al.). */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
      {/* Phones only (below `sm`, 640px): two columns so the two read-only
          fields (cycle, currency) share a row, with email and notes full
          width beneath — `order-*` reorders them for that. From `sm` up
          this is exactly the original layout (single column, then
          two-by-two from `md`), untouched. */}
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-2.5 gap-y-3 sm:grid-cols-1 sm:gap-4 md:grid-cols-2">
        <div className="order-1 space-y-1 sm:order-none sm:space-y-1.5">
          <Label>Billing cycle</Label>
          <Input readOnly value={cycleSummary(pkg)} className="bg-muted" />
        </div>

        <div className="order-3 col-span-2 space-y-1 sm:order-none sm:col-span-1 sm:space-y-1.5">
          <Label htmlFor="ext-billing-email">Billing email *</Label>
          <Input
            id="ext-billing-email"
            type="email"
            placeholder="billing@company.com"
            aria-invalid={!!errors.billingEmail}
            disabled={readOnly}
            readOnly={locked}
            className={locked ? 'bg-muted' : undefined}
            {...register('billingEmail')}
          />
          {errors.billingEmail ? (
            <p className="text-xs font-medium text-destructive">{errors.billingEmail.message}</p>
          ) : null}
        </div>

        <div className="order-2 space-y-1 sm:order-none sm:space-y-1.5">
          <Label htmlFor="ext-currency">Currency</Label>
          <Input id="ext-currency" readOnly value="USD — US Dollar" className="bg-muted" />
        </div>

        <div className="order-4 col-span-2 space-y-1 sm:order-none sm:col-span-1 sm:space-y-1.5 md:col-span-2">
          <Label htmlFor="ext-billing-notes">Billing notes (optional)</Label>
          <Textarea
            id="ext-billing-notes"
            rows={2}
            // `bg-transparent` overrides the shared component's own default
            // `bg-background` — on this page's `.client-ops-theme`,
            // `--background` is a muted cream tone close to `--muted`, so
            // the default painted this editable field to look visually
            // indistinguishable from the read-only Billing cycle/Currency
            // fields above (both `bg-muted`). Matches Input's own
            // `bg-transparent` default, which is why "Billing email" (an
            // Input) never had this problem.
            className={cn('min-h-[56px] sm:min-h-[80px]', locked ? 'bg-muted' : 'bg-transparent')}
            placeholder="Any special billing instructions"
            disabled={readOnly}
            readOnly={locked}
            {...register('notes')}
          />
        </div>
      </div>
      </div>

      <div className="flex shrink-0 justify-between pt-0 sm:pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={readOnly || !isFormValid}>
          Continue to Payment
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
