# /code-review — Gate 2 code review workflow

Use when reviewing a PR against its spec (INT SDD §12, Gate 2 checklist §30).

## Inputs
- The PR diff (or a specific commit range)
- The spec at `.ai-context/specs/<slug>.spec.md` this PR implements
- The plan at `.ai-context/plans/<slug>.plan.md`
- `.ai-context/constitution.md`
- `.agent/rules/int-standards.react.md`

## Task
Walk the diff against each acceptance criterion in the spec, by ID. For each:
1. State whether the criterion is satisfied, and cite the file:line that satisfies it.
2. If not satisfied, describe what's missing — do not propose a fix, only the gap.

Then run the constitution + standards check:
- PII / secrets in logs? (`grep -r "console\." <changed-files>`)
- New npm deps? Each needs a justification.
- New route without `React.lazy`?
- New form without React Hook Form + Zod?
- State written outside a slice?
- Tests written first (grep for corresponding `.test.tsx` in the diff)?
- Accessibility: icon-only buttons with `aria-label`, associated labels on form controls, no `<div onClick>`.

## Output format
```
### AC coverage
- <slug>.AC1 — ✅ satisfied · src/features/x/Y.tsx:42
- <slug>.AC2 — ❌ missing · <what's absent>

### Constitution / standards
- <finding> · <file:line>

### Blocking
<yes/no + one-line rationale>
```

Do not modify code in this workflow — output review notes only.
