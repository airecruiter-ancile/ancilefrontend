# Ancile BM Frontend — RTK Query API Patterns

_This file is auto-loaded into every Claude Code session for this project._

## How the API layer works

`src/lib/api/baseApi.ts` creates a `baseApi` using `fetchBaseQuery` pointed at `/api/v1/`. Every response goes through `baseQueryWithEnvelopeUnwrap` which:
1. Strips the outer `{ success, statusCode, message, data }` envelope from the backend
2. Intercepts `FETCH_ERROR` (backend unreachable) → dispatches `sessionCleared()` + redirects to `/login`
3. Intercepts `401` → same logout flow

**`transformResponse` always receives the unwrapped `data` value** — not the outer envelope.

## Standard endpoint pattern

```typescript
// src/features/products/api.ts (main API file — most endpoints live here)
const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // ── Query ────────────────────────────────────────────────────────────────
    getItems: build.query<Item[], void>({
      query: () => 'items',
      // Backend may return array directly OR paginated envelope { data, total, ... }
      transformResponse: (raw: BackendPageResult<BackendItem> | BackendItem[]) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map(toFrontendItem);
      },
      providesTags: [{ type: 'Item', id: 'LIST' }],
    }),

    // ── Mutation ─────────────────────────────────────────────────────────────
    createItem: build.mutation<Item, CreateItemArgs>({
      query: ({ ...body }) => ({
        url: 'items',
        method: 'POST',
        body: {
          name: body.name,
          ...(body.description !== undefined && { description: body.description }),
        },
      }),
      transformResponse: (raw: BackendItem) => toFrontendItem(raw),
      invalidatesTags: [{ type: 'Item', id: 'LIST' }],
    }),
  }),
});
```

## Backend response shapes

```typescript
// Paginated envelope (many list endpoints)
interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Backend Plan shape
interface BackendPlan {
  id: string;           // UUID
  planId: number;       // SERIAL surrogate key
  productId: number;    // numeric FK to Product
  name: string;
  description: string | null;
  planType: 'monthly' | 'annual';
  price: string | number;
  usageLimits: Record<string, unknown> | null;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  planFeatures?: { feature: { id: string; name: string; description: string | null } }[];
}
```

## Product ID mapping

The backend uses UUID primary keys; the frontend uses semantic string IDs (`'manual-recruitment'`, `'ai-recruitment'`, etc.). The mapping is:

```typescript
// src/features/products/api.ts
export const BACKEND_PRODUCT_IDS: Record<ProductId, string> = {
  'manual-recruitment': 'a1b2c3d4-e5f6-4789-abcd-000000000001',
  'ai-recruitment':     'a1b2c3d4-e5f6-4789-abcd-000000000002',
  'video-interview':    'a1b2c3d4-e5f6-4789-abcd-000000000003',
  'complete-suite':     'a1b2c3d4-e5f6-4789-abcd-000000000004',
};
```

Always use `BACKEND_PRODUCT_IDS[productId]` when calling backend endpoints that need a product UUID.

## Packages (currently mocked)

`getPackages` uses `queryFn` returning mock data from `src/lib/api/mockDb.ts`. When the backend `/api/v1/packages` endpoint is live, replace with a standard `query: () => 'packages'` + `transformResponse`.

## Cache tag types (registered in baseApi)

`'Product' | 'Plan' | 'Package' | 'Feature' | 'Customer' | 'Subscription' | 'Invoice' | 'WebhookEvent' | 'BillingKpis' | 'Staff' | 'Role' | 'RegistrationRequest' | 'FormTemplate' | 'Settings' | 'Activity' | 'Dashboard'`

## Error handling in components

```typescript
const { data = [], isLoading, isError, refetch } = useGetItemsQuery();
// Always provide default [] to avoid undefined in data prop
// Pass isError + errorState + emptyState to DataTable (mandatory)
```

## Dispatch toast notifications

```typescript
import { useAppDispatch } from '@/lib/store';
import { showToast } from '@/features/toast/toastSlice';

dispatch(showToast({
  variant: 'success',        // 'success' | 'info' | 'warning' | 'destructive'
  title: 'Saved',
  description: 'Package updated successfully.',
}));
```
