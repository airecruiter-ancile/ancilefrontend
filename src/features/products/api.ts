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

interface BackendPlan {
  id: string;
  planId: number;
  productId: number;
  name: string;
  description: string | null;
  monthlyPrice: string | number;
  annualPrice: string | number;
  usageLimits: Record<string, unknown> | null;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
}

// ---- ID mapping -------------------------------------------------------------
// Stable seed UUIDs — must match prisma/migrations/.../migration.sql seed values.

export const BACKEND_PRODUCT_IDS: Record<ProductId, string> = {
  'manual-recruitment': 'a1b2c3d4-e5f6-4789-abcd-000000000001',
  'ai-recruitment':     'a1b2c3d4-e5f6-4789-abcd-000000000002',
  'video-interview':    'a1b2c3d4-e5f6-4789-abcd-000000000003',
};

// Numeric product_id (SERIAL surrogate) → frontend ProductId.
// Values 1/2/3 are assigned by SERIAL in migration seed order.
const NUMERIC_TO_FRONTEND_PRODUCT_ID: Record<number, ProductId> = {
  1: 'manual-recruitment',
  2: 'ai-recruitment',
  3: 'video-interview',
};

const UUID_TO_FRONTEND_PRODUCT_ID: Record<string, ProductId> = {
  'a1b2c3d4-e5f6-4789-abcd-000000000001': 'manual-recruitment',
  'a1b2c3d4-e5f6-4789-abcd-000000000002': 'ai-recruitment',
  'a1b2c3d4-e5f6-4789-abcd-000000000003': 'video-interview',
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
    monthlyPrice: Number(p.monthlyPrice),
    annualPrice: Number(p.annualPrice),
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
      transformResponse: (raw: BackendProduct[]) => raw.map(toFrontendProduct),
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
    getPlans: build.query<Plan[], ProductId[]>({
      queryFn: async (productIds, _api, _extra, fetchWithBQ) => {
        if (productIds.length === 0) return { data: [] };
        const allPlans: Plan[] = [];
        for (const productId of productIds) {
          const backendId = BACKEND_PRODUCT_IDS[productId];
          const result = await fetchWithBQ(`products/${backendId}/plans`);
          if (!result.error && Array.isArray(result.data)) {
            allPlans.push(...(result.data as BackendPlan[]).map(toFrontendPlan));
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
  useGetPlansQuery,
  useGetPackagesQuery,
} = productsApi;
