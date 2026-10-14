import { z } from 'zod';

/**
 * Loose international phone format — optional leading `+`, 7-20 characters
 * of digits/spaces/dashes/parentheses/dots. Deliberately permissive (no
 * country-specific length/prefix rules) since BM has no fixed set of
 * client countries.
 */
export const PHONE_REGEX = /^\+?[0-9()\-.\s]{7,20}$/;
export const PHONE_INVALID_MESSAGE = 'Enter a valid phone number.';

/** Shared by every optional phone field (internal wizard + external registration) so the format rule can't drift between the two. */
export const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || PHONE_REGEX.test(v), { message: PHONE_INVALID_MESSAGE });

/** Required variant — same format rule as `optionalPhoneSchema`, just without the empty-value escape hatch. */
export const requiredPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required.')
  .refine((v) => PHONE_REGEX.test(v), { message: PHONE_INVALID_MESSAGE });

export const ADDRESS_MAX_LENGTH = 100;
export const addressMaxLengthMessage = `Address must be at most ${ADDRESS_MAX_LENGTH} characters.`;

/** Shared by every optional email field where the entity itself (e.g. a Client) may not always have one on file, distinct from a required contact email. */
export const optionalEmailSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || z.string().email().safeParse(v).success, {
    message: 'Enter a valid email address.',
  });
