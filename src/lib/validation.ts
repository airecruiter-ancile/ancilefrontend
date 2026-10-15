import { z } from 'zod';

/**
 * Loose international phone shape — optional leading `+`, digits/spaces/
 * dashes/parentheses/dots only, no country-specific prefix rules (BM has no
 * fixed set of client countries). Deliberately NOT a length check on its
 * own: counting total characters (2026-10-15 bug fix, found live) let a
 * value like "+1 (888)" — only 3 real digits — through, since formatting
 * characters padded it past a 7-character minimum. Real length validation
 * is `hasValidPhoneDigitCount` below, counting only the actual digits —
 * mirrors the backend's own `IsPhoneNumber` validator (7-14 digits, E.164's
 * real-world max) so the two can't drift apart.
 */
export const PHONE_SHAPE_REGEX = /^\+?[0-9()\-.\s]+$/;
export const PHONE_INVALID_MESSAGE = 'Enter a valid phone number.';
const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 14;

function hasValidPhoneDigitCount(value: string): boolean {
  const digitCount = (value.match(/\d/g) ?? []).length;
  return digitCount >= MIN_PHONE_DIGITS && digitCount <= MAX_PHONE_DIGITS;
}

function isValidPhone(value: string): boolean {
  return PHONE_SHAPE_REGEX.test(value) && hasValidPhoneDigitCount(value);
}

/** Shared by every optional phone field (internal wizard + external registration) so the format rule can't drift between the two. */
export const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || isValidPhone(v), { message: PHONE_INVALID_MESSAGE });

/** Required variant — same format rule as `optionalPhoneSchema`, just without the empty-value escape hatch. */
export const requiredPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required.')
  .refine(isValidPhone, { message: PHONE_INVALID_MESSAGE });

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
