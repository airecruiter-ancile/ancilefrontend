import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import {
  buildDynamicFormSchema,
  DynamicField,
  dynamicFieldDefault,
  isFieldVisible,
} from '@/features/formBuilder/dynamicFields';
import { mergeFieldsAcrossProducts } from '@/features/formBuilder/fieldDedup';
import { publicFormImageUploader } from '@/features/formBuilder/formImageUploaders';
import { FormImageUploadContext } from '@/features/formBuilder/formImages';
import { FormPageProgressBar } from '@/features/formBuilder/FormPageProgressBar';
import { colSpanClass, groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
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

import { useGetExternalFormTemplatesByProductsQuery } from '../api';
import { CollapsibleDescription } from '../CollapsibleDescription';
import type { ExternalBillingFormInput, ExternalCompanyFormInput } from '../schemas';

/** Stable fallback for `useWatch` before any field has registered — a fresh
 * `{}` literal every render would defeat memoizing anything keyed on it. */
const EMPTY_WATCHED_VALUES: Record<string, unknown> = {};

interface ProductInfoStepProps {
  backendProductIds: string[];
  /** Already-collected registration data — a tagged field (e.g.
   * `CONTACT_EMAIL`) auto-fills from these instead of starting blank. See
   * `formBuilder/requirementAutofill.ts`. */
  company?: ExternalCompanyFormInput;
  billing?: ExternalBillingFormInput;
  onSubmit: (formResponses: { productId: string; responses: Record<string, unknown> }[]) => Promise<void>;
  /** Omitted by the client-resume flow, which isn't a wizard — there's no
   * previous step to go back to there. */
  onBack?: () => void;
}

/**
 * One package can bundle several products, but only ONE product's form is
 * ever shown here — the first product (in `backendProductIds`/package
 * order) that has a published onboarding form, with the rest skipped
 * entirely. Previously this rendered every bundled product's fields
 * stacked together (via `mergeFieldsAcrossProducts` — see fieldDedup.ts);
 * that function itself still supports multi-product merging and is left
 * unchanged, but is now only ever given the single winning product's
 * result, never the full list. If no bundled product has a form, the
 * existing "No form found" empty state below covers it unchanged.
 */
export function ProductInfoStep({ backendProductIds, company, billing, onSubmit, onBack }: ProductInfoStepProps) {
  const dispatch = useAppDispatch();
  const { data: results = [], isLoading } = useGetExternalFormTemplatesByProductsQuery(backendProductIds);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
  // The form's own box — scrolls by itself when the template has a fixed
  // height (Form Builder's height setting).
  const fieldsBoxRef = useRef<HTMLDivElement>(null);

  // The first product (in package order — `results` is built from
  // `backendProductIds` in that same order, see api.ts) that has a
  // published form wins outright; every other bundled product is ignored,
  // not merged in. `winningResult` is undefined only when no product in
  // the package has a form at all.
  const winningResult = results.find((r) => r.template);
  const winningTemplate = winningResult?.template ?? null;
  const winningResults = useMemo(() => (winningResult ? [winningResult] : []), [winningResult]);

  const groups = useMemo(() => mergeFieldsAcrossProducts(winningResults), [winningResults]);
  const renderFields = useMemo(() => groups.map((g) => ({ ...g.field, id: g.key })), [groups]);

  const schema = useMemo(() => buildDynamicFormSchema(renderFields), [renderFields]);
  const autofillSource: AutofillSource = useMemo(
    () => ({
      contactName: company?.contactName,
      contactEmail: company?.contactEmail,
      contactPhone: company?.contactPhone,
      clientName: company?.clientName,
      clientEmail: company?.clientEmail,
      // `name` is deliberately left undefined for an 'existing'-mode company
      // (only companyId is ever submitted there — see CompanyDetailsStep.tsx's
      // own company-match effect) — `companyDisplayName` is what the visible
      // box actually showed either way, so a COMPANY_NAME-tagged form field
      // autofills correctly regardless of mode.
      companyName: company?.companyDisplayName ?? company?.name,
      billingEmail: billing?.billingEmail,
    }),
    [company, billing],
  );
  const defaultValues = useMemo(
    () => Object.fromEntries(renderFields.map((f) => [f.id, dynamicFieldDefault(f, autofillSource)])),
    [renderFields, autofillSource],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    trigger,
    getFieldState,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
    // A field's error appears once the registrant leaves it (or on
    // Next/Submit), then updates as they type — so a fixed field's error
    // clears right away instead of lingering until the next blur.
    mode: 'onTouched',
  });

  // Conditional visibility ("show this field only when…") — mirrors
  // ProductFormStep.tsx's identical wiring exactly (see its comments).
  const watchedValues = (useWatch({ control }) ?? EMPTY_WATCHED_VALUES) as Record<string, unknown>;
  // A field hidden by its condition is emptied (value and error) — nothing
  // typed while it was shown lingers unseen.
  useClearHiddenFields(renderFields, watchedValues, setValue, clearErrors);

  // Mirrors ProductFormStep.tsx's identical pagination wiring — see its
  // comments. `null` when no Heading/Sub heading field was marked as a page
  // break, which renders exactly as before this feature. Built from the
  // FULL field list, not a visibility-filtered one — a page's own existence
  // must never depend on a live, in-progress field value (the breadcrumb
  // below lists every page up front and never shrinks). Visibility still
  // hides individual fields WITHIN a page, just not whole pages — see
  // `fieldsToRender` below.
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
  // in validly, Submit until the whole form is (each field still shows its
  // own error once left, so it's clear what's missing).
  const currentPageFieldIds = useMemo(
    () => (isPaginated ? fieldsToRender.map((f) => f.id) : null),
    [isPaginated, fieldsToRender],
  );
  const { isFormValid, isPageValid } = useFormCompletion(schema, watchedValues, currentPageFieldIds);

  useEffect(() => {
    reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  // A field to bring into view once the page it's on has rendered (a Submit
  // blocked by a field on an earlier page switches to that page first).
  const pendingScrollIdRef = useRef<string | null>(null);
  const scrollToField = (fieldId: string) =>
    document.getElementById(`df-${fieldId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const handleFormSubmit = handleSubmit(async (values) => {
    const responsesByProduct = new Map<string, Record<string, unknown>>(
      winningResults.map((r) => [r.productId, {}]),
    );
    for (const g of groups) {
      if (getFieldKind(g.field.type) === 'display') {
        continue;
      }
      const representative = { ...g.field, id: g.key };
      const typedValues = values as Record<string, unknown>;
      let value: unknown;
      if (isFieldVisible(representative, renderFields, typedValues)) {
        value = typedValues[g.key];
      } else {
        // 2026-10-26 — a hidden "alternate contact" field (e.g. Recruiting
        // Contact Name/Email/Phone, hidden because its own "is it the same
        // as billing/AO contact?" trigger was answered Yes) submits the
        // already-known billing/AO contact value instead of being skipped
        // outright — see resolveHiddenAlternateContactValue's own doc
        // comment. Every other kind of hidden field (a genuinely unrelated
        // conditional) still submits nothing, unchanged.
        const trigger = representative.dependsOnFieldId
          ? renderFields.find((f) => f.id === representative.dependsOnFieldId)
          : undefined;
        const fallback = resolveHiddenAlternateContactValue(
          representative,
          trigger,
          trigger ? typedValues[trigger.id] : undefined,
          autofillSource,
        );
        if (fallback === undefined) continue;
        value = fallback;
      }
      for (const member of g.members) {
        responsesByProduct.get(member.productId)![member.field.id] = value;
      }
    }
    // Only the single winning product ever gets a response row — every
    // other bundled product in the package never had a form shown, so
    // there's nothing to submit for it.
    const formResponses = winningResults.map((r) => ({
      productId: r.productId,
      responses: responsesByProduct.get(r.productId)!,
    }));
    setIsSubmitting(true);
    try {
      await onSubmit(formResponses);
    } finally {
      setIsSubmitting(false);
    }
  }, (fieldErrors) => {
    // Blocked: every missing field now shows its own error under it. Bring
    // the first one into view — switching to its page when it isn't on this
    // one (e.g. a field on page 1 emptied after moving on).
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: 'Please fill in the required fields before submitting.',
      }),
    );
    const firstInvalid = renderFields.find(
      (f) => fieldErrors[f.id] && isFieldVisible(f, renderFields, watchedValues),
    );
    if (!firstInvalid) return;
    const pageIndex = pages ? pages.findIndex((p) => p.fields.some((f) => f.id === firstInvalid.id)) : -1;
    if (isPaginated && pageIndex >= 0 && pageIndex !== currentIndex) {
      pendingScrollIdRef.current = firstInvalid.id;
      goToPage(pageIndex);
    } else {
      scrollToField(firstInvalid.id);
    }
  });

  // Mirrors ProductFormStep.tsx — validates only the current page's fields;
  // an unfilled required field shows its error right under it and blocks
  // advancing until fixed. A blocked Next used to fail completely silently
  // — on a page with several fields, the one red error message can easily
  // sit scrolled out of view, so it just looked like the button did
  // nothing. A toast plus scrolling to the first offending field makes the
  // block visible regardless of scroll position.
  // True when this page's visible fields are all valid; otherwise each
  // missing one shows its own error, and the first is brought into view.
  const validateCurrentPage = async (): Promise<boolean> => {
    if (!currentPage) return true;
    // Only the fields actually visible on this page — currentPage.fields
    // includes conditionally-hidden ones too (pages are built from the
    // unfiltered field list), and there's nothing to fill in on a field the
    // registrant can't even see.
    const visibleIds = currentPage.fields
      .filter((f) => isFieldVisible(f, renderFields, watchedValues))
      .map((f) => f.id);
    if (await trigger(visibleIds)) return true;
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: 'Please fill in the required fields on this page before continuing.',
      }),
    );
    // Read after trigger() — the render's `errors` is from before it ran.
    const firstInvalidId = visibleIds.find((id) => getFieldState(id).invalid);
    if (firstInvalidId) scrollToField(firstInvalidId);
    return false;
  };

  const handleNextPage = async () => {
    if (!currentPage || isNavigating) return;
    setIsNavigating(true);
    try {
      if (await validateCurrentPage()) goNext();
    } finally {
      setIsNavigating(false);
    }
  };

  // The progress bar can jump back freely, but jumping forward (to a page
  // already visited) passes through the same check as Next.
  const handlePageClick = async (index: number) => {
    if (isNavigating) return;
    if (index <= currentIndex) {
      goToPage(index);
      return;
    }
    setIsNavigating(true);
    try {
      if (await validateCurrentPage()) goToPage(index);
    } finally {
      setIsNavigating(false);
    }
  };

  // Next and Submit occupy the exact same footer position and swap the
  // instant the last page is reached — a fast double-click aimed at "Next"
  // can otherwise land on the just-swapped-in Submit button before the new
  // page is even seen, submitting the form (and completing registration)
  // before the Agreement/signature fields were ever filled in. Briefly
  // disabling every footer nav button right after any page change closes
  // that window.
  const [isNavigating, setIsNavigating] = useState(false);
  const [navCooldown, setNavCooldown] = useState(false);
  useEffect(() => {
    // Every page opens at its top. Not just the field area: a form with a
    // fixed height (Form Builder) scrolls inside its own box, and an earlier
    // "jump to the missing field" scrollIntoView also shifts the outer card/
    // page boxes, which have no scrollbar to undo it — the emailed resume
    // link's page in particular. Reset the whole chain, again after paint so
    // nothing late (layout, focus) pushes it back down.
    resetScrollChain(fieldsBoxRef.current, scrollRef.current);
    const frame = requestAnimationFrame(() => {
      resetScrollChain(fieldsBoxRef.current, scrollRef.current);
      // A blocked Submit that switched pages: now show its missing field.
      const pendingId = pendingScrollIdRef.current;
      pendingScrollIdRef.current = null;
      if (pendingId) scrollToField(pendingId);
    });
    setNavCooldown(true);
    const timer = setTimeout(() => setNavCooldown(false), 400);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [currentIndex]);

  return (
    // `h-full min-h-0 flex-col` — mirrors the other steps' own fix: the
    // header stays fixed, and the form (below) manages its own internal
    // fixed-footer/scrollable-fields split — the dynamic field list is the
    // part most likely to grow long depending on the selected products.
    // Image upload fields here use the public, published-forms-only route.
    <FormImageUploadContext.Provider value={publicFormImageUploader}>
      <div className="flex h-full min-h-0 flex-col gap-4 sm:gap-5">
        <div className="shrink-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Other info</p>
          <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Additional information</h2>
          <CollapsibleDescription>
            Please complete the product-specific onboarding information below. These questions are configured by Ancile
            based on your selected products.
          </CollapsibleDescription>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading form…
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
            className="flex min-h-0 flex-1 flex-col gap-4 sm:gap-5"
          >
            {isPaginated && (
              <div className="shrink-0">
                <FormPageProgressBar
                  pages={pages!}
                  currentIndex={currentIndex}
                  furthestIndex={furthestIndex}
                  progressPct={progressPct}
                  onPageClick={(index) => void handlePageClick(index)}
                />
              </div>
            )}

            {/* `px-1` — without it a field's own focus ring gets clipped by
                this scroll container's edge, since `overflow-y-auto` forces
                `overflow-x` to `auto` too per the CSS spec. Same fix already
                applied to the internal onboarding wizard's own step
                components (CompanyStep.tsx et al.). */}
            <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 py-1 sm:space-y-5">
            {/* Only surfaced when every bundled product's form-template fetch
                failed outright (so we can't tell whether any of them actually
                has a form) — a product that fetched fine but simply has no
                form is the normal, silent "fall through to the next product"
                case, not an error. A product that errored but wasn't going to
                win anyway (a later one already has a real form) is correctly
                never shown here at all. */}
            {!winningResult && results.length > 0 && results.every((r) => r.error) ? (
              <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Failed to load the onboarding form for this package. It will be submitted with no answers.
              </div>
            ) : null}

            {renderFields.length > 0 ? (
              <div
                ref={fieldsBoxRef}
                className={cn(
                  'space-y-4 rounded-md',
                  winningTemplate?.borderWidth === 'thin' && 'border p-3',
                  winningTemplate?.borderWidth === 'medium' && 'border-2 p-3',
                  winningTemplate?.borderWidth === 'hard' && 'border-4 p-3',
                )}
                style={{
                  maxWidth: winningTemplate?.widthPx ?? undefined,
                  margin: winningTemplate?.widthPx ? '0 auto' : undefined,
                  height: winningTemplate?.heightPx ?? undefined,
                  overflowY: winningTemplate?.heightPx ? 'auto' : undefined,
                  backgroundColor: winningTemplate?.backgroundColor ?? undefined,
                  color: winningTemplate?.backgroundColor ? 'hsl(222, 47%, 11%)' : undefined,
                  ...(winningTemplate?.backgroundColor
                    ? ({ '--foreground': '222 47% 11%', '--muted-foreground': '215 16% 47%' } as React.CSSProperties)
                    : null),
                }}
              >
                {groupFieldsIntoRows(fieldsToRender).map((row, rowIdx) => (
                  <div key={row.map((f) => f.id).join('-') || rowIdx} className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    {row.map((field) => (
                      <div key={field.id} className={colSpanClass(field.colSpan)}>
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
            ) : !isLoading ? (
              // 2026-09-29 — the winning package (see getWinningPackageSelection
              // in ExternalRegistrationPage.tsx) has no product with a published
              // onboarding form — rather than a blank step with nothing to
              // explain why, say so plainly; Submit & activate below still
              // works, it just submits nothing.
              <AppAlert
                variant="info"
                description="No form found for this selected package."
              />
            ) : null}
            </div>

            <div className="flex shrink-0 justify-between pt-2">
              {/* At page 1 (or unpaginated), Back leaves this step entirely
                  (the wizard's own onBack, if any). Past page 1, Back moves to
                  the previous page of this same form instead. */}
              {isPaginated && currentIndex > 0 ? (
                <Button type="button" variant="outline" onClick={goBack}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
              ) : onBack ? (
                <Button type="button" variant="outline" onClick={onBack}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
              ) : (
                <span />
              )}
              {isPaginated && !isLastPage ? (
                // Distinct `key`s (footer-next/footer-submit) are load-bearing,
                // not cosmetic: without them React reuses the SAME <button> DOM
                // node across this swap and just mutates its `type` attribute
                // button→submit in place. Confirmed live (2026-09-23): a single
                // click on "Next" that lands on the last page can have that
                // mutation land while the browser is still resolving that same
                // click's default action, so the click — dispatched against a
                // type="button" element — ends up submitting the form anyway,
                // skipping the last page's own fields (including Agreement)
                // entirely. Distinct keys force a real unmount/remount instead
                // of an in-place mutation, so the Submit button is a fresh DOM
                // node the original click was never dispatched against.
                <Button
                  key="footer-next"
                  type="button"
                  disabled={isSubmitting || isNavigating || navCooldown || !isPageValid}
                  onClick={handleNextPage}
                >
                  Next
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                // Disabled until the whole form is valid (handleFormSubmit's
                // onInvalid stays as a safety net).
                <Button
                  key="footer-submit"
                  type="submit"
                  disabled={isSubmitting || navCooldown || !isFormValid}
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Submit &amp; activate
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </FormImageUploadContext.Provider>
  );
}
