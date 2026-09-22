import { useEffect, useMemo, useState } from 'react';
import type { Control, FieldValues } from 'react-hook-form';
import { z } from 'zod';

import { buildDynamicFormSchema } from '@/features/formBuilder/dynamicFields';
import type { FormPage } from '@/features/formBuilder/pageFlow';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';

const EMPTY_SCHEMA = z.object({});

export interface FormPaginationState {
  isPaginated: boolean;
  pages: FormPage[];
  currentIndex: number;
  /** The furthest page index reached so far — a page at or before this
   * index is clickable in the progress bar (WizardStepper's own "click a
   * completed step" rule). */
  furthestIndex: number;
  currentPage: FormPage | null;
  /** Whether the CURRENT page's own required fields are valid — gates Next,
   * independent of the whole-form validity that still gates the real
   * Submit/Save Draft buttons. */
  canGoNext: boolean;
  isLastPage: boolean;
  /** (currentIndex + 1) / totalPages, as a 0-100 percentage — 1 of 3 pages
   * shows 33%, the last page shows 100%. 100 when not paginated. */
  progressPct: number;
  goNext: () => void;
  goBack: () => void;
  /** Jumps to an already-visited page (index <= the furthest one reached) —
   * mirrors WizardStepper's "click a completed step" rule. No-op otherwise. */
  goToPage: (index: number) => void;
}

/**
 * Drives page-by-page navigation over a set of `FormPage`s built by
 * `buildFormPages` (`pageFlow.ts`), sharing the one whole-form
 * `react-hook-form` `control` the caller already has — pagination only
 * changes what's rendered and when "Next" is enabled, never how values are
 * collected or submitted.
 */
export function useFormPagination<T extends FieldValues>(
  pages: FormPage[] | null,
  control: Control<T>,
): FormPaginationState {
  const effectivePages = pages ?? [];
  const isPaginated = effectivePages.length > 1;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [furthestIndex, setFurthestIndex] = useState(0);

  // A field's visibility can change live (a conditional field's trigger was
  // toggled), which can shrink the page list — clamp both indices so
  // neither ever points past the end.
  useEffect(() => {
    if (effectivePages.length === 0) return;
    setCurrentIndex((i) => Math.min(i, effectivePages.length - 1));
    setFurthestIndex((f) => Math.min(f, effectivePages.length - 1));
  }, [effectivePages.length]);

  const currentPage = isPaginated ? (effectivePages[currentIndex] ?? null) : null;
  const pageSchema = useMemo(
    () => (currentPage ? buildDynamicFormSchema(currentPage.fields) : EMPTY_SCHEMA),
    [currentPage],
  );
  const isCurrentPageValid = useIsFormValid(control, pageSchema);

  const goNext = () => {
    if (!isPaginated) return;
    setCurrentIndex((i) => {
      const next = Math.min(i + 1, effectivePages.length - 1);
      setFurthestIndex((f) => Math.max(f, next));
      return next;
    });
  };
  const goBack = () => setCurrentIndex((i) => Math.max(0, i - 1));
  const goToPage = (index: number) => {
    if (index >= 0 && index <= furthestIndex && index < effectivePages.length) {
      setCurrentIndex(index);
    }
  };

  return {
    isPaginated,
    pages: effectivePages,
    currentIndex,
    furthestIndex,
    currentPage,
    canGoNext: !isPaginated || isCurrentPageValid,
    isLastPage: !isPaginated || currentIndex === effectivePages.length - 1,
    progressPct: isPaginated
      ? Math.round(((currentIndex + 1) / effectivePages.length) * 100)
      : 100,
    goNext,
    goBack,
    goToPage,
  };
}
