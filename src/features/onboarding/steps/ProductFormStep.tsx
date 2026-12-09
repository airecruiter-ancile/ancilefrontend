import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, FileQuestion, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { useGetFormTemplatesByProductsQuery, type ProductFormTemplateResult } from '@/features/formBuilder/api';
import {
  buildDynamicFormSchema,
  DynamicField,
  dynamicFieldDefault,
  isFieldVisible,
} from '@/features/formBuilder/dynamicFields';
import { mergeFieldsAcrossProducts } from '@/features/formBuilder/fieldDedup';
import { useStaffFormImageUploader } from '@/features/formBuilder/formImageUploaders';
import { FormImageUploadContext } from '@/features/formBuilder/formImages';
import { FormPageProgressBar } from '@/features/formBuilder/FormPageProgressBar';
import { groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
import { buildFormPages } from '@/features/formBuilder/pageFlow';
import {
  resolveHiddenAlternateContactValue,
  type AutofillSource,
} from '@/features/formBuilder/requirementAutofill';
import { useClearHiddenFields } from '@/features/formBuilder/useClearHiddenFields';
import { useFormCompletion } from '@/features/formBuilder/useFormCompletion';
import { useFormPagination } from '@/features/formBuilder/useFormPagination';
import { toastPushed } from '@/features/ui/toastSlice';
import { resetScrollChain } from '@/lib/resetScrollChain';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';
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
// Same stable-reference reasoning again — the fallback before useWatch has
// anything to report.
const EMPTY_WATCHED_VALUES: Record<string, unknown> = {};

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
  /** Mirrors the form's live, not-yet-submitted answers into the wizard's
   * own `draft` state (debounced) — same purpose as `CompanyStep.tsx`'s
   * identical prop, see that file's own doc comment. */
  onLiveChange?: (formResponses: ProductFormResponse[]) => void;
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
  onLiveChange,
}: ProductFormStepProps) {
  const dispatch = useAppDispatch();
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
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

  // The first selected product with a template governs the whole combined
  // step's presentation (width/height/background) — one clear owner when a
  // package has multiple products, matching how the thank-you screen's
  // owner is chosen too (OnboardingWizardPage.tsx).
  const winningTemplate = results.find((r) => r.template)?.template ?? null;

  // One group per field, in product order — cross-product merging (asking a
  // shared question like "Name" once instead of once per product) is
  // currently disabled, see fieldDedup.ts's own doc comment.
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

  const defaultValues = useMemo(
    () =>
      Object.fromEntries(
        groups.map((g) => {
          const field = { ...g.field, id: g.key };
          // A signature/file never carries a default from anywhere — not a
          // past, different onboarding request, and not even this same
          // session's own saved draft. It must always start blank and be
          // captured fresh by whoever is actually filling out this form.
          const isSensitiveCapture = field.type === 'signature' || field.type === 'file';
          let saved: unknown;
          if (!isSensitiveCapture) {
            for (const member of g.members) {
              const productResponses =
                initialByProduct.get(member.productId) ?? priorByProduct.get(member.productId);
              if (productResponses && member.field.id in productResponses) {
                saved = productResponses[member.field.id];
                break;
              }
            }
          }
          return [g.key, saved !== undefined ? saved : dynamicFieldDefault(field, autofillSource)];
        }),
      ),
    [groups, autofillSource, initialByProduct, priorByProduct],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    trigger,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
    // Real-time validation: without this, RHF's default 'onSubmit' mode
    // never shows a field's own red error text until handleSubmit (or an
    // explicit trigger() — see handleNextPage below) actually runs, so an
    // invalid value sat silently wrong until Next/Submit was clicked. Next/
    // Submit were ALREADY correctly gated either way (handleNextPage's own
    // trigger() call, Submit's disabled={!isFormValid}) — this only changes
    // when the inline error message itself becomes visible, to as soon as
    // the person leaves the field, not after they've tried to move on.
    mode: 'onBlur',
  });
  const isFormValid = useIsFormValid(control, schema);

  // Conditional visibility ("show this field only when…") — re-evaluated
  // live as the form changes (useWatch triggers a re-render on every
  // change; recomputing this cheap filter each time, unmemoized, is simpler
  // and just as correct as trying to memo against a watch snapshot that's a
  // new object every render anyway). Hidden fields are simply excluded from
  // the canvas grid below; `toFormResponses` independently excludes their
  // values from the submitted payload using the same check.
  //
  // 2026-09-22 — a field with a prior answer (from an earlier onboarding
  // request for this same client, via `priorByProduct` above) is always
  // still shown here, pre-filled with that answer for the admin to review
  // and edit — it's never silently hidden just because it was answered
  // before (that was tried and explicitly reverted: the admin wants to see
  // and fill in the form every time, not have it disappear).
  const watchedValues = (useWatch({ control }) ?? EMPTY_WATCHED_VALUES) as Record<string, unknown>;
  // A field hidden by its condition is emptied (value and error) — nothing
  // typed while it was shown lingers unseen.
  useClearHiddenFields(renderFields, watchedValues, setValue, clearErrors);

  // Splits fields into pages wherever the admin marked a Heading/Sub heading
  // field as a page break in the Form Builder — `null` when none were
  // marked, so this renders exactly as before the feature (one continuous
  // list, no progress bar). Built from the FULL field list, not a
  // visibility-filtered one — a page's own existence must never depend on a
  // live, in-progress field value (the progress bar below lists every page
  // up front and must never shrink out from under the admin mid-fill: that
  // was a real bug — a page's leading field losing a `dependsOnFieldId`
  // match while sitting on an EARLIER page silently dropped it from the
  // count, flipping the next page's Next button into a real Submit with no
  // warning). Visibility still hides individual fields WITHIN a page, just
  // never whole pages — see `fieldsToRender` below. The one whole-form
  // useForm/schema/submit pipeline above is unchanged; pagination only
  // changes what renders and when "Next" is enabled.
  const pages = buildFormPages(renderFields);
  const {
    isPaginated,
    currentPage,
    currentIndex,
    furthestIndex,
    isLastPage,
    progressPct,
    goNext,
    goBack,
    goToPage,
  } = useFormPagination(pages, control);
  const fieldsToRender = useMemo(
    () =>
      (isPaginated && currentPage ? currentPage.fields : renderFields).filter((f) =>
        isFieldVisible(f, renderFields, watchedValues),
      ),
    [isPaginated, currentPage, renderFields, watchedValues],
  );
  // Next stays disabled until every required field on this page is filled
  // in validly (each field still shows its own error once left).
  const currentPageFieldIds = useMemo(
    () => (isPaginated ? fieldsToRender.map((f) => f.id) : null),
    [isPaginated, fieldsToRender],
  );
  const { isPageValid } = useFormCompletion(schema, watchedValues, currentPageFieldIds);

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
      // entirely, not just skipped in the UI — EXCEPT a hidden "alternate
      // contact" field (e.g. Recruiting Contact Name/Email/Phone, hidden
      // because its own "is it the same as billing/AO contact?" trigger
      // was answered Yes), which submits the already-known billing/AO
      // contact value instead (2026-10-26) — see
      // resolveHiddenAlternateContactValue's own doc comment. Every other
      // kind of hidden field is unaffected.
      const representative = { ...g.field, id: g.key };
      let value: unknown;
      if (isFieldVisible(representative, renderFields, values)) {
        value = values[g.key];
      } else {
        const trigger = representative.dependsOnFieldId
          ? renderFields.find((f) => f.id === representative.dependsOnFieldId)
          : undefined;
        const fallback = resolveHiddenAlternateContactValue(
          representative,
          trigger,
          trigger ? values[trigger.id] : undefined,
          autofillSource,
        );
        if (fallback === undefined) continue;
        value = fallback;
      }
      for (const member of g.members) {
        responsesByProduct.get(member.productId)![member.field.id] = value;
      }
    }
    return results.map((r) => ({
      productId: r.productId,
      responses: responsesByProduct.get(r.productId)!,
    }));
  };

  // Mirrors every live change (debounced) into the wizard's own local
  // crash/tab-close recovery snapshot — see CompanyStep.tsx's identical
  // effect for the full rationale. Reuses `watchedValues` (already computed
  // above for field-visibility) rather than a second `useWatch` call.
  useEffect(() => {
    if (!onLiveChange || results.length === 0) return;
    const timeout = window.setTimeout(() => {
      onLiveChange(toFormResponses(watchedValues));
    }, 400);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedValues]);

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

  // Validates only the CURRENT page's fields (react-hook-form's `trigger`
  // scoped to their ids) — an unfilled required field on this page gets its
  // error message shown right under it (DynamicField already reads
  // `errors[field.id]`), and advancing is blocked until it's fixed. Fields
  // on other pages are left alone, matching the per-page validity
  // `useFormPagination` already computes. A blocked Next used to fail
  // completely silently — on a page with several fields, the one red error
  // message can easily sit scrolled out of view, so it just looked like the
  // button did nothing. A toast plus scrolling to the first offending field
  // makes the block visible regardless of scroll position.
  const handleNextPage = async () => {
    if (!currentPage || isNavigating) return;
    setIsNavigating(true);
    try {
      // Only the fields actually visible on this page — currentPage.fields
      // now includes conditionally-hidden ones too (pages are built from
      // the unfiltered field list), and there's nothing to fill in on a
      // field the admin can't even see.
      const visibleIds = currentPage.fields
        .filter((f) => isFieldVisible(f, renderFields, watchedValues))
        .map((f) => f.id);
      const valid = await trigger(visibleIds);
      if (!valid) {
        dispatch(
          toastPushed({
            variant: 'destructive',
            message: 'Please fill in the required fields on this page before continuing.',
          }),
        );
        const firstInvalidId = currentPage.fields.find((f) => errors[f.id])?.id;
        if (firstInvalidId) {
          document.getElementById(`df-${firstInvalidId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }
      goNext();
    } finally {
      setIsNavigating(false);
    }
  };

  // Next and Submit occupy the exact same footer position and swap the
  // instant the last page is reached — a fast double-click aimed at "Next"
  // can otherwise land on the just-swapped-in Submit button before the new
  // page is even seen, submitting the form early. Briefly disabling every
  // footer nav button right after any page change closes that window.
  const [isNavigating, setIsNavigating] = useState(false);
  const [navCooldown, setNavCooldown] = useState(false);
  useEffect(() => {
    // Every page opens at its top — the field area and every box around it
    // (an earlier jump-to-missing-field scrollIntoView can shift those too),
    // again after paint so nothing late pushes it back down.
    resetScrollChain(scrollRef.current);
    const frame = requestAnimationFrame(() => resetScrollChain(scrollRef.current));
    setNavCooldown(true);
    const timer = setTimeout(() => setNavCooldown(false), 400);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [currentIndex]);

  // Staff fill this in for the client — Image upload fields upload with
  // the session token (form-builder-field-enhancements fbe.AC6).
  const imageUploader = useStaffFormImageUploader();

  return (
    <FormImageUploadContext.Provider value={imageUploader}>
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
          <form
            onSubmit={handleFormSubmit}
            // Standard HTML forms behavior, not a React bug: once a
            // type="submit" button exists anywhere in this form (the last
            // page's footer), pressing Enter in ANY single-line text input
            // fires that button natively — no click, no double-click race,
            // just typing and hitting Enter out of habit. That's exactly what
            // was reported as "submit fires on its own while filling up the
            // form" on the last page. Textarea (a real newline is expected)
            // and an actually-focused button (genuine keyboard activation,
            // e.g. tabbing to Submit and pressing Enter) are left alone —
            // every other input just gets Enter swallowed.
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const tag = (e.target as HTMLElement).tagName;
              if (tag === 'TEXTAREA' || tag === 'BUTTON') return;
              e.preventDefault();
            }}
            className="flex min-h-0 flex-1 flex-col gap-6"
          >
            {isPaginated && (
              <FormPageProgressBar
                pages={pages!}
                currentIndex={currentIndex}
                furthestIndex={furthestIndex}
                progressPct={progressPct}
                onPageClick={goToPage}
              />
            )}
            {/* Back/Save Draft/Submit below stays fixed — this region takes
                whatever space is left in the wizard's viewport and scrolls
                internally only if its own content doesn't fit. */}
            <div
              ref={scrollRef}
              className={cn(
                'min-h-0 flex-1 space-y-6 overflow-y-auto rounded-md px-1 py-1',
                winningTemplate?.borderWidth === 'thin' && 'border',
                winningTemplate?.borderWidth === 'medium' && 'border-2',
                winningTemplate?.borderWidth === 'hard' && 'border-4',
              )}
              style={{
                flex: winningTemplate?.heightPx ? '0 0 auto' : undefined,
                height: winningTemplate?.heightPx ?? undefined,
                maxWidth: winningTemplate?.widthPx ?? undefined,
                margin: winningTemplate?.widthPx ? '0 auto' : undefined,
                backgroundColor: winningTemplate?.backgroundColor ?? undefined,
              }}
            >
            {results.filter((r) => r.error).map((r) => (
              <div key={r.productId} className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Failed to load the form template for one of the selected products. It will be submitted with no answers.
              </div>
            ))}

            {fieldsToRender.length > 0 ? (
              <div className="space-y-4">
                {groupFieldsIntoRows(fieldsToRender).map((row, rowIdx) => (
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

            {/* No Back button to a PREVIOUS WIZARD STEP here — Forms always
                immediately follows Payment, and once Forms is reached Payment
                is locked (see OnboardingWizardPage's `goToStep`, 2026-09-21).
                The Back button below (only shown past page 1 of a paginated
                form) only ever moves between this step's own pages — it never
                reaches Payment. */}
            <div className="flex shrink-0 items-center justify-between pt-2">
              <div>
                {isPaginated && currentIndex > 0 && (
                  <Button type="button" variant="outline" onClick={goBack}>
                    Back
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={isSubmitting || !isFormValid} onClick={handleSaveDraft}>
                  Save Draft
                </Button>
                {isPaginated && !isLastPage ? (
                  // Distinct `key`s (footer-next/footer-submit) are
                  // load-bearing, not cosmetic — see the identical comment in
                  // externalRegistration/steps/ProductInfoStep.tsx (this
                  // file's counterpart, fixed alongside it 2026-09-23) for the
                  // full mechanism: without them, React reuses the same
                  // <button> DOM node across this swap and mutates its `type`
                  // button→submit in place, which can let a single "Next"
                  // click that lands on the last page submit the form
                  // natively instead of just advancing to it.
                  <Button
                    key="footer-next"
                    type="button"
                    disabled={isSubmitting || isNavigating || navCooldown || !isPageValid}
                    onClick={handleNextPage}
                  >
                    Next
                  </Button>
                ) : (
                  <Button key="footer-submit" type="submit" disabled={isSubmitting || !isFormValid || navCooldown}>
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {isSubmitting ? 'Activating…' : 'Submit & activate'}
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </FormImageUploadContext.Provider>
  );
}
