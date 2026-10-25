import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';

import { billingSchema, type BillingFormInput } from '../schemas';
import type { BillingSection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

interface BillingStepProps {
  initial?: BillingSection;
  /** Read-only display summary of the selected package(s)' billing
   * cycle(s) — a single label ("Weekly") when every selected package
   * shares one cycle, or "Mixed (...)" listing each distinct cycle when
   * they don't (2026-09-28: packages no longer have to share one cycle).
   * `undefined` before any package is selected. */
  cycleSummary?: string;
  /** The Client's own email, captured on the Company step — the correct
   * default for billing email (distinct from the primary contact's email,
   * which this is deliberately never defaulted from). */
  defaultBillingEmail?: string;
  isSubmitting?: boolean;
  /** Pure local-state save — advances to Payment without writing anything
   * to the backend. The customer + plan are created lazily right before
   * Payment starts, not here. */
  onSubmit: (values: BillingFormInput) => Promise<void>;
  /** Persists the current form values immediately (creates the customer +
   * submits the plan if not already done), without advancing. */
  onSaveDraft: (values: BillingFormInput) => Promise<void>;
  onBack: () => void;
  /** Mirrors the form's live, not-yet-submitted field values into the
   * wizard's own `draft` state (debounced) — same purpose as
   * `CompanyStep.tsx`'s identical prop, see that file's own doc comment. */
  onLiveChange?: (values: BillingFormInput) => void;
}

export function BillingStep({
  initial,
  cycleSummary,
  defaultBillingEmail,
  isSubmitting = false,
  onSubmit,
  onSaveDraft,
  onBack,
  onLiveChange,
}: BillingStepProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
  const form = useForm<BillingFormInput>({
    resolver: zodResolver(billingSchema),
    defaultValues: {
      billingEmail: initial?.billingEmail ?? defaultBillingEmail ?? '',
      notes: initial?.notes ?? '',
    },
  });

  const { register, handleSubmit, control, reset, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, billingSchema);
  const handleSaveDraft = handleSubmit(onSaveDraft);

  // Same "initial arrives after mount" gotcha as CompanyStep/PackageStep —
  // both `initial` (this step's own saved values) and `defaultBillingEmail`
  // (derived from the Company step's data) can arrive asynchronously when
  // resuming a saved draft, after this step has already mounted with
  // react-hook-form's one-time `defaultValues` read.
  useEffect(() => {
    if (initial || defaultBillingEmail) {
      reset({
        billingEmail: initial?.billingEmail ?? defaultBillingEmail ?? '',
        notes: initial?.notes ?? '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, defaultBillingEmail]);

  // Mirrors every live change (debounced) into the wizard's own local
  // crash/tab-close recovery snapshot — see CompanyStep.tsx's identical
  // effect for the full rationale.
  const liveValues = useWatch({ control });
  useEffect(() => {
    if (!onLiveChange) return;
    const timeout = window.setTimeout(() => {
      onLiveChange(liveValues as BillingFormInput);
    }, 400);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveValues]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex h-full min-h-0 flex-col gap-5">
      {/* Back/Save Draft/Next below stays fixed — this region takes
          whatever space is left in the wizard's viewport and scrolls
          internally only if its own content doesn't fit. */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-1 py-1">
      <div>
        <h2 className="text-base font-semibold">Billing configuration</h2>
        <p className="text-sm text-muted-foreground">
          Billing cycle is determined by the plan selected in the previous step. The first billing
          date is set automatically once payment is completed.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {cycleSummary ? (
          <div className="space-y-1.5">
            <Label>Billing cycle</Label>
            <Input readOnly value={cycleSummary} className="bg-muted" />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="billing-email">Billing email *</Label>
          <Input
            id="billing-email"
            type="email"
            placeholder="billing@company.com"
            disabled={isSubmitting}
            {...register('billingEmail')}
          />
          {errors.billingEmail ? (
            <p className="text-xs font-medium text-destructive">
              {errors.billingEmail.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="currency">Currency</Label>
          <Input id="currency" readOnly value="USD — US Dollar" className="bg-muted" />
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <Label htmlFor="billing-notes">Billing notes (optional)</Label>
          <Textarea
            id="billing-notes"
            rows={3}
            // `bg-transparent` overrides the shared component's own default
            // `bg-background` — `--background` (210 40% 98%, a faint
            // blue-grey) differs just enough from `--card` (pure white,
            // what this dialog actually sits on) that the default made this
            // editable field look subtly muted/disabled next to Billing
            // email (an Input, whose own default is already bg-transparent)
            // — same fix as the external registration wizard's identical
            // BillingDetailsStep.tsx.
            className="bg-transparent"
            placeholder="Any special billing instructions"
            disabled={isSubmitting}
            {...register('notes')}
          />
        </div>
      </div>
      </div>

      <div className="flex shrink-0 items-center justify-between">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
          Back
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={isSubmitting || !isFormValid} onClick={handleSaveDraft}>
            {isSubmitting ? 'Saving…' : 'Save Draft'}
          </Button>
          <Button type="submit" disabled={isSubmitting || !isFormValid}>
            {isSubmitting ? 'Saving…' : 'Next'}
          </Button>
        </div>
      </div>
    </form>
  );
}
