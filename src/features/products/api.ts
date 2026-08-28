import { baseApi } from '@/lib/api/baseApi';
import { packages } from '@/lib/api/mockDb';
import type { DataRequirement, Feature, Package, Plan, Product, ProductId } from '@/types/domain';

// ---- Backend response shapes -----------------------------------------------

interface BackendProduct {
  id: string;
  productId: number;
  productCode: string;
  name: string;
  description: string | null;
  productKey: string | null;
  productSecretHash: string | null;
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

interface BackendPlanFeature {
  feature: { id: string; name: string; description: string | null };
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
  planFeatures?: BackendPlanFeature[];
}

interface BackendPlanWithProduct extends BackendPlan {
  product: { id: string };
}

interface BackendFeature {
  id: string;
  featureId: number;
  productId: number;
  name: string;
  description: string | null;
}

interface BackendDataRequirement {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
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

function toFrontendProduct(p: BackendProduct): Product {
  return {
    id: toFrontendProductId(p.id),
    backendId: p.id,
    numericId: p.productId,
    name: p.name,
    productCode: p.productCode,
    description: p.description ?? '',
    productKey: p.productKey ?? undefined,
    productSecretHash: p.productSecretHash ?? undefined,
    usageMetric: 'unlimited',
    executionSystem: 'ATS',
    funnel: 'bundled',
    status: p.status === 'ACTIVE' ? 'active' : 'inactive',
    activeSubscriberCount: 0,
  };
}

function extractUsageLimit(limits: Record<string, unknown> | null): number | 'unlimited' {
  if (!limits) return 'unlimited';
  const val = limits['limitPerMonth'] ?? limits['limit'] ?? limits['max'] ?? limits['usageLimit'];
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const n = parseInt(val, 10);
    return isNaN(n) ? 'unlimited' : n;
  }
  return 'unlimited';
}

function toFrontendPlan(p: BackendPlan): Plan {
  const limits = p.usageLimits;
  return {
    id: p.id,
    productId: NUMERIC_TO_FRONTEND_PRODUCT_ID[p.productId] ?? ('manual-recruitment' as ProductId),
    name: p.name,
    planType: p.planType,
    price: Number(p.price),
    usageLimit: extractUsageLimit(limits),
    ...(p.description !== null && p.description !== undefined && { description: p.description }),
    ...(limits && typeof limits['metric'] === 'string' && limits['metric'] ? { metricName: limits['metric'] as string } : {}),
    ...(limits && typeof limits['limitPerMonth'] === 'number' ? { limitPerMonth: limits['limitPerMonth'] as number } : {}),
    ...(limits && typeof limits['overagePolicy'] === 'string' && limits['overagePolicy'] ? { overagePolicy: limits['overagePolicy'] as string } : {}),
    ...(p.planFeatures?.length ? { featureIds: p.planFeatures.map((pf) => pf.feature.id) } : {}),
    status: p.status === 'ACTIVE' ? 'active' : p.status === 'ARCHIVED' ? 'archived' : 'inactive',
  };
}

function toFrontendFeature(f: BackendFeature): Feature {
  return {
    id: f.id,
    featureId: f.featureId,
    productId: f.productId.toString(),
    name: f.name,
    description: f.description ?? undefined,
  };
}

function toFrontendDataRequirement(d: BackendDataRequirement): DataRequirement {
  return {
    id: d.id,
    code: d.code ?? undefined,
    name: d.name,
    description: d.description ?? undefined,
  };
}

// ---- Mutation arg types -----------------------------------------------------

export interface CreateProductArgs {
  name: string;
  description?: string;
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
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface RegenerateKeyResult {
  productKey: string;
}

export interface RegenerateSecretResult {
  productSecret: string;
}

export interface CreatePlanArgs {
  productBackendId: string;
  name: string;
  planType: 'MONTHLY' | 'ANNUAL';
  price: number;
  description?: string;
  metricName?: string;
  limitPerMonth?: number;
  overagePolicy?: string;
  featureIds?: string[];
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface UpdatePlanArgs {
  productBackendId: string;
  planId: string;
  name?: string;
  description?: string;
  price?: number;
  metricName?: string;
  limitPerMonth?: number;
  overagePolicy?: string;
  featureIds?: string[];
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
}

export interface CreateFeatureArgs {
  productBackendId: string;
  name: string;
  description?: string;
}

export interface UpdateFeatureArgs {
  productBackendId: string;
  featureId: string;
  name?: string;
  description?: string;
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
      query: (args) => ({
        url: 'products',
        method: 'POST',
        body: {
          name: args.name,
          ...(args.description !== undefined && { description: args.description }),
          ...(args.status !== undefined && { status: args.status }),
        },
      }),
      transformResponse: (raw: BackendProductWithSecret): CreateProductResult => ({
        product: toFrontendProduct(raw),
        productKey: raw.productKey ?? '',
        productSecret: raw.productSecret,
      }),
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    regenerateProductKey: build.mutation<RegenerateKeyResult, number>({
      query: (numericId) => ({
        url: `products/${numericId}/regenerate-key`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    regenerateProductSecret: build.mutation<RegenerateSecretResult, number>({
      query: (numericId) => ({
        url: `products/${numericId}/regenerate-secret`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    updateProduct: build.mutation<Product, UpdateProductArgs>({
      query: ({ backendId, ...args }) => ({
        url: `products/${backendId}`,
        method: 'PATCH',
        body: {
          ...(args.name !== undefined && { name: args.name }),
          ...(args.description !== undefined && { description: args.description }),
          ...(args.status !== undefined && { status: args.status }),
        },
      }),
      transformResponse: (raw: BackendProduct) => toFrontendProduct(raw),
      invalidatesTags: (_result, _error, { backendId }) => [
        { type: 'Product', id: backendId },
        { type: 'Product', id: 'LIST' },
      ],
    }),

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

    createPlan: build.mutation<Plan, CreatePlanArgs>({
      query: ({ productBackendId, ...body }) => ({
        url: `products/${productBackendId}/plans`,
        method: 'POST',
        body: {
          name: body.name,
          planType: body.planType,
          price: body.price,
          ...(body.description !== undefined && { description: body.description }),
          ...(body.metricName !== undefined && { metricName: body.metricName }),
          ...(body.limitPerMonth !== undefined && { limitPerMonth: body.limitPerMonth }),
          ...(body.overagePolicy !== undefined && { overagePolicy: body.overagePolicy }),
          ...(body.featureIds !== undefined && { featureIds: body.featureIds }),
          ...(body.status !== undefined && { status: body.status }),
        },
      }),
      transformResponse: (raw: BackendPlan) => toFrontendPlan(raw),
      invalidatesTags: [{ type: 'Plan', id: 'LIST' }],
    }),

    updatePlan: build.mutation<Plan, UpdatePlanArgs>({
      query: ({ productBackendId, planId, ...body }) => ({
        url: `products/${productBackendId}/plans/${planId}`,
        method: 'PATCH',
        body: {
          ...(body.name !== undefined && { name: body.name }),
          ...(body.description !== undefined && { description: body.description }),
          ...(body.price !== undefined && { price: body.price }),
          ...(body.metricName !== undefined && { metricName: body.metricName }),
          ...(body.limitPerMonth !== undefined && { limitPerMonth: body.limitPerMonth }),
          ...(body.overagePolicy !== undefined && { overagePolicy: body.overagePolicy }),
          ...(body.featureIds !== undefined && { featureIds: body.featureIds }),
          ...(body.status !== undefined && { status: body.status }),
        },
      }),
      transformResponse: (raw: BackendPlan) => toFrontendPlan(raw),
      invalidatesTags: [{ type: 'Plan', id: 'LIST' }],
    }),

    getPackages: build.query<Package[], void>({
      queryFn: () => Promise.resolve({ data: packages }),
      providesTags: [{ type: 'Package', id: 'LIST' }],
    }),

    getFeatures: build.query<Feature[], number>({
      query: (numericProductId) => `products/${numericProductId}/features`,
      transformResponse: (raw: BackendFeature[]) => raw.map(toFrontendFeature),
      providesTags: (_result, _error, numericProductId) => [
        { type: 'Feature' as const, id: numericProductId },
      ],
    }),

    getFeaturesForProducts: build.query<Feature[], number[]>({
      queryFn: async (numericIds, _api, _extra, fetchWithBQ) => {
        if (numericIds.length === 0) return { data: [] };
        const allFeatures: Feature[] = [];
        const seenIds = new Set<string>();
        for (const numericId of numericIds) {
          if (!numericId) continue;
          const result = await fetchWithBQ(`products/${numericId}/features`);
          if (!result.error) {
            const raw = result.data as BackendFeature[];
            for (const f of raw.map(toFrontendFeature)) {
              if (!seenIds.has(f.id)) {
                seenIds.add(f.id);
                allFeatures.push(f);
              }
            }
          }
        }
        return { data: allFeatures };
      },
      providesTags: (_result, _error, numericIds) =>
        numericIds.map((id) => ({ type: 'Feature' as const, id })),
    }),

    getDataRequirements: build.query<DataRequirement[], number>({
      query: (numericProductId) => `products/${numericProductId}/data-requirements`,
      transformResponse: (raw: BackendDataRequirement[]) => raw.map(toFrontendDataRequirement),
      providesTags: (_result, _error, numericProductId) => [
        { type: 'Feature' as const, id: `dr-${numericProductId}` },
      ],
    }),

    addFeature: build.mutation<Feature, CreateFeatureArgs>({
      query: ({ productBackendId, ...body }) => ({
        url: `products/${productBackendId}/features`,
        method: 'POST',
        body,
      }),
      transformResponse: (raw: BackendFeature) => toFrontendFeature(raw),
      invalidatesTags: () => [{ type: 'Feature' as const }],
    }),

    updateFeature: build.mutation<Feature, UpdateFeatureArgs>({
      query: ({ productBackendId, featureId, ...body }) => ({
        url: `products/${productBackendId}/features/${featureId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (raw: BackendFeature) => toFrontendFeature(raw),
      invalidatesTags: () => [{ type: 'Feature' as const }],
    }),

    deleteFeature: build.mutation<void, { productBackendId: string; featureId: string }>({
      query: ({ productBackendId, featureId }) => ({
        url: `products/${productBackendId}/features/${featureId}`,
        method: 'DELETE',
      }),
      invalidatesTags: () => [{ type: 'Feature' as const }],
    }),
  }),
});

export const {
  useGetProductsQuery,
  useGetProductByIdQuery,
  useCreateProductMutation,
  useRegenerateProductKeyMutation,
  useRegenerateProductSecretMutation,
  useUpdateProductMutation,
  useGetAllPlansQuery,
  useGetPlansQuery,
  useCreatePlanMutation,
  useUpdatePlanMutation,
  useGetPackagesQuery,
  useGetFeaturesQuery,
  useGetFeaturesForProductsQuery,
  useGetDataRequirementsQuery,
  useAddFeatureMutation,
  useUpdateFeatureMutation,
  useDeleteFeatureMutation,
} = productsApi;
