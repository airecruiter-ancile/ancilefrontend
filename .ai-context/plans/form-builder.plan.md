# Plan: Form Builder — Layout/Display Field Types

## Derived From
.ai-context/specs/form-builder.spec.md (Approved, Gate 1: 2026-09-03)

## Architecture Approach
No new module or top-level route. All work lands inside the existing `src/features/formBuilder/` feature folder and the shared `src/types/domain.ts`, plus the backend's existing `form-templates` module — consistent with "Preserve existing implementation."

- **Frontend:** `FormField.kind: 'input' | 'display'` added to `domain.ts` (default `'input'`, so the 10 existing types are unaffected — satisfies form-builder.AC4). `FIELD_TYPES` array in `FormEditor.tsx` gets 3 new entries. Field-properties panel and `PreviewInput` branch on `kind` rather than enumerating types, so future display-kind types don't require another palette-wide edit.
- **Backend:** Extend the existing `form_field_type` Postgres enum via a new Prisma migration (append-only — no existing values touched). `DEFAULT_LABEL` map and `AddFieldDto` validation extended, no new endpoint.
- **Icons:** constitution requires lucide-react only. Existing 10 palette entries use raw glyph strings (`'Aa'`, `'#'`, etc.) — a pre-existing deviation, not introduced by this change. Decision: the 3 *new* entries use real `lucide-react` icons (`Heading1`/`Heading2`/`Text` or similar); migrating the existing 10 glyphs to lucide-react is deferred (see below) to keep this change minimal.

## Data Model
Prisma migration (new file under `ancilebackend/prisma/migrations/`) — additive only:
```sql
ALTER TYPE form_field_type ADD VALUE 'heading';
ALTER TYPE form_field_type ADD VALUE 'subheading';
ALTER TYPE form_field_type ADD VALUE 'paragraph';
```
`schema.prisma` enum block gets 3 new members (`HEADING @map("heading")`, etc.). No column changes to `FormField`/`form_field` table — `kind` is a **frontend-only derived concept** (computed from `type`, e.g. via a `DISPLAY_TYPES = new Set(['heading','subheading','paragraph'])` lookup), not persisted server-side, since the Spec's Explicitly-Out-of-Scope section defers any schema-level "kind" column. `label` is reused as-is for the displayed text — no new column.

## Constitution Check
- [x] No new datastore introduced — reuses existing Postgres enum + existing `FormField` table/columns.
- [ ] Testing discipline matches constitution.md — **not yet satisfied**: frontend has no test runner wired at all (no `test` script, no Vitest/RTL — confirmed absent from `package.json`). Task 1 below closes this before any frontend test-first work in this feature proceeds.
- [x] Security posture matches constitution.md — no PII, no new auth surface, no new external integration boundary.

## Explicitly Deferred
- Migrating the existing 10 palette entries' raw-glyph icons to `lucide-react` — pre-existing deviation, out of this change's scope; only the 3 new entries get real icons.
- A persisted `kind` column on the backend `FormField` model — computed client-side from `type` for now; revisit if a future field type needs a `kind` that isn't derivable from `type` alone.
- Everything already listed in the Spec's "Explicitly Out of Scope" (rich text, candidate-facing renderer, retroactive Spec for the other 10 types).

## Sequencing
1. **Wire test infrastructure** (blocks all frontend TDD below): Vitest + React Testing Library + jsdom in `ancilefrontend` — `vite.config.ts` test block, a `src/test/setup.ts`, `test`/`test:watch` scripts in `package.json`, one smoke test to prove the harness runs. Closes the pre-existing "Vitest + RTL wiring" item in `status.md`'s cross-cutting follow-ups.
2. **Backend enum migration** — Prisma migration adding the 3 enum values; `prisma generate` to refresh the client types.
3. **Backend service/DTO** — extend `DEFAULT_LABEL` (`form-template.service.ts`) and confirm `AddFieldDto` accepts the 3 new types without requiring `options`/`dataRequirementId` (Jest test-first).
4. **Frontend domain types** — add `kind` to `FormField`, extend `FormFieldType` union, add the `DISPLAY_TYPES` lookup (or equivalent) — Vitest unit test-first.
5. **Frontend palette** — 3 new `FIELD_TYPES` entries with lucide-react icons — RTL test-first (form-builder.UT01).
6. **Frontend field-properties panel** — hide Required/Data-Requirement controls for display kind — RTL test-first (form-builder.UT02).
7. **Frontend preview renderer** — `PreviewInput` renders plain text for display kind — RTL test-first (form-builder.UT03, UT04).
8. **Status sync** — Spec status → `Under Development` while 1-7 are in progress, then `In QA` once GREEN; `status.md` updated same day per constitution; Gate 2 requested.
