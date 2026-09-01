---
description: Add a new entry to .ai-context/status.md Active Specs table and Daily Execution Log after delivering a spec. Also updates the backend status.md if backend work was included.
allowed-tools: Read, Edit, Bash(npx tsc --noEmit*)
---

Guide updating the project status board after delivering a spec.

## Steps

1. Run `npx tsc --noEmit` — confirm the build is clean. Do not mark a spec Released if there are TypeScript errors in `src/`.

2. Read `.ai-context/status.md` to see the current Active Specs table and the last Daily Execution Log date.

3. Ask the user (or infer from context): spec ID, version (e.g. `v0.6.2`), one-sentence summary of what was delivered.

4. **Active Specs table** — add a new row:
   ```
   | <spec-id> | <Title> | Released (vX.Y.Z) | Frontend TL | 2026-MM-DD | <one-line summary> |
   ```

5. **Daily Execution Log** — add under today's date header (create `### YYYY-MM-DD` if it doesn't exist):
   ```
   - **<spec-id> (vX.Y.Z)** — <detailed bullet of what was delivered, TypeScript clean confirmed>
   ```

6. If backend modules were added or updated as part of this spec, also update `c:/project/ancile/ancilebackend/.ai-context/status.md` in the same way.

7. Confirm: "status.md updated — spec marked Released."
