# Spec: Checkbox Option Values + Conditional ("Show only when…") Fields

## Spec ID
checkbox-conditional-fields

## Status
Implemented — pending Gate 2 (Code Review)

## Linked BRD
.ai-context/BRD.md#BRD-008 (Form Builder) — extends the field-configuration surface; no new BRD entry, same governing requirement as the rest of the Form Builder.

## Intent
Let a Checkbox field in the Form Builder carry configurable option values (e.g. "Yes"/"No"), tickable more than one at a time, instead of only ever being a single boolean toggle. Let any other field declare "show this field only when [a Checkbox-with-options field] = [one of its values]", so a form can reveal additional fields based on an earlier answer (e.g. a "Recruiting Contact" Name/Email/Phone group that only appears when a Yes/No question is answered "No").

## Context
- Builds on: `form-builder.spec.md` (the Form Builder's field-type/properties-panel model this extends)
- Prerequisite gap closed by this change: there was no options-editing UI anywhere in the Form Builder before this — Dropdown/Multi-select's `options` were only ever set by a direct API/DB write, never through the browser.
- No conditional/dependent-field concept existed anywhere before this change; every field rendered unconditionally.

## API Contract

### checkbox-conditional.API01 — `POST /api/v1/form-templates/{formId}/fields` (existing endpoint, DTO extended)
New optional body fields: `options: string[]`, `dependsOnFieldId: string (uuid)`, `dependsOnValue: string`. `dependsOnFieldId`/`dependsOnValue` must be provided together or not at all.

### checkbox-conditional.API02 — `PATCH /api/v1/form-templates/{formId}/fields/{fieldId}` (existing endpoint, DTO extended)
Same two new optional fields, both additionally nullable — passing `null` on both clears an existing condition; omitting both leaves it unchanged.

**Exceptions (both endpoints), all 400:**
| Condition | Message |
|---|---|
| Only one of `dependsOnFieldId`/`dependsOnValue` provided | "dependsOnFieldId and dependsOnValue must be provided together." |
| Referenced field belongs to a different template | "dependsOnFieldId must reference a field on the same template." |
| Referenced field is not a Checkbox, or has no configured options | "A field can only depend on a Checkbox field that has configured options." |
| `dependsOnValue` isn't one of the referenced field's options | "dependsOnValue must be one of the referenced field's configured options." |
| Referenced field doesn't precede this one (`fieldOrder`) | "A field can only depend on a field that appears earlier in the form." |

## Acceptance Criteria
1. **checkbox-conditional.AC1** — Given the Form Builder properties panel for a Dropdown, Multi-select, or Checkbox field, when the designer views it, then an "Options" editor is shown (add/edit/remove option value rows) — this editor did not exist for any field type before this change.
2. **checkbox-conditional.AC2** — Given a Checkbox field with zero configured options, when it renders (builder preview or the real onboarding/external-registration form), then it behaves exactly as before this change: a single boolean toggle.
3. **checkbox-conditional.AC3** — Given a Checkbox field with one or more configured options, when it renders, then it shows one tickable checkbox per option value, and more than one may be ticked at once; the submitted value is the array of ticked option strings.
4. **checkbox-conditional.AC4** — Given an input-kind field, when its properties panel is open, then a "Show this field only when…" control lists every Checkbox-with-options field appearing earlier in the same template as an eligible trigger, plus that trigger's own option values once picked.
5. **checkbox-conditional.AC5** — Given a field with a configured condition, when the real form renders and the trigger's ticked values do not include the configured `dependsOnValue`, then the dependent field is not rendered and its value is excluded from the submitted `responses` payload, even if a stale value exists in local form state.
6. **checkbox-conditional.AC6** — Given a field with a configured condition and `required: true`, when the trigger's condition IS met and the field is left empty at submit time, then validation blocks submission with "`<label>` is required" — enforced client-side only (matches this form builder's existing all-client-side validation posture), the backend continues to accept the submitted JSON response blob as-is.

## Explicitly Out of Scope
- Dropdown/Multi-select acting as a conditional *trigger* — only a Checkbox-with-options field may be depended on (may be revisited later; the underlying mechanism doesn't preclude it).
- An explicit "conditional section/group" builder block — a "reveal group" is achieved by giving several independent fields the same condition, not a new grouping construct.
- Server-side re-validation of conditional-required fields at submission time.
- Retroactive handling of a conditional field whose trigger becomes ineligible after the fact (e.g. the trigger's type is changed away from Checkbox, or its options are edited to remove the depended-on value) — the condition is validated only at the time it's set, not re-validated on every subsequent edit to the trigger.

## Non-Functional Constraints (from constitution.md)
- **UI primitives:** shadcn/ui + Radix only, plus the native `<input type="checkbox">` pattern this form builder already uses for Multi-select (no new component library introduced for the checkbox-group UI).
- **Feature-folder layout:** all new frontend logic stays inside `src/features/formBuilder/`, reusing `dynamicFields.tsx` as the single source of truth shared by both the internal onboarding wizard and external registration renderers (per that file's own existing header comment).
- **Database integrity:** the new `dependsOnFieldId` column is a real, enforced self-referential foreign key (`ON DELETE SET NULL`) on `ancile_form_field`, not an unconstrained loose reference — consistent with this repo's "every relationship gets a real FK" convention.
