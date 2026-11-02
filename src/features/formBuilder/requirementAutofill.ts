import { normalizeLabel } from './fieldDedup';

/**
 * Maps a `FormField.requirementCode` — or, failing that, its plain `label`
 * — to whichever already-collected wizard field should seed that field's
 * initial value on the Forms step — e.g. a field tagged `CONTACT_EMAIL`, or
 * simply labeled "Email", starts pre-filled with the contact email already
 * typed back on the Company step, instead of blank. Purely an initial
 * value: nothing here makes a field read-only, staff can freely edit an
 * auto-filled value before submitting.
 *
 * Two-tier match, most-authoritative first:
 *  1. `requirementCode` — an admin-declared tag (Form Builder's
 *     "Requirement tag" picker). `DataRequirement.code` is a freeform,
 *     unenforced string (see its own schema doc comment — no enum, no
 *     unique constraint), registered ad-hoc by whoever set up a product's
 *     features (`POST /products/features`). No canonical/checked-in code
 *     list, so this table is a best-effort convention — extend it as new
 *     conventional codes are adopted.
 *  2. Plain field `label` — so a field simply named "Company Name"/
 *     "Client Name"/"Email"/"Phone" still auto-fills with no tagging setup
 *     required. Deliberately narrow, exact normalized-label lookup only
 *     (no fuzzy/substring matching) — same reasoning and same
 *     `normalizeLabel` helper as `fieldDedup.ts`'s own synonym table, kept
 *     as a separate table here rather than reused directly: that one exists
 *     to *merge* same-meaning fields across products and conflates
 *     "name"/"contact name" with the primary contact's own name, whereas
 *     autofill must keep "Client Name" and "Contact Name" mapped to two
 *     different draft fields (`clientName` vs `contactName`). A bare
 *     "Email"/"Phone" with no more specific label (no "client"/"billing"
 *     qualifier) resolves to the *primary contact's* email/phone — the
 *     person actually being onboarded — not the client's own.
 *
 * Shared between the internal onboarding wizard (`CompanySection`/
 * `BillingSection`, `onboarding/types.ts`) and external self-registration
 * (`ExternalCompanyFormInput`/`ExternalBillingFormInput`,
 * `externalRegistration/schemas.ts`) — both use the identical field names
 * below, so one shared shape covers both flows without any conversion.
 */
export interface AutofillSource {
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  clientName?: string;
  clientEmail?: string;
  companyName?: string;
  billingEmail?: string;
}

// Deliberately does NOT include BILL_NAME (seen alongside these in the
// Form Builder) — there is no "billing contact name" field anywhere in
// either draft shape, only a billing *email*. Guessing it onto
// company/client name would silently put the wrong kind of value into a
// billing-name field, so it's left unmapped rather than mapped wrong.
const CODE_TO_SOURCE_FIELD: Record<string, keyof AutofillSource> = {
  CONTACT_NAME: 'contactName',
  CONTACT_EMAIL: 'contactEmail',
  CONTACT_PHONE: 'contactPhone',
  CLIENT_NAME: 'clientName',
  CLIENT_EMAIL: 'clientEmail',
  COMPANY_NAME: 'companyName',
  BILL_EMAIL: 'billingEmail',
  BILLING_EMAIL: 'billingEmail',
};

export function resolveAutofillValue(
  requirementCode: string | null | undefined,
  source: AutofillSource,
): string | undefined {
  if (!requirementCode) return undefined;
  const field = CODE_TO_SOURCE_FIELD[requirementCode.trim().toUpperCase()];
  return field ? source[field] : undefined;
}

/** 2026-10-12 — a field can now carry more than one Requirement tag; tries
 * each in order (same precedence as the array itself — the Form Builder's
 * tag picker), first match wins. */
export function resolveAutofillValueFromCodes(
  requirementCodes: string[] | null | undefined,
  source: AutofillSource,
): string | undefined {
  for (const code of requirementCodes ?? []) {
    const value = resolveAutofillValue(code, source);
    if (value !== undefined) return value;
  }
  return undefined;
}

// Tier-2 fallback (no Requirement tag needed). A bare "Name" (and its
// person-name variants) resolves to the primary contact — the person
// actually filling in the form, the same way a bare "Email"/"Mobile" already
// does (2026-11-02: untagged "AO Contact → Name" was the one blank field
// next to an auto-filled Email/Mobile). "Client Name" and "Company Name"/
// "Company"/"Organisation" stay mapped to their own, more specific fields.
const LABEL_TO_SOURCE_FIELD: Record<string, keyof AutofillSource> = {
  name: 'contactName',
  'full name': 'contactName',
  'your name': 'contactName',
  'contact name': 'contactName',
  'contact person': 'contactName',
  'primary contact': 'contactName',
  'primary contact name': 'contactName',
  'ao name': 'contactName',
  'ao contact name': 'contactName',
  'user name': 'contactName',
  'company name': 'companyName',
  company: 'companyName',
  organisation: 'companyName',
  organization: 'companyName',
  'client name': 'clientName',
  'client email': 'clientEmail',
  'client email address': 'clientEmail',
  email: 'contactEmail',
  'email address': 'contactEmail',
  'e-mail': 'contactEmail',
  phone: 'contactPhone',
  'phone number': 'contactPhone',
  mobile: 'contactPhone',
  'mobile number': 'contactPhone',
  'contact number': 'contactPhone',
  'billing email': 'billingEmail',
  'billing email address': 'billingEmail',
};

export function resolveAutofillValueByLabel(label: string, source: AutofillSource): string | undefined {
  const field = LABEL_TO_SOURCE_FIELD[normalizeLabel(label)];
  return field ? source[field] : undefined;
}

/** Combines both tiers for a real `FormField` — the one callers should
 * actually use (tags first, in order, label fallback last). */
export function resolveFieldAutofillValue(
  field: { requirementCodes?: string[] | null; label: string },
  source: AutofillSource,
): string | undefined {
  const withFallbacks = withContactNameFallback(source);
  return (
    resolveAutofillValueFromCodes(field.requirementCodes, withFallbacks) ??
    resolveAutofillValueByLabel(field.label, withFallbacks)
  );
}

/** A request with no separate contact name (e.g. a website checkout that
 * only sent `clientName`) still has a person's name to offer — the client
 * name is what that person typed as their own. */
function withContactNameFallback(source: AutofillSource): AutofillSource {
  if (source.contactName?.trim() || !source.clientName?.trim()) return source;
  return { ...source, contactName: source.clientName };
}

// 2026-10-26, explicit user decision — "is <some contact> the same as
// <billing/AO> contact?" fields (e.g. "Is recruiting contact and billing
// contact same?"): when answered affirmatively, the alternate-contact
// section this question guards (e.g. "Recruiting Contact Name/Email/
// Phone") is hidden and, left alone, never submitted at all — the "AO"/
// billing contact already captured earlier in the wizard (the same
// contactName/contactEmail/contactPhone every other autofilled field
// already uses) is what should be submitted under those hidden field ids
// instead, not nothing. Matches purely by convention (a trailing "name"/
// "email"/"phone" word on the hidden field's own label) — there is no
// Form Builder concept of "this field pairs with that one," so this is
// intentionally the simplest thing that works, not a general-purpose
// field-linking feature.
const SAME_AS_TRIGGER_PATTERN = /\bsame\b/i;
const HIDDEN_FIELD_SUFFIX_TO_SOURCE_FIELD: Record<string, keyof AutofillSource> = {
  name: 'contactName',
  email: 'contactEmail',
  phone: 'contactPhone',
};

function lastWord(label: string): string {
  const words = normalizeLabel(label).split(' ');
  return words[words.length - 1] ?? '';
}

/** Only called for a field `isFieldVisible` already said is HIDDEN — not a
 * replacement for the normal visible-field default, just what a hidden
 * "alternate contact" field should submit instead of being skipped
 * entirely. `trigger` is the field `field.dependsOnFieldId` points at;
 * `triggerValue` is its current live value. Returns undefined for anything
 * that doesn't look like this specific "same as billing/AO contact"
 * pattern, so a hidden field for an unrelated reason is left alone. */
export function resolveHiddenAlternateContactValue(
  field: { label: string },
  trigger: { label: string; dependsOnValue?: string | null } | undefined,
  triggerValue: unknown,
  source: AutofillSource,
): string | undefined {
  if (!trigger || !SAME_AS_TRIGGER_PATTERN.test(trigger.label)) return undefined;
  // The hidden field's OWN dependsOnValue is the answer that would make it
  // VISIBLE (e.g. "No") — the opposite answer ("Yes") is what makes it
  // hidden, and is exactly the "same as billing contact, copy it in" case.
  if (triggerValue === undefined || triggerValue === '') return undefined;
  const sourceField = HIDDEN_FIELD_SUFFIX_TO_SOURCE_FIELD[lastWord(field.label)];
  return sourceField ? source[sourceField] : undefined;
}
