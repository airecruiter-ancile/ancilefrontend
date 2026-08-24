# Auto-log rule

After every completed task in this repo, append a one-line entry to `.ai-context/prompt_history.md` under today's date, in the format:

```
- **<slug>** — <one-sentence outcome>. <files touched or "docs only">.
```

If today's date section doesn't exist, create it above previous entries.

Never include PII, secrets, or full file contents. The log is for traceability, not archival.
