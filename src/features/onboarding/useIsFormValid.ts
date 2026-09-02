import { useWatch, type Control, type FieldValues } from 'react-hook-form';
import type { z } from 'zod';

/**
 * Whether the current (live, unsubmitted) form values pass `schema` — for
 * disabling a step's Next/Submit button before the form has been touched.
 *
 * Deliberately independent of react-hook-form's own `formState.isValid`:
 * that flag only updates in response to validation-triggering events (an
 * onChange/onBlur per the form's `mode`), so on a freshly-mounted form with
 * empty required fields it reads `true` until the user interacts with
 * something — which would leave a Next button wrongly enabled from the
 * start. Watching every field and re-running the schema directly gives a
 * correct answer from the very first render, and never forces inline error
 * messages to show before the admin has touched anything (that timing is
 * still whatever the caller's `mode`/`handleSubmit` already does).
 */
export function useIsFormValid<T extends FieldValues>(control: Control<T>, schema: z.ZodTypeAny): boolean {
  const values = useWatch({ control });
  return schema.safeParse(values).success;
}
