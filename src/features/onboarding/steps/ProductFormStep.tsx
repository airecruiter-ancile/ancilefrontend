import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, FileQuestion, Loader2 } from 'lucide-react';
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

interface ProductFormStepProps {
  backendProductIds: string[];
  /** Already-collected wizard data — a tagged field (e.g. `CONTACT_EMAIL`)
   * auto-fills from these instead of starting blank. See
   * `formBuilder/requirementAutofill.ts`. Optional so this step still works
   * if reached with an incomplete draft (defensive, not expected in the
   * normal forward flow). */
  company?: CompanySection;
  billing?: BillingSection;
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
  initial,
  onSubmit,
  onSaveDraft,
  onBack,
}: ProductFormStepProps) {
  const { data: results = EMPTY_RESULTS, isLoading } = useGetFormTemplatesByProductsQuery(backendProductIds, {
    skip: backendProductIds.length === 0,
  });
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

  const defaultValues = useMemo(
    () =>
      Object.fromEntries(
        groups.map((g) => {
          let saved: unknown;
          for (const member of g.members) {
            const productResponses = initialByProduct.get(member.productId);
            if (productResponses && member.field.id in productResponses) {
              saved = productResponses[member.field.id];
              break;
            }
          }
          const field = { ...g.field, id: g.key };
          return [g.key, saved !== undefined ? saved : dynamicFieldDefault(field, autofillSource)];
        }),
      ),
    [groups, autofillSource, initialByProduct],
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
  const visibleFields = renderFields.filter((f) => isFieldVisible(f, renderFields, watchedValues));

  // Templates load after mount, so the schema/defaultValues computed above
  // arrive later than useForm's initial (empty) snapshot — reset once they do.
  useEffect(() => {
    reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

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

          {renderFields.length > 0 ? (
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

          <div className="flex shrink-0 items-center justify-between pt-2">
            <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
              Back
            </Button>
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
