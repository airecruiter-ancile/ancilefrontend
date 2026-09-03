# Plan: split external registration's Select Product into product-only + package steps

Spec: `.ai-context/specs/external-client-registration.spec.md` (Revision 2026-09-03)

## Tasks

1. **`schemas.ts`**: add `externalPackageSchema` (mirrors `onboarding/schemas.ts`'s `planSchema` exactly — composite `planId` key `${packageId}:${cycle}`, same required-message wording). Simplify `externalBillingSchema` to `{ billingEmail }` only, drop `billingCycle`/`EXTERNAL_BILLING_CYCLES` usage there (cycle enum itself still needed — move/keep for the package step's price-type mapping).
2. **`types.ts`**: `ProductSelection` → `{ productId, backendProductId, productName }` only (drop `packageId`/`packageName`/`pricing`). New `PackageSelection` → `{ packageId, packageName, billingCycle, price }`. `ExternalDraft` gains `package?: PackageSelection`. `EXTERNAL_STEPS` gains `{ key: 'package', label: 'Select Package', title: 'Select Package' }` after `'product'`.
3. **`SelectProductStep.tsx`**: delete the `useGetExternalProductPricingQuery` fetch, `priceFor`, `disabled={!found}`, and the "Pricing unavailable" text — every active product renders selectable, mirroring `onboarding/steps/ProductsStep.tsx`'s card body (name + description, no price line). Keep the existing single-select-card visual style (this flow is one-product, unlike internal's multi-select toggle grid).
4. **New `SelectPackageStep.tsx`**: mirror `onboarding/steps/PlanStep.tsx` almost verbatim, adapted to a single `backendProductId` instead of an array: `useGetExternalPackagesByProductsQuery({ productIds: [backendProductId], productType: 'INDIVIDUAL' })`, same `packageOptions` derivation (one card per pricing entry), same radiogroup card UI, same empty-state handling (no individual package found → message + back, not a silent dead end).
5. **`BillingDetailsStep.tsx`**: remove the billing-cycle `<Select>` block and its `Controller`; keep billing email input + summary, reading cycle/package/price from the new `PackageSelection` prop instead of `product.pricing`.
6. **`ExternalRegistrationPage.tsx`**: insert the `'package'` case between `'product'` and `'billing'`; `SelectProductStep`'s `onSubmit` now just stores `draft.product` and goes to `'package'`; the new case stores `draft.package` and goes to `'billing'`; `'billing'` case's `submitPlan` call reads `planId`/`billingCycle` from `draft.package` instead of `draft.product`/`values.billingCycle`.
7. **`api.ts`**: remove `getExternalProductPricing` endpoint + `useGetExternalProductPricingQuery` export (no remaining caller after step 3).
8. **Verification** (test-first per the known-gap convention — write these assertions down before implementing, confirm by hand/tsc after):
   - Every active product (including Manual Recruitment / Video Interview, which broke today) is selectable on the product step with zero network calls beyond `getExternalProducts`.
   - Selecting a product with no `INDIVIDUAL` package shows the package step's empty state, not a silently-disabled prior screen.
   - Selecting a product with an individual package shows one card per priced billing cycle, matches `PlanStep`'s existing behavior 1:1 for a single-product input.
   - `submitExternalPlan`'s body (`planId`, `billingCycle`) is unchanged in shape — only where the frontend sources those two values changes.
   - `npm run type-check` / `tsc --noEmit` clean, `npm run lint` clean.
9. **BRD addendum**: note the fix under whichever BRD entry covers external self-registration (check BRD.md for the entry number before writing).
