import { z } from 'zod';

import { digitsFromMasked, MAX_PHONE_DIGITS as MASKED_PHONE_NATIONAL_DIGITS } from './phoneMask';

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

/**
 * Required variant for the masked `PhoneInput` component specifically
 * (lib/phoneMask.ts + components/ui/phone-input.tsx) — NOT a tightened
 * version of `requiredPhoneSchema` above, which stays intentionally loose
 * to match the backend's own `IsPhoneNumber` validator (7-14 digits, no
 * country-specific rule, since BM has no fixed set of client countries).
 *
 * `PhoneInput` always displays a literal `+1` prefix regardless of how many
 * digits the user has actually typed, and `isValidPhone` above counts every
 * digit character in the raw string — including that `+1`'s own `1`. That
 * off-by-one let an incomplete number through: "+1 (899) 999" has only 6
 * real national digits typed, but counts as 7 total once the mask's `1` is
 * included, which cleared the old `>= 7` threshold (2026-10-29 bug, found
 * live — the "Next" button stayed enabled on a visibly incomplete number).
 *
 * `digitsFromMasked` strips the `+1` prefix the same way `PhoneInput`
 * itself does before counting, so this requires the field to actually be
 * complete per its own mask (10 national digits) — not a generic 7+
 * threshold that happens to undercount a masked value's "free" digit.
 */
export const requiredMaskedPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required.')
  .refine((v) => digitsFromMasked(v).length === MASKED_PHONE_NATIONAL_DIGITS, {
    message: PHONE_INVALID_MESSAGE,
  });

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

/**
 * Normalizes a human-entered proper-noun field (Product/Client/Company/
 * Staff/Role/Category/Plan/Feature name, etc.) as the user types/submits:
 * trims leading/trailing whitespace, collapses runs of internal whitespace
 * to a single space, then title-cases each word ("test product  11111" ->
 * "Test Product 11111", "JOHN SMITH" -> "John Smith"). Mirrors the backend's
 * `normalizeDisplayName`/`TransformDisplayName` (ancilebackend/src/shared/
 * normalize-display-name.ts) exactly — same word-by-word
 * lowercase-then-capitalize rule — so a value saved from this form reads
 * identically wherever it's later displayed, and the backend's own
 * normalization on write is just defense-in-depth, not a surprise reformat.
 *
 * NOT for: emails, URLs, UUIDs/codes, kebab/SCREAMING_SNAKE machine
 * identifiers, currency/country codes, domains, or free-text paragraphs
 * (description fields) — anywhere case or internal spacing is semantically
 * meaningful, not just a human typing a name inconsistently.
 */
export function normalizeDisplayName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word))
    .join(' ');
}

/** Required display-name field with normalizeDisplayName applied on submit — use for Product/Client/Company/Staff/Role/Category/Plan/Feature name inputs. `minLength` lets callers keep their own length floor (e.g. staff full name's 2-character minimum); the message defaults to a generic one, pass your own to match the field. */
export function displayNameSchema(
  message = 'This field is required.',
  minLength = 1,
) {
  return z
    .string()
    .transform(normalizeDisplayName)
    .refine((v) => v.length >= minLength, { message });
}
