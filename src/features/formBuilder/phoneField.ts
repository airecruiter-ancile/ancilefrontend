import type { FormField } from '@/types/domain';

/** Phone fields' Country code choices (form-builder-field-enhancements.spec.md fbe.AC4). */
export const COUNTRY_CODES: { code: string; label: string }[] = [
  { code: '+1', label: 'United States / Canada' },
  { code: '+91', label: 'India' },
  { code: '+44', label: 'United Kingdom' },
  { code: '+61', label: 'Australia' },
  { code: '+64', label: 'New Zealand' },
  { code: '+52', label: 'Mexico' },
  { code: '+55', label: 'Brazil' },
  { code: '+971', label: 'United Arab Emirates' },
  { code: '+966', label: 'Saudi Arabia' },
  { code: '+974', label: 'Qatar' },
  { code: '+65', label: 'Singapore' },
  { code: '+60', label: 'Malaysia' },
  { code: '+63', label: 'Philippines' },
  { code: '+977', label: 'Nepal' },
  { code: '+880', label: 'Bangladesh' },
  { code: '+94', label: 'Sri Lanka' },
  { code: '+92', label: 'Pakistan' },
  { code: '+49', label: 'Germany' },
  { code: '+33', label: 'France' },
  { code: '+39', label: 'Italy' },
  { code: '+34', label: 'Spain' },
  { code: '+31', label: 'Netherlands' },
  { code: '+353', label: 'Ireland' },
  { code: '+48', label: 'Poland' },
  { code: '+81', label: 'Japan' },
  { code: '+82', label: 'South Korea' },
  { code: '+86', label: 'China' },
  { code: '+27', label: 'South Africa' },
  { code: '+234', label: 'Nigeria' },
];

/**
 * The Country code picker's search. Digits (ignoring `+`, spaces, brackets and
 * dashes) match codes that start with them ("91", "+9"); anything else matches
 * country names containing it, case-insensitive, names with a word starting
 * with it first ("states", "canada" → +1). An empty query gives every code.
 */
export function searchCountryCodes(query: string): { code: string; label: string }[] {
  const text = query.trim();
  if (text === '') return COUNTRY_CODES;
  const digits = text.replace(/[+\s()-]/g, '');
  if (digits === '') return COUNTRY_CODES;
  if (/^\d+$/.test(digits)) {
    return COUNTRY_CODES.filter((c) => c.code.slice(1).startsWith(digits));
  }
  const needle = text.toLowerCase();
  const matches = COUNTRY_CODES.filter((c) => c.label.toLowerCase().includes(needle));
  const startsWord = (label: string) =>
    label.toLowerCase().split(/[^a-z]+/).some((word) => word.startsWith(needle));
  return [...matches.filter((c) => startsWord(c.label)), ...matches.filter((c) => !startsWord(c.label))];
}

/** With no Min/Max digits configured, any number of 7–15 digits is accepted. */
const DEFAULT_MIN_DIGITS = 7;
const DEFAULT_MAX_DIGITS = 15;

/**
 * The number part of a saved phone answer — what the respondent typed, without
 * the field's country code prefix. A value that doesn't start with the code
 * (saved before the field had one, or autofilled) is returned unchanged.
 */
export function splitPhoneValue(value: string, countryCode?: string | null): string {
  if (!countryCode || !value.startsWith(countryCode)) return value;
  return value.slice(countryCode.length).trimStart();
}

/** The saved answer: "<code> <number>", just the number without a code, '' when empty. */
export function joinPhoneValue(national: string, countryCode?: string | null): string {
  if (national.trim() === '') return '';
  return countryCode ? `${countryCode} ${national}` : national;
}

/** Digits in the number part only — spaces, dashes, brackets and + are ignored. */
export function phoneDigitCount(value: string, countryCode?: string | null): number {
  return splitPhoneValue(value, countryCode).replace(/\D/g, '').length;
}

export function phoneDigitBounds(f: Pick<FormField, 'minLength' | 'maxLength'>): {
  min: number;
  max: number;
} {
  return { min: f.minLength ?? DEFAULT_MIN_DIGITS, max: f.maxLength ?? DEFAULT_MAX_DIGITS };
}

/** The validation message for a phone number outside its digit bounds. */
export function phoneDigitMessage(f: Pick<FormField, 'label' | 'minLength' | 'maxLength'>): string {
  const { minLength: min, maxLength: max, label } = f;
  if (min != null && max != null) {
    return min === max
      ? `${label} must have ${min} digits.`
      : `${label} must have between ${min} and ${max} digits.`;
  }
  if (min != null) return `${label} must have at least ${min} digits.`;
  if (max != null) return `${label} must have at most ${max} digits.`;
  return `Enter a valid phone number for ${label}.`;
}
