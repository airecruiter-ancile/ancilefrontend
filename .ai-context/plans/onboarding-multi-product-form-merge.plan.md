# Plan: onboarding-multi-product-form-merge

Spec: `.ai-context/specs/onboarding-multi-product-form-merge.spec.md`

## Tasks

1. **Verify single-product path (Part A)** — read `formBuilder/api.ts`'s `getFormTemplatesByProducts`/`getFormTemplateByProduct` and the backend `onboarding.controller.ts` `GET form-templates` route + `UpdateFormsDto`/`upsertFormResponse` to confirm: (a) templates are fetched scoped per-productId with `status=PUBLISHED`, (b) submit persists an opaque per-product JSON blob with no server-side field validation. Cross-check against the live DB dump of `formTemplate`/`formField` rows. No code change expected here — this is a read-and-confirm task.
2. **Write `src/features/formBuilder/fieldDedup.ts`** — pure module, no React import:
   - `normalizeLabel(label: string): string`
   - `SYNONYM_GROUPS` table + `synonymKeyFor(normalizedLabel): string | null`
   - `mergeFieldsAcrossProducts(results): MergedFieldGroup[]` implementing the two-tier match from the spec, iterating `results` in given order so "first-encountered member wins" is well-defined.
3. **Test-first verification** — before touching `ProductFormStep.tsx`, run `fieldDedup.ts` against the 6 documented scenarios via a throwaway Node/tsx script using the exact live field data pulled from the DB. Fix `fieldDedup.ts` until all 6 pass. Keep the script under the scratchpad dir, not committed.
4. **`ProductFormStep.tsx` needs no change to `DynamicField`/`buildDynamicFormSchema`/`dynamicFieldDefault`/`groupFieldsIntoRows`** — all four already operate purely off `FormField.id`/`.type`/`.required`/`.colSpan`. Building a synthetic `FormField[]` with `id` swapped to the group key is enough; no shared module needs editing (simpler than the originally-considered `name` prop on `DynamicField` — dropped to keep the diff minimal per constitution).
5. **Rewrite `ProductFormStep.tsx`**:
   - Replace `allFields` flatten with `const groups = useMemo(() => mergeFieldsAcrossProducts(results), [results])` and `const renderFields = useMemo(() => groups.map(g => ({ ...g.field, id: g.key })), [groups])`.
   - Schema/defaults/layout built from `renderFields` exactly as `allFields` was before.
   - Render: drop the `results.map` per-product loop with headings; render `groupFieldsIntoRows(renderFields)` once as a single flat form.
   - Submit handler: for each group, read `values[g.key]`, then for each `member` in `g.members`, set `responsesByProduct[member.productId][member.field.id] = value`. Build `formResponses` from every `productId` present in `results` (including ones with zero groups, e.g. template failed to load) so today's "submit with no answers on error" behavior for a failed template is preserved.
   - Drop the now-unused `productName` helper and per-product `<h3>` heading block (spec: no per-product headings once merged).
6. **Type-check + lint**: `npm run type-check` (or `tsc --noEmit`) and `npm run lint`, diffed against baseline.
7. **Manual trace verification** (browser E2E not available without minting an auth session — documented as a known limitation, matching the spec's test plan): re-derive, by hand, the exact rendered field list and submit payload for both the single-AI-product case and the AI+Manual two-product case, using the live DB field data, and confirm it matches the spec's Success criteria.
8. **BRD addendum**: add a short dated note to `.ai-context/BRD.md` documenting the new merge behavior and its synonym-table limitation (BRD-007 cross-reference).

## Risk / explicitly deferred

- If a future product's template legitimately needs two *different* "name" fields (e.g. "Applicant name" and "Referrer name" on the same product), the synonym table would wrongly merge them **across** products in a combined form. Out of scope per spec; the escape hatch is tier 1 (`dataRequirementId`) — an admin who needs two distinct name-shaped fields to never merge should differentiate via a data requirement rather than relying on label text. Noting this in the BRD addendum rather than solving it now (spec's Out of scope).
