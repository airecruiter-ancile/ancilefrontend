# Tasks: Save button disabled until something changes

## Derived From
.ai-context/specs/save-unchanged-disabled.spec.md (Design section — no separate plan; one helper plus a one-line `disabled` change per form)

## Sequence
- [x] save-unchanged-disabled.T01 — `src/lib/formChanges.ts` `hasChanges` — Vitest test-first — Acceptance: AC1–AC3
- [x] save-unchanged-disabled.T02 — Staff dialog (reported screen) — Vitest test-first — Acceptance: AC1, AC2, AC4
- [x] save-unchanged-disabled.T03 — Edit notification trigger — Vitest test-first — Acceptance: AC1, AC2
- [x] save-unchanged-disabled.T04 — Remaining forms in the spec table — Acceptance: AC1, AC4, AC5 — verified by `npm run type-check`, `npm run lint`, full `npm run test`
