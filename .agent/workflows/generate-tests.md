# /generate-tests — Test-first scaffolding

Use when a spec's Unit Test Cases table (`<slug>.UT01…`) needs to become failing tests before implementation starts, per INT SDD §19.2 and constitution "Test-first is mandatory."

## Inputs
- `.ai-context/specs/<slug>.spec.md` (Unit Test Cases section + Acceptance Criteria)
- The feature folder the tests will land in: `src/features/<slug>/`

## Task
1. For each row in the Unit Test Cases table, generate a `describe` + `it` block referencing the test ID and the AC it maps to. Example:
   ```ts
   describe('subscription-actions', () => {
     it('subscription-actions.UT01 — subscription-actions.AC1: pause requires a reason', () => {
       // arrange
       // act
       // assert — must FAIL before implementation
     });
   });
   ```
2. Write the assertions as if the implementation existed. Tests must fail on first run (Red phase).
3. Place the test file colocated with the eventual source: `src/features/<slug>/<Component>.test.tsx` or `<slice>.test.ts`.
4. Do not write the implementation. Do not modify existing source files.

## Guardrails
- Every test carries its `<slug>.UT##` ID in the `it` name.
- No snapshot tests for logic.
- No mocks of RTK Query — use MSW handlers pointed at the same endpoint the app uses.
- No test that passes without the implementation existing (defeats the Red-phase check).

## Output
The test file(s) created, and a one-line confirmation of which UT IDs are now scaffolded and expected to fail.
