/**
 * Format-as-you-type mask for the phone fields across the internal wizard
 * and external registration (both already showed `+1 (555) 000-0000` as a
 * placeholder, but accepted raw unmasked digits, and a single garbage digit
 * with no cap) — `optionalPhoneSchema` (lib/validation.ts) stays the real
 * validation, this just shapes what the input displays as the admin/client
 * types.
 *
 * Hard-capped at 10 national digits (US/Canada) — once 10 digits are
 * entered, `formatPhoneNumber` ignores anything further, so the field can
 * never grow past `+1 (555) 123-4567`.
 */
export const MAX_PHONE_DIGITS = 10;

export function formatPhoneNumber(rawDigits: string): string {
  const national = rawDigits.replace(/\D/g, '').slice(0, MAX_PHONE_DIGITS);
  if (national.length === 0) return '';

  const area = national.slice(0, 3);
  const prefix = national.slice(3, 6);
  const line = national.slice(6, 10);

  let out = '+1';
  if (area) out += ` (${area}`;
  if (area.length === 3) out += ')';
  if (prefix) out += ` ${prefix}`;
  if (line) out += `-${line}`;
  return out;
}

/** Extracts just the national digits typed so far out of a masked string
 * (`+1 (555) 123-4567` → `5551234567`) — the inverse of `formatPhoneNumber`,
 * used to recover "what digits does the user actually have" from the
 * field's current display value.
 *
 * Strips the literal "+1" prefix FIRST, before stripping non-digit
 * characters — the "1" in "+1" is itself a digit character, so a plain
 * `\D`-strip can't tell it apart from a real typed digit and silently
 * prepends a phantom "1" to every number (e.g. "+1 (89" → "189" instead of
 * "89"). */
/** A phone number as stored (`+1 (555) 123-4567`, `+15551234567`,
 * `15551234567`, `5551234567` …) in the field's masked format, to prefill
 * a phone input; empty when there is none. */
export function maskStoredPhone(stored: string | null | undefined): string {
  let digits = (stored ?? '').replace(/\D/g, '');
  if (digits.length === MAX_PHONE_DIGITS + 1 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  return formatPhoneNumber(digits);
}

export function digitsFromMasked(masked: string): string {
  const withoutPrefix = masked.startsWith('+1') ? masked.slice(2) : masked;
  return withoutPrefix.replace(/\D/g, '').slice(0, MAX_PHONE_DIGITS);
}
