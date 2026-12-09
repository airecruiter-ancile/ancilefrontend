# Plan: form-builder-field-enhancements

Derived from `.ai-context/specs/form-builder-field-enhancements.spec.md`. Backend half: `ancilebackend/.ai-context/plans/form-image-upload.plan.md`.

1. **Types/API** — `FormFieldType` + `'image'`; `FormField.countryCode`, `optionImageUrls`, `maxFileSizeMb`; `toFrontendField`, add/update field args; mutations `uploadFormExampleImage`, `uploadFormImage`; plain-fetch `uploadExternalFormImage`, `fetchFormImage` (Bearer, like `downloadInvoicePdf`), `formExampleImageSrc`.
2. **Helpers** — `phoneField.ts` (country list, split/join, digit count/bounds/message); `formImages.ts` (answer types, `FormImageUploadContext`, local uploader for Preview, `checkImageFile`, `imageAnswerProblem`); `formImageUploaders.ts` (staff hook, public uploader).
3. **Fill-out** — `dynamicFields.tsx`: phone digits rule, Long text min, image schema (incl. conditional-required path), phone prefix input, image field via `ImageUploadInput.tsx`. Hosts provide the uploader: ProductFormStep / EditFormResponseDialog (staff), ProductInfoStep (public).
4. **Editor** — palette tick + Image upload entry; properties: Long text Min, Phone country code + digits, Image documents (example image, reorder, remove) + Image rules; Preview dialog body becomes `FormPreview.tsx` (same hooks as ProductInfoStep: pagination, completion, clear-hidden); old static `PreviewField` removed.
5. **Client detail** — image answers listed with View (authenticated fetch → object URL, revoked on close).
6. **Tests** — UT01–UT12 (FormPreview, palette, controls, schema, phone/image helpers, API mapping).
