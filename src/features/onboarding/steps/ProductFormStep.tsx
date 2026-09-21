import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, FileQuestion, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { useGetFormTemplatesByProductsQuery, type ProductFormTemplateResult } from '@/features/formBuilder/api';
import {
  buildDynamicFormSchema,
  DynamicField,
  dynamicFieldDefault,
  isFieldVisible,
} from '@/features/formBuilder/dynamicFields';
import { mergeFieldsAcrossProducts } from '@/features/formBuilder/fieldDedup';
import { groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
import type { AutofillSource } from '@/features/formBuilder/requirementAutofill';
import { getFieldKind } from '@/types/domain';

import { useGetPriorFormResponsesQuery } from '../api';
import { useIsFormValid } from '../useIsFormValid';
import type { BillingSection, CompanySection } from '../types';

export interface ProductFormResponse {
  productId: string;
  responses: Record<string, unknown>;
}

// Stable module-level reference — `data: results = []` would otherwise
// create a brand-new array literal on every render whenever `data` is
// undefined (query skipped, or still loading), which broke the reset
// effect below: `results` never reference-equalled its previous value, so
// `useEffect(..., [results])` fired every render, called `reset()`, which
// triggered another render, forever ("Maximum update depth exceeded").
const EMPTY_RESULTS: ProductFormTemplateResult[] = [];
// Same stable-reference reasoning as EMPTY_RESULTS above, for the prior-
// answers query.
const EMPTY_PRODUCT_RESPONSES: { productId: string; responses: Record<string, unknown> }[] = [];

interface ProductFormStepProps {
  backendProductIds: string[];
  /** Already-collected wizard data — a tagged field (e.g. `CONTACT_EMAIL`)
   * auto-fills from these instead of starting blank. See
   * `formBuilder/requirementAutofill.ts`. Optional so this step still works
   * if reached with an incomplete draft (defensive, not expected in the
   * normal forward flow). */
  company?: CompanySection;
  billing?: BillingSection;
  /** The real backend request id, once one exists — used to look up this
   * client's own prior answers for these products (see `customerId` below).
   * `null`/unset for a still-uncommitted new client, which has no prior
   * history to find. */
  customerId?: string | null;
  /** Previously-saved answers (resumed draft/request) — pre-fills matching
   * fields instead of starting blank, taking priority over the
   * autofill-from-company-details default below. */
  initial?: ProductFormResponse[];
  onSubmit: (formResponses: ProductFormResponse[]) => Promise<void>;
  /** Persists the current answers without activating the customer — unlike
   * `onSubmit` ("Submit & activate"), this just saves progress. */
  onSaveDraft: (formResponses: ProductFormResponse[]) => Promise<void>;
  onBack: () => void;
}

export function ProductFormStep({
  backendProductIds,
  company,
  billing,
  customerId,
  initial,
  onSubmit,
  onSaveDraft,
  onBack,
}: ProductFormStepProps) {
  const { data: results = EMPTY_RESULTS, isLoading } = useGetFormTemplatesByProductsQuery(backendProductIds, {
    skip: backendProductIds.length === 0,
  });
  // "Add a subscription for an existing client" (2026-09-21) — this
  // client's own most recent answers for these products, from any of
  // their OTHER onboarding requests, so they don't have to re-answer a
  // product they've already onboarded before. Naturally empty for a
  // still-uncommitted new client (skipped entirely) or a genuinely new
  // product they've never answered. Still just a starting point for a
  // normal, editable form — never applied silently.
  const { data: priorResponses = EMPTY_PRODUCT_RESPONSES } = useGetPriorFormResponsesQuery(
    { customerId: customerId ?? '', productIds: backendProductIds },
    { skip: !customerId || backendProductIds.length === 0 },
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fields that ask the same question across two or more selected products'
  // templates (e.g. "Name" on one product's form, "full name" on another's)
  // collapse into a single group so the client is asked once, not once per
  // product. A field with no duplicate is its own single-member group and
  // renders exactly as authored — see fieldDedup.ts.
  const groups = useMemo(() => mergeFieldsAcrossProducts(results), [results]);

  // One flat, deduplicated field list to render/validate — each group's
  // representative field, keyed by the group's key instead of its own
  // backend id. buildDynamicFormSchema/dynamicFieldDefault/groupFieldsIntoRows
  // only ever look at `.id`/`.type`/`.required`/`.colSpan`, so this synthetic
  // id swap is all that's needed to bind a merged field to one shared answer.
  const renderFields = useMemo(() => groups.map((g) => ({ ...g.field, id: g.key })), [groups]);

  const schema = useMemo(() => buildDynamicFormSchema(renderFields), [renderFields]);
  const autofillSource: AutofillSource = useMemo(
    () => ({
      contactName: company?.contactName,
      contactEmail: company?.contactEmail,
      contactPhone: company?.contactPhone,
      clientName: company?.clientName,
      clientEmail: company?.clientEmail,
      companyName: company?.name,
      billingEmail: billing?.billingEmail,
    }),
    [company, billing],
  );
  // Saved answers keyed by productId, so a merged field's group can be
  // checked against each of its member products in turn — a group's members
  // were asked the same underlying question, so the first saved answer found
  // across them is the group's saved value.
  const initialByProduct = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    for (const r of initial ?? []) m.set(r.productId, r.responses);
    return m;
  }, [initial]);
  // Same shape, one priority tier below `initial` — an in-session save
  // (including one just resumed via draftId/resume) always wins over this
  // client's older answers from a different subscription.
  const priorByProduct = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    for (const r of priorResponses) m.set(r.productId, r.responses);
    return m;
  }, [priorResponses]);

  // "Add a subscription for an existing client" (2026-09-21 follow-up) — a
  // field this client has already answered in a genuinely PRIOR, separate
  // onboarding request (priorByProduct, not this same in-progress draft's
  // own initialByProduct) is carried forward automatically and hidden from
  // the canvas entirely instead of just pre-filled-for-review: the admin
  // shouldn't have to re-confirm an answer that was already collected and
  // committed once. A brand-new field on the product's template (no prior
  // answer for it anywhere) still always shows, so a template change since
  // the client's last answer surfaces normally instead of being silently
  // skipped. `initialByProduct` (this same request's own resumed/saved
  // draft) intentionally does NOT count here — that's still open, unsaved
  // work on THIS request, not a past, already-committed one.
  const priorAnsweredGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const g of groups) {
      const hasOwnDraftAnswer = g.members.some((member) => {
        const responses = initialByProduct.get(member.productId);
        return responses ? member.field.id in responses : false;
      });
      if (hasOwnDraftAnswer) continue;
      const hasPriorAnswer = g.members.some((member) => {
        const responses = priorByProduct.get(member.productId);
        return responses ? member.field.id in responses : false;
      });
      if (hasPriorAnswer) keys.add(g.key);
    }
    return keys;
  }, [groups, initialByProduct, priorByProduct]);

  const defaultValues = useMemo(
    () =>
      Object.fromEntries(
        groups.map((g) => {
          let saved: unknown;
          for (const member of g.members) {
            const productResponses =
              initialByProduct.get(member.productId) ?? priorByProduct.get(member.productId);
            if (productResponses && member.field.id in productResponses) {
              saved = productResponses[member.field.id];
              break;
            }
          }
          const field = { ...g.field, id: g.key };
          return [g.key, saved !== undefined ? saved : dynamicFieldDefault(field, autofillSource)];
        }),
      ),
    [groups, autofillSource, initialByProduct, priorByProduct],
  );

  const { register, control, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
  });
  const isFormValid = useIsFormValid(control, schema);

  // Conditional visibility ("show this field only when…") — re-evaluated
  // live as the form changes (useWatch triggers a re-render on every
  // change; recomputing this cheap filter each time, unmemoized, is simpler
  // and just as correct as trying to memo against a watch snapshot that's a
  // new object every render anyway). Hidden fields are simply excluded from
  // the canvas grid below; `toFormResponses` independently excludes their
  // values from the submitted payload using the same check.
  const watchedValues = (useWatch({ control }) ?? {}) as Record<string, unknown>;
  const visibleFields = renderFields.filter(
    (f) => isFieldVisible(f, renderFields, watchedValues) && !priorAnsweredGroupKeys.has(f.id),
  );
  // A field hidden here purely because it was already answered in a prior
  // request still keeps its carried-forward value in the form state (RHF
  // retains defaultValues for fields that never mount an input) — it's
  // included in `toFormResponses`'s output below exactly as if it were
  // still on screen, just not shown for re-review.

  // Templates load after mount, so the schema/defaultValues computed above
  // arrive later than useForm's initial (empty) snapshot — reset once they
  // do. Also re-applies if the prior-answers query (a separate, independent
  // fetch) resolves after `results` already did — otherwise a later-arriving
  // prior answer would recompute `defaultValues` but never actually reach
  // the form, since `reset()` wouldn't fire again for it.
  useEffect(() => {
    reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, priorResponses]);

  const toFormResponses = (values: Record<string, unknown>): ProductFormResponse[] => {
    const responsesByProduct = new Map<string, Record<string, unknown>>(
      results.map((r) => [r.productId, {}]),
    );
    for (const g of groups) {
      if (getFieldKind(g.field.type) === 'display') {
        continue;
      }
      // A hidden group's value (react-hook-form still carries its default
      // regardless of visibility) is left out of the submitted payload
      // entirely, not just skipped in the UI.
      const representative = { ...g.field, id: g.key };
      if (!isFieldVisible(representative, renderFields, values)) continue;
      const value = values[g.key];
      for (const member of g.members) {
        responsesByProduct.get(member.productId)![member.field.id] = value;
      }
    }
    return results.map((r) => ({
      productId: r.productId,
      responses: responsesByProduct.get(r.productId)!,
    }));
  };

  const handleFormSubmit = handleSubmit(async (values) => {
    setIsSubmitting(true);
    try {
      await onSubmit(toFormResponses(values as Record<string, unknown>));
    } finally {
      setIsSubmitting(false);
    }
  });

  const handleSaveDraft = handleSubmit(async (values) => {
    setIsSubmitting(true);
    try {
      await onSaveDraft(toFormResponses(values as Record<string, unknown>));
    } finally {
      setIsSubmitting(false);
    }
  });

  return (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <div className="shrink-0">
        <h2 className="text-base font-semibold">Product onboarding form</h2>
        <p className="text-sm text-muted-foreground">
          Complete on behalf of the client. Answers are stored against the customer record and version-locked to the form revision.
        </p>
      </div>

      {backendProductIds.length === 0 ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            No products selected. Please go back and select at least one product.
          </div>
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        </div>
      ) : isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading form template…
        </div>
      ) : (
        <form onSubmit={handleFormSubmit} className="flex h-full min-h-0 flex-1 flex-col gap-6">
          {/* Back/Save Draft/Submit below stays fixed — this region takes
              whatever space is left in the wizard's viewport and scrolls
              internally only if its own content doesn't fit. */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-1">
          {results.filter((r) => r.error).map((r) => (
            <div key={r.productId} className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Failed to load the form template for one of the selected products. It will be submitted with no answers.
            </div>
          ))}

          {visibleFields.length > 0 ? (
            <div className="space-y-4">
              {groupFieldsIntoRows(visibleFields).map((row, rowIdx) => (
                <div key={row.map((f) => f.id).join('-') || rowIdx} className="grid grid-cols-12 gap-4">
                  {row.map((field) => (
                    <div key={field.id} style={{ gridColumn: `span ${field.colSpan}` }}>
                      <DynamicField
                        field={field}
                        register={register}
                        control={control}
                        error={(errors[field.id] as { message?: string } | undefined)?.message}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : renderFields.length > 0 ? (
            // Every field on the selected product(s) already has an answer
            // from a prior onboarding request for this same client — see
            // `priorAnsweredGroupKeys` above. Nothing left to ask; their
            // existing answers are carried forward automatically on submit.
            <div className="flex flex-col items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-6 py-10 text-center text-sm text-emerald-800">
              <CheckCircle2 className="h-6 w-6" />
              <p className="font-medium">Nothing new to fill out</p>
              <p className="text-emerald-700">
                This client has already answered every question for the selected product(s) in an earlier
                onboarding request — their existing answers will be reused. You can submit &amp; activate
                directly.
              </p>
            </div>
          ) : results.every((r) => !r.error) ? (
            // No `error` (that has its own banner above) and no fields at
            // all — every selected product genuinely has no form template
            // configured, not a load failure. Submitting with zero answers
            // is still allowed (see the buttons below), just made visible
            // instead of a silent blank area.
            <div className="flex flex-col items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-6 py-10 text-center text-sm text-amber-800">
              <FileQuestion className="h-6 w-6" />
              <p className="font-medium">Form Not Found</p>
              <p className="text-amber-700">
                No onboarding form has been configured for the selected product(s) yet. You can still submit &amp; activate without collecting form answers.
              </p>
            </div>
          ) : null}
          </div>

          {/* No Back button here — Forms always immediately follows Payment
              in the step order, and once Forms is reached Payment is locked
              (see OnboardingWizardPage's `goToStep`, 2026-09-21), so a Back
              button here could never actually go anywhere. */}
          <div className="flex shrink-0 items-center justify-end pt-2">
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={isSubmitting || !isFormValid} onClick={handleSaveDraft}>
                Save Draft
              </Button>
              <Button type="submit" disabled={isSubmitting || !isFormValid}>
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {isSubmitting ? 'Activating…' : 'Submit & activate'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
