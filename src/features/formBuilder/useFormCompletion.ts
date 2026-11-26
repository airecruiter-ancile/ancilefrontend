import { useMemo } from 'react';

import type { z } from 'zod';

/**
 * Live completeness of a dynamic form, from the same schema the form
 * validates with (hidden conditional fields never count): whether the whole
 * form is valid (Submit), and whether every field on the current page is
 * (Next). `pageFieldIds` are the current page's visible fields; null when
 * the form isn't paginated (the page is then the whole form).
 */
export function useFormCompletion(
  schema: z.ZodTypeAny,
  values: Record<string, unknown>,
  pageFieldIds: string[] | null,
): { isFormValid: boolean; isPageValid: boolean } {
  const invalidIds = useMemo(() => {
    const result = schema.safeParse(values);
    return new Set(
      result.success ? [] : result.error.issues.map((issue) => String(issue.path[0])),
    );
  }, [schema, values]);

  return {
    isFormValid: invalidIds.size === 0,
    isPageValid: (pageFieldIds ?? [...invalidIds]).every((id) => !invalidIds.has(id)),
  };
}
