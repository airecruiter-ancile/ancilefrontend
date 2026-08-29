# Ancile BM Frontend — Project Stack & Key Conventions

_This file is auto-loaded into every Claude Code session for this project._

## Tech Stack (non-negotiable — do not deviate)

| Layer | Choice | Notes |
|---|---|---|
| Framework | React 18 + TypeScript | Strict mode, no class components |
| Build | Vite + `tsconfig.app.json` | `moduleResolution: bundler` |
| Styling | Tailwind CSS + shadcn/ui | CSS variables in `src/index.css` |
| Icons | **lucide-react only** | No other icon libs; no inline SVG per-icon |
| State | Redux Toolkit (cross-page) / component state (local) | |
| Data fetching | RTK Query via `fetchBaseQuery` | Real HTTP; `baseQueryWithEnvelopeUnwrap` strips `{ success, statusCode, message, data }` envelope |
| Forms | React Hook Form + Zod resolvers | |
| Typography | Custom CSS utilities in `src/index.css @layer components` | See below |

## Typography utility classes (always use these — never raw Tailwind for text)

| Class | Use |
|---|---|
| `.page-title` | H1 page title |
| `.page-desc` | Subtitle / description below title |
| `.kpi-value` | Large number on KPI tiles |
| `.kpi-label` | Small label on KPI tiles |
| `.detail-label` | Label in detail panels |
| `.detail-value` | Value in detail panels |
| `.breadcrumb-text` | Breadcrumb link text |
| `.card-title` | Card / section heading |

## Directory structure

```
src/
  features/<domain>/
    <Page>.tsx          ← page component
    api.ts              ← RTK Query endpoints (injectEndpoints on baseApi)
    components/         ← domain-specific components
  components/
    TableStates.tsx     ← TableError + TableEmpty (required on ALL table pages)
    ui/                 ← shadcn/ui primitives
  types/domain.ts       ← shared domain types
  lib/
    api/
      baseApi.ts        ← fetchBaseQuery + envelope unwrap + 401 → logout
      mockDb.ts         ← mock data (packages still mocked here)
    store/              ← Redux store + typed hooks
```

## Mandatory patterns on every table page

```tsx
const { data = [], isLoading, isError, refetch } = useGetXQuery();

<DataTable
  data={data}
  columns={columns}
  isLoading={isLoading}
  isError={isError}
  errorState={<TableError entity="items" onRetry={refetch} />}
  emptyState={<TableEmpty entity="items" onRetry={refetch} />}
/>
```

## Toast variants (valid values only)

`'success' | 'info' | 'warning' | 'destructive'` — **`'error'` does not exist and causes a TypeScript error**

## Button label conventions (per BRD-006)

| Action | Label |
|---|---|
| Create product | "Add Product" |
| Create package/plan | "Add Package" |
| Create form template | "Add Form" |
| Create staff | "Add Internal Staff" |
| Create role | "Create Role" |

## Backend cross-reference

| Item | Path |
|---|---|
| Backend repo | `c:/project/ancile/ancilebackend` |
| Backend BRD | `ancilebackend/.ai-context/BRD.md` |
| Backend specs | `ancilebackend/.ai-context/specs/` |
| Frontend OpenAPI contract | `.ai-context/specs/packages-api.swagger.yaml` |
| Backend product IDs | `src/features/products/api.ts` → `BACKEND_PRODUCT_IDS` |
