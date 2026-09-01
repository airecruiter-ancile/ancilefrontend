---
description: Run TypeScript strict type check across the frontend and report errors grouped by file. Clean build is required before marking any spec Released.
allowed-tools: Bash(npx tsc --noEmit*)
---

Run `npx tsc --noEmit` in the current directory (`c:/project/ancile/ancilefrontend`) and report results.

**If zero errors:** Output "TypeScript clean — zero errors. Safe to mark spec Released."

**If errors exist:** Group them by file path. For each file, list the errors with line numbers and a one-line fix suggestion. Distinguish between:
- Errors in `src/` (must fix before releasing)
- Errors in `*.spec.ts` or `*.integration.spec.ts` (pre-existing test infrastructure issues — note but do not block release)

End with a total count: "N errors in M files requiring attention."
