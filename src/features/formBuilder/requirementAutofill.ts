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

// Tier-2 fallback (no Requirement tag needed) — deliberately does NOT
// include bare "name"/"contact name" here: an untagged field just labeled
// "Name" is ambiguous between the client's own name and the primary
// contact's, so it's left unmapped rather than guessed. "Client Name" and
// "Company Name"/"Company"/"Organisation" are unambiguous and safe to map.
const LABEL_TO_SOURCE_FIELD: Record<string, keyof AutofillSource> = {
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
  return (
    resolveAutofillValueFromCodes(field.requirementCodes, source) ??
    resolveAutofillValueByLabel(field.label, source)
  );
}
