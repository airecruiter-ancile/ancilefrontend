# /generate-plan — Draft a plan.md from an approved spec

Use once a spec passes Gate 1 (INT SDD §12, status = Approved) to produce a candidate plan for engineer review.

## Inputs
- `.ai-context/specs/<slug>.spec.md` (must be status: Approved)
- `.ai-context/constitution.md`
- `.ai-context/architecture.md`
- Any related plans referenced in the spec's Context section

## Task
Emit `.ai-context/plans/<slug>.plan.md` following the template in INT SDD §29:

```
# Plan: <Feature Name>
## Derived From
.ai-context/specs/<slug>.spec.md
## Architecture Approach
## Data Model
## Constitution Check
- [ ] No new datastore introduced without ADR
- [ ] Testing discipline matches constitution.md
- [ ] Security posture matches constitution.md
## Explicitly Deferred
## Sequencing
```

## Rules
- Name integration points and data model changes explicitly — no "TBD."
- The Constitution Check section lists every applicable rule from `constitution.md`, checked and cited. A silent constitution rule is a plan gap (INT SDD §8).
- Explicitly Deferred lists anything the spec's "Explicitly Out of Scope" carries into implementation-time temptation.
- Sequencing is the input to `tasks.md` generation — each numbered step should map to at least one task.
- Never introduce a new datastore, service, or dependency without noting it needs an ADR.

## Output
The plan file, plus a one-line summary of significant decisions the plan makes (so the reviewer can spot-check without reading the whole file).
