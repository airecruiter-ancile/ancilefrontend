# Spec: Form Builder — Layout/Display Field Types

## Spec ID
form-builder

## Status
In QA

## Linked BRD
.ai-context/BRD.md#BRD-008 (mirrored note: `ancilebackend/.ai-context/BRD.md#BRD-007`)

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | User | 2026-09-03 | Approved | "Approved as drafted." |
| Gate 1 (AC2_REV1 — client feedback on live properties panel) | User | 2026-09-03 | Approved | "Approved as drafted." |
| Gate 2 (Code Review) | _pending_ | — | — | — |

## Intent
Add three new field types — Heading, Sub heading, Paragraph — to the Form Builder's FIELD TYPES palette, so a form designer can insert static, non-data-capturing text rows into a form's canvas purely for visual structure, without those rows behaving like any of the existing ten input field types.

## Context
- Builds on: `.ai-context/architecture.md` (Form Builder module boundary — no dedicated section exists yet; this is the first Spec for the feature)
- Related: none — this is the first `.spec.md` ever authored for Form Builder. The feature previously shipped (per `status.md`, "Released v0.5.1") without a governing Spec; this Spec is scoped only to the field-type extension below, not a retroactive write-up of the whole feature.
- BRD delta record: `.ai-context/brd-change-log.md` (CHG-001)
- API contract: extends the existing `POST /api/v1/form-templates/{formId}/fields` contract (see below) rather than introducing a new endpoint

## API Contract

### form-builder.API01 — `POST /api/v1/form-templates/{formId}/fields` (existing endpoint, enum extended)
**Request payload (delta only — `type` accepts 3 new values):**
```json
{
  "type": "heading | subheading | paragraph",
  "label": "string (used as the displayed text for these 3 types)",
  "colSpan": 12
}
```
For `type` in `heading | subheading | paragraph`: `required`, `options`, and `dataRequirementId` MUST be omitted or ignored server-side (no validation error either way — silently not persisted as meaningful for these types).

**Success response (201):** unchanged shape — full `FormTemplate`, with the new field included in `fields[]`, `kind: "display"` set on that field object.

**Exceptions:**
| Code | Condition | Response body |
|---|---|---|
| 400 | `type` not in the (now 13-value) `FormFieldType` enum | existing validation error shape (unchanged) |

## Acceptance Criteria
1. **form-builder.AC1** — Given the Form Builder editor is open, when the designer views the FIELD TYPES palette, then it shows three additional entries: Heading, Sub heading, Paragraph, styled consistently with the existing ten entries.
2. **form-builder.AC2** — Given the designer selects Heading, Sub heading, or Paragraph and saves it, when the field is added to the canvas, then the field's properties panel does not show Required toggle or Data Requirement mapping controls for that field.
3. **form-builder.AC3** — Given a canvas field of type `heading`, `subheading`, or `paragraph`, when it renders in the admin Preview dialog (`PreviewInput`), then it renders as plain styled text (large/bold for heading, medium-weight for subheading, body text for paragraph) using the field's `label` as the displayed content — not as a disabled input control.
4. **form-builder.AC4** — Given a field of one of the 10 existing input types, when the Spec's `kind` discriminator is introduced, then that field continues to behave exactly as before (`kind: 'input'` is the default; no observable regression).
5. **form-builder.AC5** — Given a `POST .../fields` request with `type` set to `heading`, `subheading`, or `paragraph`, when the backend validates the DTO, then the request is accepted (201) without requiring `options` or `dataRequirementId`.

### Revision — client feedback on the live properties panel (2026-09-03)
6. **form-builder.AC2_REV1** — Given the designer selects **Heading** or **Sub heading**, when the field's properties panel renders, then it shows **only the Label field** — Placeholder and Help text are also hidden (in addition to Required and Data Requirement mapping, already covered by AC2). Given the designer selects **Paragraph**, when the properties panel renders, then the Label field is replaced by a single multi-line **Text** field (bound to the same underlying content — still `label` on the wire, per AC3) — Placeholder and Help text are hidden here too. Width stays editable for all three, unchanged from AC2.

Supersedes AC2 only on Placeholder/Help-text visibility and the Paragraph field's control; AC2's original Required/Data-Requirement-hiding behavior is unchanged and still holds.

## Unit Test Cases (spec-derived)
| Test ID | Maps to AC | Scenario | Expected |
|---|---|---|---|
| form-builder.UT01 | AC1 | Render `FormEditor` palette | 3 new palette buttons present with correct labels/icons |
| form-builder.UT02 | AC2 | Add a `heading` field via the properties panel | Required toggle and Data-Requirement select are not rendered |
| form-builder.UT03 | AC3 | Render `PreviewInput` for `type: 'paragraph'` | Renders a `<p>`-style text node containing the field's `label`, no `<input>`/`<textarea>` element |
| form-builder.UT04 | AC4 | Render `PreviewInput` for `type: 'text'` (existing type) | Unchanged: renders a disabled text `<Input>` as before |
| form-builder.UT05 | AC5 | Backend `AddFieldDto` validation with `type: 'HEADING'`, no `options`/`dataRequirementId` | Passes validation, no 400 |
| form-builder.UT06 | AC2_REV1 | Compute visible-fields set for `type: 'heading'` / `'subheading'` | Only `label` is visible (placeholder, helpText, required, dataRequirement all hidden) |
| form-builder.UT07 | AC2_REV1 | Compute visible-fields set for `type: 'paragraph'` | Only a `text` control is visible (replacing `label`; placeholder, helpText, required, dataRequirement all hidden) |

## Explicitly Out of Scope
- Rich-text formatting/editing within Heading, Sub heading, or Paragraph content — plain text only for v1.
- Candidate-facing rendering — no public form-fill renderer exists anywhere in this codebase yet (`ProductFormStep.tsx` is still hardcoded per its own TODO comment); wiring these types into that renderer is deferred until that renderer itself is built.
- Retroactive Spec coverage for the 10 pre-existing field types and the rest of the already-shipped Form Builder feature (separate future effort, tracked as a known gap in `.ai-context/brd-change-log.md` CHG-001).
- Backend Prisma migration execution — this Spec documents the required enum change (`form_field_type` gains `HEADING`, `SUBHEADING`, `PARAGRAPH`); the migration itself is a Plan/Tasks-stage deliverable, not written here.

## Non-Functional Constraints (from constitution.md)
- **Icons:** lucide-react only — new palette entries must use a `lucide-react` icon component, not a raw glyph string (existing palette entries use raw glyphs; new entries should not perpetuate that pattern per the constitution's icon rule — flagged for the Plan stage to decide whether to migrate existing entries too or scope the fix to only the 3 new ones).
- **UI primitives:** shadcn/ui + Radix only — properties-panel conditional rendering (hiding Required/Data-Requirement controls) must reuse existing shadcn primitives, no new component library.
- **Feature-folder layout:** all new logic stays inside `src/features/formBuilder/`; the `kind` discriminator on `FormField` lives in the shared `src/types/domain.ts` per existing convention for that type.
- **Testing discipline:** Form Builder is not in the 80%-coverage list (`rbac`, `subscriptions`, `billing`, `usage`); the constitution's 60% floor elsewhere applies. Component tests required per constitution ("Component tests for every page-level component and every form... React Testing Library").
- **Accessibility:** new palette buttons and rendered Heading/Subheading/Paragraph rows must be keyboard-reachable and pass axe-core with zero critical violations (Gate 2 checklist item).
