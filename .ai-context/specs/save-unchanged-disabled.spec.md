# Spec: Save button disabled until something changes

## Spec ID
save-unchanged-disabled

## Status
In QA

## Linked BRD
Cross-cutting UI behaviour — no new BRD requirement (an implementation addendum, applies to every edit form).

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | User | 2026-12-15 | Requested | UAT screenshot of Edit staff member: "if user not updating anything then this update button should be disabled — check other pages regarding this unnecessary update button showing." |
| Gate 2 (Code Review) | _pending_ | — | — | — |

## Intent
Opening an edit form and pressing Save without changing anything sends a pointless update (and, for some forms, an audit entry, a toast, a Stripe/SMTP/Azure connection test). The save button of every **edit** form is disabled until a value differs from what the form opened with, and goes back to disabled if the user undoes their change.

## Rules
- **AC1** — An edit form's save button is disabled while the current values equal the values the form opened with. It enables as soon as one value differs.
- **AC2** — Undoing a change (typing the old text back, unticking a box just ticked) disables the button again.
- **AC3** — "Equal" ignores differences that the save would not send:
  - leading/trailing whitespace in text (every save trims);
  - empty text vs. no value (`''`, `null`, `undefined`, an empty number input);
  - the order of a list of picks (ticking client A then B equals B then A).
- **AC3a** — Letter case is a real change: "Int Test" → "INT TEST" enables Save. Retyping exactly "Int Test" does not. (Confirmed by the user, 2026-12-15.)
- **AC4** — Create/add forms are unchanged: their primary button keeps today's rules (validation only).
- **AC5** — Existing disabled rules stay (saving in progress, invalid input, read-only mode). The new rule is added to them, never replaces them.
- **AC6** — Forms that already have this behaviour keep their own logic: Role editor, Error alert emails, Form editor "Update Field", Change plan (cannot pick the current plan).

## Forms covered
| Form | File | Button |
|---|---|---|
| Edit staff member | `staff/StaffFormDialog.tsx` | Save changes |
| Edit Client | `clients/EditClientDialog.tsx` | Save Changes |
| Edit Client User | `clients/AddClientUserDialog.tsx` (edit mode; company change counts) | Save Changes |
| Edit Form Answers | `clients/EditFormResponseDialog.tsx` | Save Changes |
| Edit company name | `clients/ClientsListPage.tsx` | Save |
| Form settings | `formBuilder/EditFormSettingsDialog.tsx` | Save changes |
| Form appearance | `formBuilder/FormAppearanceDialog.tsx` | Save appearance settings |
| Edit notification trigger | `notifications/EditTriggerDialog.tsx` | Save changes |
| Edit Package Category | `packageCategories/CreateEditPackageCategoryDialog.tsx` (edit mode) | Save Changes |
| Edit Package | `plans/CreateEditPlanDialog.tsx` (edit mode) | Save Package |
| Edit Product | `products/CreateEditProductDialog.tsx` (edit mode) | Save Changes |
| Azure AD / Stripe / SMTP / ATS & Funnel | `settings/IntegrationCards.tsx` (shared `EditDialog`) | Test & save |
| General settings, Date/time format | `settings/SettingsPage.tsx` | Save settings, Save date/time format |

## Design
One shared comparison, `hasChanges(initial, current)` in `src/lib/formChanges.ts`, implementing AC3. Each form compares:
- react-hook-form forms: `formState.defaultValues` (set by the form's own `reset()` on open) against the live values (`watch()`);
- plain-state forms: the values it opened with (or the stored server values) against its draft.

## Tests
- `src/lib/formChanges.test.ts` — AC1–AC3 at the comparison level.
- `src/features/staff/StaffFormDialog.dirty.test.tsx` — the reported dialog: disabled on open, enabled after an edit, disabled again after undoing it (text and client checkbox), Add mode unaffected.
- `src/features/notifications/EditTriggerDialog.test.tsx` — plain-state form: same three states.
