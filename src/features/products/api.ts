import { baseApi } from '@/lib/api/baseApi';
import { packages } from '@/lib/api/mockDb';
import type { Package, Plan, Product, ProductId } from '@/types/domain';

// ---- Backend response shapes -----------------------------------------------

interface BackendProduct {
  id: string;
  productId: number;
  productCode: string;
  productType: 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE';
  name: string;
  description: string | null;
  logoUrl: string | null;
  version: string | null;
  productKey: string | null;
  syncEndpoint: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

interface BackendProductWithSecret extends BackendProduct {
  productSecret: string;
}

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface BackendPlan {
  id: string;
  planId: number;
  productId: number;
  name: string;
  description: string | null;
  planType: 'monthly' | 'annual';
  price: string | number;
  usageLimits: Record<string, unknown> | null;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
}

interface BackendPlanWithProduct extends BackendPlan {
  product: { id: string };
}

// ---- ID mapping -------------------------------------------------------------
// Stable seed UUIDs — must match prisma/migrations/.../migration.sql seed values.

export const BACKEND_PRODUCT_IDS: Record<ProductId, string> = {
  'manual-recruitment': 'a1b2c3d4-e5f6-4789-abcd-000000000001',
  'ai-recruitment':     'a1b2c3d4-e5f6-4789-abcd-000000000002',
  'video-interview':    'a1b2c3d4-e5f6-4789-abcd-000000000003',
  'complete-suite':     'a1b2c3d4-e5f6-4789-abcd-000000000004',
};

// Numeric product_id (SERIAL surrogate) → frontend ProductId.
const NUMERIC_TO_FRONTEND_PRODUCT_ID: Record<number, ProductId> = {
  1: 'manual-recruitment',
  2: 'ai-recruitment',
  3: 'video-interview',
  4: 'complete-suite',
};

const UUID_TO_FRONTEND_PRODUCT_ID: Record<string, ProductId> = {
  'a1b2c3d4-e5f6-4789-abcd-000000000001': 'manual-recruitment',
  'a1b2c3d4-e5f6-4789-abcd-000000000002': 'ai-recruitment',
  'a1b2c3d4-e5f6-4789-abcd-000000000003': 'video-interview',
  'a1b2c3d4-e5f6-4789-abcd-000000000004': 'complete-suite',
};

function toFrontendProductId(backendUuid: string): ProductId {
  return UUID_TO_FRONTEND_PRODUCT_ID[backendUuid] ?? (backendUuid as ProductId);
}

// Fields the backend doesn't store — derived from product_code.
const PRODUCT_META: Record<
  string,
  Pick<Product, 'usageMetric' | 'executionSystem' | 'funnel'>
> = {
  MANUAL_RECRUITMENT: {
    usageMetric: 'unlimited',
    executionSystem: 'ATS',
    funnel: 'bundled',
  },
  AI_RECRUITMENT: {
    usageMetric: 'ai_credits',
    executionSystem: 'ATS',
    funnel: 'bundled',
  },
  VIDEO_INTERVIEW: {
    usageMetric: 'video_sessions',
    executionSystem: 'ATS',
    funnel: 'bundled',
  },
  COMPLETE_SUITE: {
    usageMetric: 'unlimited',
    executionSystem: 'ATS',
    funnel: 'bundled',
  },
};

function toFrontendProduct(p: BackendProduct): Product {
  const meta = PRODUCT_META[p.productCode] ?? {
    usageMetric: 'unlimited' as const,
    executionSystem: 'ATS' as const,
    funnel: 'bundled' as const,
  };
  return {
    id: toFrontendProductId(p.id),
    backendId: p.id,
    name: p.name,
    productCode: p.productCode,
    description: p.description ?? '',
    logoUrl: p.logoUrl ?? undefined,
    version: p.version ?? undefined,
    productKey: p.productKey ?? undefined,
    syncEndpoint: p.syncEndpoint ?? undefined,
    productType: p.productType,
    usageMetric: meta.usageMetric,
    executionSystem: meta.executionSystem,
    funnel: meta.funnel,
    status: p.status === 'ACTIVE' ? 'active' : 'inactive',
    activeSubscriberCount: 0,
  };
}

function extractUsageLimit(limits: Record<string, unknown> | null): number | 'unlimited' {
  if (!limits) return 'unlimited';
  const val = limits['limit'] ?? limits['max'] ?? limits['usageLimit'];
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const n = parseInt(val, 10);
    return isNaN(n) ? 'unlimited' : n;
  }
  return 'unlimited';
}

function toFrontendPlan(p: BackendPlan): Plan {
  return {
    id: p.id,
    productId: NUMERIC_TO_FRONTEND_PRODUCT_ID[p.productId] ?? ('manual-recruitment' as ProductId),
    name: p.name,
    planType: p.planType,
    price: Number(p.price),
    usageLimit: extractUsageLimit(p.usageLimits),
    status: p.status === 'ACTIVE' ? 'active' : p.status === 'ARCHIVED' ? 'archived' : 'inactive',
  };
}

// ---- Mutation arg types -----------------------------------------------------

export interface CreateProductArgs {
  name: string;
  productCode: string;
  description?: string;
  logo?: File;
  version?: string;
  syncEndpoint?: string;
  productType?: 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE';
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface CreateProductResult {
  product: Product;
  productKey: string;
  productSecret: string;
}

export interface UpdateProductArgs {
  backendId: string;
  name?: string;
  description?: string;
  logo?: File;
  version?: string;
  syncEndpoint?: string;
  productType?: 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE';
  status?: 'ACTIVE' | 'INACTIVE';
}

// ---- API slice --------------------------------------------------------------

const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getProducts: build.query<Product[], void>({
      query: () => 'products',
      transformResponse: (raw: BackendPageResult<BackendProduct> | BackendProduct[]) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map(toFrontendProduct);
      },
      providesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    getProductById: build.query<Product, string>({
      query: (backendId) => `products/${backendId}`,
      transformResponse: (raw: BackendProduct) => toFrontendProduct(raw),
      providesTags: (_result, _error, backendId) => [{ type: 'Product', id: backendId }],
    }),

    createProduct: build.mutation<CreateProductResult, CreateProductArgs>({
      query: (args) => {
        const fd = new FormData();
        fd.append('name', args.name);
        fd.append('productCode', args.productCode);
        if (args.description) fd.append('description', args.description);
        if (args.logo) fd.append('logo', args.logo);
        if (args.version) fd.append('version', args.version);
        if (args.syncEndpoint) fd.append('syncEndpoint', args.syncEndpoint);
        if (args.productType) fd.append('productType', args.productType);
        if (args.status) fd.append('status', args.status);
        return { url: 'products', method: 'POST', body: fd };
      },
      transformResponse: (raw: BackendProductWithSecret): CreateProductResult => ({
        product: toFrontendProduct(raw),
        productKey: raw.productKey ?? '',
        productSecret: raw.productSecret,
      }),
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    updateProduct: build.mutation<Product, UpdateProductArgs>({
      query: ({ backendId, ...args }) => {
        const fd = new FormData();
        if (args.name !== undefined) fd.append('name', args.name);
        if (args.description !== undefined) fd.append('description', args.description);
        if (args.logo) fd.append('logo', args.logo);
        if (args.version !== undefined) fd.append('version', args.version);
        if (args.syncEndpoint !== undefined) fd.append('syncEndpoint', args.syncEndpoint);
        if (args.productType !== undefined) fd.append('productType', args.productType);
        if (args.status !== undefined) fd.append('status', args.status);
        return { url: `products/${backendId}`, method: 'PATCH', body: fd };
      },
      transformResponse: (raw: BackendProduct) => toFrontendProduct(raw),
      invalidatesTags: (_result, _error, { backendId }) => [
        { type: 'Product', id: backendId },
        { type: 'Product', id: 'LIST' },
      ],
    }),

    // Fetches plans for the given set of frontend product IDs by calling the
    // backend once per product UUID and merging the results.
    getAllPlans: build.query<Plan[], void>({
      query: () => 'products/plans',
      transformResponse: (raw: BackendPlanWithProduct[] | BackendPageResult<BackendPlanWithProduct>) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map((p) => ({
          ...toFrontendPlan(p),
          productId: toFrontendProductId(p.product.id),
        }));
      },
      providesTags: [{ type: 'Plan', id: 'LIST' }],
    }),

    getPlans: build.query<Plan[], string[]>({
      queryFn: async (productIds, _api, _extra, fetchWithBQ) => {
        if (productIds.length === 0) return { data: [] };
        const allPlans: Plan[] = [];
        for (const productId of productIds) {
          const backendId = BACKEND_PRODUCT_IDS[productId as ProductId] ?? productId;
          const result = await fetchWithBQ(`products/${backendId}/plans`);
          if (!result.error) {
            const raw = result.data as BackendPageResult<BackendPlan> | BackendPlan[];
            const list = Array.isArray(raw) ? raw : (raw?.data ?? []);
            allPlans.push(...list.map(toFrontendPlan));
          }
        }
        return { data: allPlans };
      },
      providesTags: [{ type: 'Plan', id: 'LIST' }],
    }),

    getPackages: build.query<Package[], void>({
      queryFn: () => Promise.resolve({ data: packages }),
      providesTags: [{ type: 'Package', id: 'LIST' }],
    }),
  }),
});

export const {
  useGetProductsQuery,
  useGetProductByIdQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useGetAllPlansQuery,
  useGetPlansQuery,
  useGetPackagesQuery,
} = productsApi;
