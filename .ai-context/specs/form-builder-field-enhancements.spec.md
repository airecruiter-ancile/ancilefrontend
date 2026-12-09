# Spec: Form Builder — Preview validation, palette tick, Long text min, phone country code, Image upload

## Spec ID
form-builder-field-enhancements

## Status
In QA

## Linked BRD
.ai-context/BRD.md#BRD-008 (backend half: `ancilebackend/.ai-context/specs/form-image-upload.spec.md`)

## Gate Approvals & History
| Gate | Approver | Date | Outcome | Approval Comment |
|---|---|---|---|---|
| Gate 1 (Spec Review) | User | 2026-12-09 | Approved | Requested directly with reference screenshots (FormCraft builder). Storage decision: "Private server folder". |
| Gate 2 (Code Review) | _pending_ | — | — | — |

## Intent
Five client-requested Form Builder changes, modelled on the FormCraft reference screenshots:
1. **Preview enforces required fields** — the Preview dialog becomes a real, fillable form using the same validation as the client-facing form, so Next cannot move past a page with an unfilled required field.
2. **Palette tick** — the palette entry for the selected field's type shows a check mark instead of "+".
3. **Long text Min characters** — Long text gets a Min characters bound (Text input already has one).
4. **Phone country code** — a Country code picker plus Min/Max digit bounds on Phone fields.
5. **Image upload field** — a new field type: named documents (each with an optional example image the respondent opens with an "i" button), JPG/JPEG/PNG only, a per-image size cap.

## Context
- Fill-out renderer: `dynamicFields.tsx` (`DynamicField`, `buildDynamicFormSchema`), used by `ProductFormStep.tsx` (internal wizard), `ProductInfoStep.tsx` (external registration) and `EditFormResponseDialog.tsx`.
- Pagination/validity hooks already used by both fill-out flows: `useFormPagination`, `useFormCompletion`, `useClearHiddenFields`, `pageFlow.buildFormPages`.
- Storage decision (user, 2026-12-09): respondent images go to a **private server folder** — never publicly served; staff view them through an authenticated endpoint.

## API Contract (frontend view; backend spec is authoritative)
| Endpoint | Auth | Purpose |
|---|---|---|
| `POST/PATCH /form-templates/{id}/fields` | staff | new optional props: `countryCode` (`"+1"`…, null = none), `optionImageUrls` (string[] parallel to `options`, `""` = no example), `maxFileSizeMb` (1–25). `type` accepts `IMAGE`. |
| `POST /uploads/form-example` | staff | multipart `file` (JPG/PNG ≤ 5 MB) → `{ url: "/uploads/form-examples/<hex>.<ext>" }` (public, shown to respondents) |
| `POST /form-uploads` | staff | multipart `file` + `fieldId` → `StoredFormImage` |
| `POST /external/form-uploads` | none (throttled) | same, for the public registration page; field must be on a **published** template |
| `GET /form-uploads/{id}` | staff | streams the private image |

`StoredFormImage` = `{ id, fileName, mimeType, size }`. An Image upload answer = `Array<{ name: string } & StoredFormImage>`.

## Acceptance Criteria
1. **fbe.AC1** — Given a paginated form in Preview, when the current page has a visible required field that is empty (or any visible field is invalid), then Next is disabled and the field shows its error once touched, exactly like the client-facing form; Next becomes enabled once the page is valid. Jumping forward on the progress bar is blocked the same way; going back is always allowed. Hidden conditional fields never block. The last page shows **Submit (preview)**: it validates the whole form, and on success shows the thank-you screen (when enabled) or a "Preview complete — nothing was saved" toast. Nothing is sent to the server, and image uploads in Preview stay in the browser.
2. **fbe.AC2** — Given a field is selected (or being added), when the palette renders, then that type's entry shows a check icon in place of "+" (other entries keep "+").
3. **fbe.AC3** — Given a Long text field, when its properties render, then both Min characters and Max characters show; a value shorter than Min shows "`<Label>` must be at least N characters."
4. **fbe.AC4** — Given a Phone field:
   - properties show **Country code** (None, or a list of countries with their dialling code), help "Shown in front of the number and saved with every answer.", and **Validation → Min digits / Max digits** with help "Only digits are counted (spaces, dashes and + are ignored). Use the same number in both for an exact length, e.g. 10. Leave both empty to allow 7–15 digits.";
   - the fill-out input shows the code as a fixed prefix; the saved answer is `"<code> <number>"` (just the number when None);
   - validation counts only the digits of the number part: bounds when set, otherwise 7–15; messages "Enter a valid phone number for `<Label>`." / "`<Label>` must have N digits." / "…between A and B digits." / "…at least A digits." / "…at most B digits.";
   - existing phone fields keep today's behaviour (migrated to `+1`, 10–10 digits).
5. **fbe.AC5** — Given the palette, then **Image upload** appears under Date & files. Its properties: Label, Help text, Required (help "Respondents must upload an image for every document."), **Document names** (rows with name, example-image button, move up/down, remove; "Add document"), the explanatory note, and **Image rules** (Accepts JPG, JPEG and PNG images only; Maximum size per image (MB), 1–25, default 5). No Placeholder.
6. **fbe.AC6** — Given an Image upload field in a fill-out form:
   - with documents: one upload slot per document; a document with an example image shows an "i" button that opens the example in a dialog;
   - without documents: an "Add image" button; each added image has its own name box (a name is required for every added image);
   - a non-JPG/PNG file or one larger than the field's limit is rejected in the browser with a message and is not uploaded;
   - Required → every document has an image (or, without documents, at least one image);
   - an uploaded image can be replaced or removed.
7. **fbe.AC7** — Given a saved Image upload answer on Client detail, then each document is listed with a **View** button that loads the image through the authenticated endpoint into a dialog.

8. **fbe.AC8** (revision 2026-12-09, FormCraft screenshot) — Given a **Dropdown** field, its Options editor shows two columns, **Label** and **Stored value**, per row with move up / move down / remove, an "Add option" button, and the note "The stored value is saved with each response and used in exports. Changing it later does not update existing responses." A new row's stored value follows its label as a lowercase slug ("Yes" → `yes`) until edited by hand. Stored values must be unique and non-empty (blank ones are filled from the label on save). The fill-out dropdown shows labels and saves the stored value; Client detail shows the matching label. Existing dropdowns (no stored values) keep the label as the value, so old answers still match. Placeholder shows the help "Shown as the empty first choice."

9. **fbe.AC9** (revision 2026-12-09, FormCraft screenshots) — **Multi-select** and **Multi checkbox** use the same Label / Stored value options editor as Dropdown (Multi checkbox keeps its per-option width), plus **Validation → Min selections / Max selections** (stored in `minLength`/`maxLength`). Answers save stored values; fewer/more ticks than the bounds show "Select at least N options for `<Label>`." / "Select at most N …" / "Select between A and B …". Multi checkbox has no Placeholder.
10. **fbe.AC10** — A new **Single choice** field type (palette: Choices, "Radio buttons, pick one") — Label, Help text, Required, Options with Label / Stored value (+ per-option width), Default selection; no Placeholder. Renders as radio buttons, saves the stored value, and can be a "Show this field only when…" trigger (conditions match the stored value). Existing Checkbox-with-options fields are unchanged.
11. **fbe.AC11** — Help text and Required show the captions "Extra guidance shown below the label." and "Respondents must answer this field." on every input type; the type card hints read Multi-select "Dropdown, pick several", Multi Checkbox "Checkboxes, pick several".

## Unit Test Cases (spec-derived)
| Test ID | AC | Scenario | Expected |
|---|---|---|---|
| fbe.UT01 | AC1 | Preview, page 1 has an empty required field | Next disabled; filling it enables Next |
| fbe.UT02 | AC1 | Preview, hidden conditional required field | Does not block Next |
| fbe.UT03 | AC2 | `FieldTypePalette` with `activeType='textarea'` | Long text button shows the check icon, others "+" |
| fbe.UT04 | AC3 | `getVisibleFieldControls('textarea')` + schema with `minLength: 5` | `textLength` shown; "abc" fails with the min message |
| fbe.UT05 | AC4 | schema for phone `+91`, min 10 max 10 | "+91 98765 43210" passes; "+91 12345" fails "must have 10 digits" |
| fbe.UT06 | AC4 | schema for phone, no code, no bounds | 7–15 digits pass; 6 fail |
| fbe.UT07 | AC4 | `splitPhoneValue` / `joinPhoneValue` | round-trips code + number; legacy value without code stays as number |
| fbe.UT08 | AC5 | `getVisibleFieldControls('image')` | placeholder hidden, `imageDocuments` shown |
| fbe.UT09 | AC6 | schema, required image field with 2 documents | one image → error; two → pass |
| fbe.UT10 | AC6 | schema, image field without documents, image with blank name | error "Name every image" |
| fbe.UT11 | AC6 | `checkImageFile` | rejects `image/gif` and > limit, accepts PNG within limit |
| fbe.UT13 | AC8 | `optionValueSlug('Yes, please!')` / `fieldOptionEntries` without and with `optionValues` | `yes-please`; value = label when none stored |
| fbe.UT14 | AC8 | `optionLabelFor(field, 'yes')` | `Yes`; unknown value returned as-is |
| fbe.UT15 | AC9 | schema, multiselect min 2 max 3 | 1 → "Select at least 2…" style range message; 2 → pass; 4 → fail |
| fbe.UT16 | AC10 | schema + default for `radio` with stored values | default = defaultOption when it is a stored value; required empty → error |
| fbe.UT17 | AC10 | `isFieldVisible` with a radio trigger saving `no` | dependent shown when value `no` |
| fbe.UT12 | AC4/AC5 | `toFrontendField` | maps `IMAGE`, `countryCode`, `optionImageUrls`, `maxFileSizeMb` |

## Explicitly Out of Scope
- Thumbnails for previously uploaded images on the **public** registration page after a resume (public users cannot read private images); they see the file name with a check mark.
- Clean-up of uploaded images that end up unused (replaced/removed before submit) — tracked as a follow-up.
- Sending image files to Business Suite; the sync payload carries `"<document>: <file name>"` text only.
- The existing File upload field stays a placeholder.

## Non-Functional Constraints (from constitution.md)
- lucide-react icons only; shadcn/Radix primitives only.
- No tokens or files in `localStorage`; images fetched for viewing via `authFetch` → object URL, revoked on close.
- Respondent images are never placed under the public `/uploads` path.
