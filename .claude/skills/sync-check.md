---
description: Check alignment between frontend RTK Query API types and backend NestJS DTOs. Flags enum mismatches, field name differences, and missing/extra optional fields.
allowed-tools: Glob, Grep, Read, Bash(npx tsc --noEmit*)
---

Perform an API contract alignment check between the frontend and backend.

## Steps

1. Read `src/features/products/api.ts` — focus on `BackendPlan`, `BackendPlanWithProduct`, `BackendProduct`, `BackendFeature` interfaces and all `CreatePlanArgs`, `UpdatePlanArgs`, `CreateProductArgs`, `UpdateProductArgs` types.

2. Read all DTO files in `c:/project/ancile/ancilebackend/src/modules/`:
   - `products/dto/create-plan.dto.ts`
   - `products/dto/update-plan.dto.ts`
   - `products/dto/create-product.dto.ts`
   - `products/dto/update-product.dto.ts`
   - `packages/dto/create-package.dto.ts`
   - `packages/dto/update-package.dto.ts`
   - `packages/dto/package-response.dto.ts`

3. For each frontend type, check against its backend counterpart:
   - **Field names** — exact camelCase match?
   - **Enum values** — frontend literals match backend Prisma enum `@map()` values?
   - **Required vs optional** — frontend `?` matches backend `@IsOptional()`?
   - **Types** — frontend `string | number` where backend sends one type is OK; frontend `string` where backend sends `number` is a bug

4. Run `npx tsc --noEmit` and include result.

## Output

```
✓ BackendPlan — aligned (all fields match)
✗ CreatePlanArgs.planType — frontend sends 'MONTHLY'|'ANNUAL' but backend PlanType enum maps to 'monthly'|'annual' — fix: lowercase values in frontend
✓ UpdatePlanArgs — aligned
```

Finish with: "N mismatches found. TypeScript: clean / N errors."
