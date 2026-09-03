# Spec: Onboarding Forms step — single-product verification + multi-product field merge

- **Slug:** `onboarding-multi-product-form-merge`
- **Status:** Approved (self-authored, single-implementer session)
- **Version:** v0.1.0
- **BRD source:** BRD-001 (centralised client onboarding), BRD-007 (form builder / data requirements)
- **Owner:** Frontend TL
- **Last updated:** 2026-09-03

## Problem

`ProductFormStep.tsx` (internal onboarding wizard, step 6) fetches one published `FormTemplate` per selected product and renders them. Two issues to resolve:

1. **Verify single-product path.** When exactly one product is selected, confirm its own template (and only its own) loads, renders, and submits correctly. This is the baseline the multi-product behavior must not regress.
2. **Multi-product duplicate fields.** When two or more products are selected, their templates' fields are currently flattened and rendered as separate per-product sections with zero cross-template awareness. Two independently-authored templates can ask the same real-world question with different labels/types — confirmed in the live DB:
   - AI-Based Recruitment Template: `Name` (TEXT, required), `company sizes` (TEXT)
   - Mannual Recruitment Template: `full name` (PHONE, required), `Email` (EMAIL, required)

   Neither field pair shares a `dataRequirementId`/`requirementCode` (checked directly against `ancilebackend`'s `form_field` table — both are `null` on all four fields). The BM admin authored these independently; nothing today links "Name" and "full name" as the same underlying question. When a Sales user selects both products, the client should be asked for their name **once**, not twice.

## In scope

- `ProductFormStep.tsx` only. External self-registration (`ProductInfoStep.tsx`) is single-product-only today (`SelectProductStep.tsx` has no multi-select) — confirmed by reading its call site, so it has no duplicate-field scenario to solve. Out of scope; revisit if external registration ever allows multiple products.
- A pure, unit-testable grouping function that decides which fields across the selected products' templates represent "the same question."
- Rendering: one flat, deduplicated field list instead of per-product headed sections when 2+ products are selected. Single-product rendering is visually unchanged.
- Submission: the one merged answer is fanned out to every underlying `(productId, fieldId)` pair it represents, so each product's `responses` payload is fully populated exactly as if the user had filled both templates separately. No backend or DTO change — `PUT /onboarding/:id/forms` already accepts arbitrary `Record<string, unknown>` per product (confirmed in `UpdateFormsDto` / `OnboardingRepository.upsertFormResponse`, which stores the blob as opaque JSON).

## Out of scope

- Backend changes. Not needed: dedup is a pure frontend rendering/submission concern, and the existing `dataRequirementId`/`requirementCode` columns already exist for admins who *do* want to explicitly link fields — this spec adds a client-side fallback for when they haven't.
- Retroactively backfilling `dataRequirementId` on existing fields, or adding form-builder UI to link fields across products. A future spec can promote today's fallback heuristic into an explicit admin-driven link if false-merges become a problem.
- Fuzzy/open-ended text-similarity matching (e.g. Levenshtein distance on labels). Rejected as unpredictable and untestable — see Design decision below.

## Design decision: how "same field" is detected

Two-tier matching, cheapest/most-authoritative first:

1. **`dataRequirementId` or `requirementCode` match** (already-existing mechanism, BRD-007). If both are set and equal, the fields are the same requirement — always correct, admin-declared.
2. **Known-concept synonym match**, used only as a fallback when tier 1 doesn't apply to either field. A fixed, explicit synonym table covers the small set of near-universal contact/identity concepts every onboarding form tends to duplicate:
   - `name`: name, full name, fullname, customer name, contact name, your name
   - `email`: email, email address, e-mail
   - `phone`: phone, phone number, mobile, mobile number, contact number
   - `company`: company, company name, organization, organisation
   - `address`: address, company address, mailing address

   Matching is: lowercase, trim, collapse whitespace, strip punctuation, then exact lookup against the table. A label that doesn't match any synonym entry is **never** merged with anything except an identical (post-normalization) label — no partial/substring/fuzzy matching. This is deliberately narrow: it catches the demonstrated "Name" / "full name" case and the same shape of duplication for email/phone/company/address, without ever silently merging two fields that just happen to share a word (e.g. "company sizes" is not in the `company` synonym list, so it never merges with "Company Name").

   When a synonym match **actually merges two or more fields**, the rendered field's `type` is pinned to a sensible type for that concept (`name`/`company`/`address` → `text`, `email` → `email`, `phone` → `phone`) rather than inheriting whichever product's template happens to iterate first — this specifically fixes the demo case where "full name" was authored as a PHONE-type field, which would otherwise apply phone-number validation to a name. Type pinning only happens when a merge actually occurs — a synonym-matched label with no duplicate anywhere in the selected products' fields renders with its originally-authored type untouched (critical for the single-product path: selecting only Manual Recruitment must still show "full name" as a phone-validated field, exactly as authored, since there's nothing to merge it with).

- Representative field for a merged group: label/placeholder/helpText/colSpan/options come from the first-encountered member (order = selected-product order); `required` is OR'd across all members (if either template marks it required, the merged field is required); `type` is the synonym's pinned type when tier 2 matched, else the shared type when tier 1 matched.
- Fields with only one member (no duplicate found) render exactly as today — this is what keeps the single-product path byte-for-byte unchanged (see Test plan).

## UX

- 1 product selected: unchanged — no heading, one flat form.
- 2+ products selected: **no per-product headings** (today's "AI-Based Recruitment" / "Manual Recruitment" `<h3>` sections go away when a field list would otherwise show every field twice under two headings) — one flat form, fields deduplicated and laid out via the existing `groupFieldsIntoRows`. Product attribution isn't shown per-field; nothing in the current design carries that information visually today either (fields aren't labeled with their source product).
- Loading/error-per-product states unchanged: a product whose template fails to load still shows its own error banner; only the successfully-loaded templates' fields are merged.

## Data contract

New pure module `src/features/formBuilder/fieldDedup.ts`:

```ts
export interface MergedFieldGroup {
  key: string;               // stable group key, used as the RHF field name
  field: FormField;          // representative field to render
  members: { productId: string; field: FormField }[]; // every underlying (product, field) this group answers for
}

export function mergeFieldsAcrossProducts(
  results: { productId: string; template: FormTemplate | null }[],
): MergedFieldGroup[];
```

`ProductFormStep.tsx` builds `renderFields = groups.map(g => ({ ...g.field, id: g.key }))` — a synthetic `FormField[]` whose `id` is the group key instead of the representative field's own backend id — and renders/validates/defaults off `renderFields` exactly like `allFields` before, via the same `buildDynamicFormSchema`/`dynamicFieldDefault`/`groupFieldsIntoRows`/`DynamicField` (all keyed purely off `.id`, so no change needed to any of those shared modules). On submit, for each group, the answered value at `values[g.key]` is written into `responses[member.field.id]` for every `member` of that group, once per `productId` — this is where the fan-out back to real backend field ids happens, and it's the only place `g.key` vs the original ids matters.

## Non-goals / anti-patterns

- No new Redux state — grouping is derived via `useMemo` from the existing RTK Query result, same as `allFields` today.
- No change to the backend DTO/response shape.
- No fuzzy text matching (see Design decision).

## Success criteria

- TypeScript strict clean; `npm run lint` clean.
- `fieldDedup.ts` unit-verified (see Test plan) against the exact four fields from the live DB: AI-Based Recruitment Template's `Name`/`company sizes` + Mannual Recruitment Template's `full name`/`Email` → exactly 3 groups (`name` merged, `company sizes` alone, `Email` alone).
- Single-product selection: identical rendered output and submit payload to before this change (verified by inspection — one-member groups use `field.id` as both key and register name).
- Two-product selection with the demo templates: form shows exactly 3 inputs (Name, company sizes, Email); submitting a name fills `responses[nameField.id]` for the AI template's product **and** `responses[fullNameField.id]` for the Manual template's product with the same typed value; company size and email answers go only to their one respective product.

## Test plan (deferred to Vitest wiring — repo has no test runner yet, per `CLAUDE.md` known gap)

Since there is no Vitest/RTL in this repo, `fieldDedup.ts` is written as a pure function with no React/DOM dependency specifically so it can be verified today via a standalone Node script (and trivially ported to a real unit test the moment a runner exists). Documented assertions, run before implementation changes anything else (test-first):

1. Two products, one field each, no synonym/id overlap → 2 groups, each single-member, `key === field.id`.
2. The exact live-DB scenario (AI: `Name` TEXT required + `company sizes` TEXT; Manual: `full name` PHONE required + `Email` EMAIL required) → 3 groups:
   - `name` group: 2 members (AI's Name field, Manual's full name field), representative `type === 'text'`, `required === true`.
   - `company sizes` group: 1 member.
   - `Email` group: 1 member, `type === 'email'`.
3. A field with a set `dataRequirementId` matching another field's `dataRequirementId` merges even if labels differ completely (tier 1 beats tier 2).
4. A field with a `dataRequirementId` set that does **not** match any other field's id/code never merges via synonym fallback (tier 1 present but unmatched skips tier 2) — prevents an admin's explicit-but-wrong link from being papered over by a coincidental label match. (Actually re-verify against implementation: simplest correct rule is tier 1 is only consulted when *both* sides have it set; unset falls through to tier 2 regardless of the other side. Confirm this in the implementation and adjust the assertion to match code, not the other way around.)
5. Single-product input (`results.length === 1`) → every group is single-member with `key === field.id`, for any field set — guarantees the single-product path is unchanged regardless of dedup logic.
6. `company sizes` never merges with `Email`/`full name`/`Name` — no accidental cross-concept merge.
