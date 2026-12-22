import type { FilterOption } from '@/components/OptionsFilterSelect';
import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type { DataRequirement, Feature, LimitRange, Package, PackageProduct, PackagePricing, PriceType, Product, ProductCategory, ProductId } from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import { auditStamp } from '@/lib/auditStamp';

// ---- Backend response shapes -----------------------------------------------

export interface BackendProduct {
  createdAt?: string;
  updatedAt?: string;
  createdByName?: string | null;
  id: string;
  productId: number;
  productCode: string;
  name: string;
  description: string | null;
  productKey: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  syncEndpoint?: string | null;
  productCategoryId?: number | null;
  /** The product's own MAIN/ADD_ON classification — distinct from a
   * package's per-product isRequired flag. Null = uncategorized. */
  productCategory?: { productCategoryId: number; name: string; code: string } | null;
  /** Active Subscriptions on any Package (INDIVIDUAL or BUNDLED) this
   * product belongs to — only present on the paginated list response
   * (GET /products), not getById/dropdown. Locks Edit the same way a
   * Package's own activeSubscriptions already locks ITS Edit. */
  activeSubscriptions?: number;
}

interface BackendProductCategory {
  id: string;
  productCategoryId: number;
  name: string;
  code: string;
  isActive: boolean;
}

interface BackendProductWithSecret extends BackendProduct {
  productSecret: string;
}

export interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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
  dataRequirementId: number;
  productId: number;
  code: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

interface BackendPackageProduct {
  productId: string;
  name: string;
  productCode: string;
  featureIds: string[];
  isRequired: boolean;
}

export interface BackendPackage {
  updatedAt?: string;
  createdByName?: string | null;
  id: string;
  name: string;
  code: string;
  description: string | null;
  products: BackendPackageProduct[];
  pricing: {
    priceType: PriceType;
    priceValue: number;
    stripePriceId?: string | null;
    stripeCardPriceId?: string | null;
  }[];
  chargeCycle: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  setupFee: number | null;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  activeSubscriptions: number;
  metricName: string | null;
  limitMin: number | null;
  limitMax: number | null;
  limitRange: string | null;
  overagePolicy: string | null;
  packageCategoryId?: number | null;
  stripeProductId?: string | null;
  createdAt: string;
}

export interface BackendPackageListResponse {
  data: BackendPackage[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface BackendResponseWrapper<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
}

// ---- ID mapping -------------------------------------------------------------
// Stable seed UUIDs — must match prisma/migrations/.../migration.sql seed values.

export const BACKEND_PRODUCT_IDS: Record<ProductId, string> = {
  'manual-recruitment': 'a1b2c3d4-e5f6-4789-abcd-000000000001',
  'ai-recruitment':     'a1b2c3d4-e5f6-4789-abcd-000000000002',
  'video-interview':    'a1b2c3d4-e5f6-4789-abcd-000000000003',
  'complete-suite':     'a1b2c3d4-e5f6-4789-abcd-000000000004',
};

const UUID_TO_FRONTEND_PRODUCT_ID: Record<string, ProductId> = {
  'a1b2c3d4-e5f6-4789-abcd-000000000001': 'manual-recruitment',
  'a1b2c3d4-e5f6-4789-abcd-000000000002': 'ai-recruitment',
  'a1b2c3d4-e5f6-4789-abcd-000000000003': 'video-interview',
  'a1b2c3d4-e5f6-4789-abcd-000000000004': 'complete-suite',
};

// Not currently wired into toFrontendProduct below (which still uses the
// raw backend UUID as `id`) — kept exported as the known-correct reverse
// mapping for whichever call site ends up needing a frontend-slug ProductId
// from a backend UUID, rather than silently dropped during merge-conflict
// resolution (2026-10-29).
export function toFrontendProductId(backendUuid: string): ProductId {
  return UUID_TO_FRONTEND_PRODUCT_ID[backendUuid] ?? (backendUuid as ProductId);
}

export function toFrontendProduct(p: BackendProduct): Product {
  return {
    id: p.id,
    backendId: p.id,
    numericId: p.productId,
    name: p.name,
    productCode: p.productCode,
    description: p.description ?? '',
    productKey: p.productKey ?? undefined,
    usageMetric: 'unlimited',
    executionSystem: 'ATS',
    funnel: 'bundled',
    status: p.status === 'ACTIVE' ? 'active' : 'inactive',
    activeSubscriberCount: p.activeSubscriptions ?? 0,
    syncEndpoint: p.syncEndpoint ?? undefined,
    productCategoryId: p.productCategoryId ?? null,
    productCategoryName: p.productCategory?.name ?? null,
    productCategoryCode: p.productCategory?.code ?? null,
    ...auditStamp(p),
  };
}

function toFrontendProductCategory(c: BackendProductCategory): ProductCategory {
  return {
    id: c.id,
    productCategoryId: c.productCategoryId,
    name: c.name,
    code: c.code,
    isActive: c.isActive,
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
    dataRequirementId: d.dataRequirementId,
    productId: d.productId,
    code: d.code,
    name: d.name,
    description: d.description ?? undefined,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    deletedAt: d.deletedAt,
  };
}

export function toFrontendPackage(p: BackendPackage): Package {
  const products: PackageProduct[] = (p.products ?? []).map((pp) => ({
    productId: pp.productId,
    name: pp.name,
    productCode: pp.productCode,
    featureIds: pp.featureIds ?? [],
    isRequired: pp.isRequired ?? false,
  }));
  const pricing: PackagePricing[] = (p.pricing ?? []).map((pr) => ({
    priceType: pr.priceType,
    priceValue: Number(pr.priceValue),
    stripePriceId: pr.stripePriceId ?? null,
    stripeCardPriceId: pr.stripeCardPriceId ?? null,
  }));
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    description: p.description,
    products,
    pricing,
    chargeCycle: p.chargeCycle,
    setupFee: p.setupFee,
    status: p.status === 'ACTIVE' ? 'active' : p.status === 'ARCHIVED' ? 'archived' : 'inactive',
    activeSubscriptions: p.activeSubscriptions ?? 0,
    metricName: p.metricName,
    limitMin: p.limitMin,
    limitMax: p.limitMax,
    limitRange: (p.limitRange?.toLowerCase() as LimitRange) ?? null,
    overagePolicy: p.overagePolicy,
    packageCategoryId: p.packageCategoryId ?? null,
    stripeProductId: p.stripeProductId ?? null,
    createdAt: p.createdAt,
    ...auditStamp(p),
  };
}

// ---- Mutation arg types -----------------------------------------------------

export interface CreateProductArgs {
  name: string;
  description?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  syncEndpoint?: string;
  productCategoryId?: number;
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
  /** Pass null to clear an existing sync endpoint; omit to leave unchanged. */
  syncEndpoint?: string | null;
  /** Pass null to clear the category; omit to leave unchanged. */
  productCategoryId?: number | null;
}

export interface RegenerateKeyResult {
  productKey: string;
}

export interface RegenerateSecretResult {
  productSecret: string;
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

export interface PackageProductArg {
  productId: string;
  featureIds: string[];
  /** True = Main Product, false/omitted = Add-on. At most one product per
   * package may be true (Package Composition Rules). */
  isRequired?: boolean;
}

export interface ProductsListFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  search?: string;
  status?: 'active' | 'inactive' | 'all';
  /** ProductCategory.productCategoryId (GET product-categories/dropdown). */
  productCategoryId?: number;
  page?: number;
  pageSize?: number;
}

export interface ProductsPageResult {
  rows: Product[];
  page: number;
  totalPages: number;
  total: number;
}

export interface PackagesListFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  search?: string;
  status?: 'active' | 'inactive' | 'all';
  /** Backend Product UUID — filters to packages that bundle this product. */
  productId?: string;
  /** PackageCategory.packageCategoryId — filters to packages assigned to
   * this category. */
  packageCategoryId?: number;
  /** The Payment Plan column — a `paymentPlans` value of GET packages/filter-options. */
  paymentPlan?: string;
  page?: number;
  pageSize?: number;
}

/** The Packages list's filter choices (GET packages/filter-options). */
export interface PackageFilterOptions {
  packageCategories: { id: number; name: string; isPrimary: boolean }[];
  paymentPlans: FilterOption[];
}

export interface PackagesPageResult {
  rows: Package[];
  page: number;
  totalPages: number;
  total: number;
}

export interface GetPackagesByProductsArgs {
  /** Backend product UUIDs — joined as comma-separated path segment */
  productIds: string[];
  /** INDIVIDUAL when one product selected, BUNDLED when two or more */
  productType: 'INDIVIDUAL' | 'BUNDLED';
}

export interface PricingEntry {
  priceType: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  priceValue: number;
}

export interface CreatePackageArgs {
  name: string;
  products: PackageProductArg[];
  pricing: PricingEntry[];
  chargeCycle: 'WEEKLY' | 'MONTHLY';
  description?: string;
  metricName?: string;
  limitMin?: number;
  limitMax?: number;
  limitRange?: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  overagePolicy?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  setupFee?: number;
  packageCategoryId?: number;
}

export interface UpdatePackageArgs {
  id: string;
  description?: string;
  pricing?: PricingEntry[];
  chargeCycle?: 'WEEKLY' | 'MONTHLY';
  metricName?: string;
  limitMin?: number;
  limitMax?: number;
  limitRange?: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  overagePolicy?: string;
  products?: PackageProductArg[];
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  setupFee?: number;
  /** Pass null to clear the category; omit to leave unchanged. */
  packageCategoryId?: number | null;
}

export interface DeletePackageArgs {
  id: string;
  hard?: boolean;
}

// ---- API slice --------------------------------------------------------------

/** Per package id: whether Stripe can bill it (its product is in the connected account). */
export interface PackagesStripeStatus {
  stripeMode: 'live' | 'test';
  packages: Record<string, boolean>;
}

const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /**
     * Minimal, unpaginated product catalog for picker/cross-check UIs — used
     * as a full-list reference by PackagesPage, AddSubscriptionDialog,
     * PlansPage, OnboardingRequestsListPage, OnboardingWizardPage's resume
     * flow, and NewFormDialog. A real unpaginated backend route
     * (`GET products/dropdown`, 2026-09-22), not a padded `limit=100` on the
     * paginated one. Deliberately separate from `getProductsList` (the
     * Products page's own paginated query), same reasoning as
     * getCompaniesDropdown.
     */
    getProducts: build.query<Product[], void>({
      query: () => 'products/dropdown',
      transformResponse: (raw: BackendProduct[]) => raw.map(toFrontendProduct),
      providesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    /**
     * Every active product category, unpaginated — backs the Category
     * dropdown in CreateEditProductDialog. Same shape as getProducts's own
     * dropdown query (`GET product-categories/dropdown`).
     */
    getProductCategories: build.query<ProductCategory[], void>({
      query: () => 'product-categories/dropdown',
      transformResponse: (raw: BackendProductCategory[]) => raw.map(toFrontendProductCategory),
      providesTags: [{ type: 'ProductCategory', id: 'LIST' }],
    }),

    getProductsList: build.query<ProductsPageResult, ProductsListFilters | void>({
      query: (filters) => ({
        url: 'products',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status.toUpperCase() }),
          ...(filters?.productCategoryId !== undefined && { productCategoryId: filters.productCategoryId }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendProduct>): ProductsPageResult => ({
        rows: raw.data.map(toFrontendProduct),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((p) => ({ type: 'Product' as const, id: p.id })),
              { type: 'Product' as const, id: 'LIST' },
            ]
          : [{ type: 'Product' as const, id: 'LIST' }],
    }),

    /** Staff drag-reorder of the Products list (ProductsPage.tsx) — every
     * visible product id, in its new display order. Only meaningful for
     * the complete, unfiltered catalog (ProductsPage gates the drag handles
     * on that), since the backend sets each id's sortOrder to its plain
     * array index — a partial/filtered subset would stomp on the sortOrder
     * of rows not currently visible. */
    reorderProducts: build.mutation<void, { ids: string[] }>({
      query: (body) => ({ url: 'products/reorder', method: 'PATCH', body }),
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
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
          ...(args.syncEndpoint !== undefined && { syncEndpoint: args.syncEndpoint }),
          ...(args.productCategoryId !== undefined && { productCategoryId: args.productCategoryId }),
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

    // A mutation (not a query) even though the backend route is a GET —
    // this is a deliberate on-demand reveal action triggered by a button
    // click, not something to auto-fetch/cache like the product list.
    revealProductSecret: build.mutation<RegenerateSecretResult, number>({
      query: (numericId) => ({
        url: `products/${numericId}/reveal-secret`,
        method: 'GET',
      }),
    }),

    updateProduct: build.mutation<Product, UpdateProductArgs>({
      query: ({ backendId, ...args }) => ({
        url: `products/${backendId}`,
        method: 'PATCH',
        body: {
          ...(args.name !== undefined && { name: args.name }),
          ...(args.description !== undefined && { description: args.description }),
          ...(args.status !== undefined && { status: args.status }),
          ...(args.syncEndpoint !== undefined && { syncEndpoint: args.syncEndpoint }),
          ...(args.productCategoryId !== undefined && { productCategoryId: args.productCategoryId }),
        },
      }),
      transformResponse: (raw: BackendProduct) => toFrontendProduct(raw),
      invalidatesTags: (_result, _error, { backendId }) => [
        { type: 'Product', id: backendId },
        { type: 'Product', id: 'LIST' },
      ],
    }),

    /**
     * Minimal, unpaginated ACTIVE package catalog for picker UIs —
     * AddSubscriptionDialog's package picker, CreatePaymentLinkDialog's
     * package picker, and the onboarding wizard's PackageStep. Deliberately
     * separate from `getPackagesList` (PlansPage's own paginated query, which
     * intentionally shows every status for package management) — same
     * reasoning as getCompaniesDropdown.
     *
     * Bug fix, found live 2026-10-25: this said "unpaginated" but actually
     * requested `limit: 10` — the backend's own default page size — so any
     * account with more than 10 packages silently truncated every picker
     * built on this query, onboarding's PackageStep included. A brand-new
     * package (sortOrder 0 on create, same as the Packages admin page's own
     * manual drag-reorder default) could easily sort past position 10 and
     * never appear in Package selection at all. `100` is this endpoint's
     * actual server-side cap (PackageQueryDto.limit, @Max(100)) — the real
     * "give me everything" value for a single-tenant catalog this size.
     *
     * Second bug fix, same day: raising the limit to 100 also surfaced that
     * nothing here ever filtered by status — an INACTIVE package was fully
     * selectable in every one of those pickers (PackageStep included, same
     * as the external self-registration flow's own equivalent — see
     * ExternalRegistrationController.getPackageCatalog). A picker for
     * actually subscribing a client to something, or PackagesPage's own
     * cheapest-price-per-product computation, has no business surfacing a
     * package nobody should be newly sold.
     */
    getPackagesDropdown: build.query<Package[], void>({
      query: () => ({ url: 'packages', params: { limit: 100, status: 'ACTIVE' } }),
      transformResponse: (raw: BackendPackageListResponse | BackendPackage[]) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map(toFrontendPackage);
      },
      providesTags: [{ type: 'Package', id: 'LIST' }],
    }),

    /** Which packages Stripe can bill — their product is in the Stripe
     * account BM is connected to (not one made with the other key, sandbox
     * vs live). `GET packages/stripe-status`; checked in Stripe by the API. */
    getPackagesStripeStatus: build.query<PackagesStripeStatus, void>({
      query: () => ({ url: 'packages/stripe-status' }),
      providesTags: [{ type: 'Package', id: 'STRIPE_STATUS' }],
    }),

    getPackageFilterOptions: build.query<PackageFilterOptions, void>({
      query: () => 'packages/filter-options',
      providesTags: [{ type: 'PackageCategory', id: 'LIST' }],
    }),

    getPackagesList: build.query<PackagesPageResult, PackagesListFilters | void>({
      query: (filters) => ({
        url: 'packages',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status.toUpperCase() }),
          ...(filters?.productId && { productId: filters.productId }),
          ...(filters?.packageCategoryId !== undefined && { packageCategoryId: filters.packageCategoryId }),
          ...(filters?.paymentPlan && { paymentPlan: filters.paymentPlan }),
        },
      }),
      transformResponse: (raw: BackendPackageListResponse): PackagesPageResult => ({
        rows: raw.data.map(toFrontendPackage),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((p) => ({ type: 'Package' as const, id: p.id })),
              { type: 'Package' as const, id: 'LIST' },
            ]
          : [{ type: 'Package' as const, id: 'LIST' }],
    }),

    /** Staff drag-reorder of the Packages list (PlansPage.tsx) — every
     * visible package id, in its new display order. See
     * ProductsPage.tsx's own reorderProducts for why this is only
     * meaningful against the complete, unfiltered list. */
    reorderPackages: build.mutation<void, { ids: string[] }>({
      query: (body) => ({ url: 'packages/reorder', method: 'PATCH', body }),
      invalidatesTags: [{ type: 'Package', id: 'LIST' }],
    }),

    // "Sync with Stripe", both ways — a Package whose Stripe Product isn't in
    // the connected account gets one there; then each linked Product's name,
    // description, active state and prices are pulled into its Package.
    syncPackagesWithStripe: build.mutation<
      {
        updated: number;
        created?: number;
        failed: number;
        pricesUpdated?: number;
        failures?: { packageId: string; name: string; reason: string }[];
      },
      void
    >({
      query: () => ({ url: 'packages/sync-stripe', method: 'POST' }),
      // STRIPE_STATUS too — the plan-change picker sees products just made.
      invalidatesTags: [
        { type: 'Package', id: 'LIST' },
        { type: 'Package', id: 'STRIPE_STATUS' },
      ],
    }),

    getPackagesByProducts: build.query<Package[], GetPackagesByProductsArgs>({
      query: ({ productIds, productType }) => ({
        url: 'onboarding/packages',
        params: { packageIds: productIds.join(','), productType },
      }),
      transformResponse: (raw: BackendResponseWrapper<BackendPackage[]> | BackendPackage[]) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map(toFrontendPackage);
      },
      providesTags: [{ type: 'Package', id: 'LIST' }],
    }),

    createPackage: build.mutation<Package, CreatePackageArgs>({
      query: (body) => ({
        url: 'packages',
        method: 'POST',
        body: {
          name: body.name,
          products: body.products,
          pricing: body.pricing,
          chargeCycle: body.chargeCycle,
          ...(body.description && { description: body.description }),
          ...(body.metricName && { metricName: body.metricName }),
          ...(body.limitMin !== undefined && { limitMin: body.limitMin }),
          ...(body.limitMax !== undefined && { limitMax: body.limitMax }),
          ...(body.limitRange !== undefined && { limitRange: body.limitRange }),
          ...(body.overagePolicy && { overagePolicy: body.overagePolicy }),
          ...(body.status !== undefined && { status: body.status }),
          ...(body.setupFee !== undefined && { setupFee: body.setupFee }),
          ...(body.packageCategoryId !== undefined && { packageCategoryId: body.packageCategoryId }),
        },
      }),
      transformResponse: (raw: BackendPackage) => toFrontendPackage(raw),
      invalidatesTags: [{ type: 'Package', id: 'LIST' }],
    }),

    updatePackage: build.mutation<Package, UpdatePackageArgs>({
      query: ({ id, ...body }) => ({
        url: `packages/${id}`,
        method: 'PATCH',
        body: {
          ...(body.description !== undefined && { description: body.description }),
          ...(body.pricing !== undefined && { pricing: body.pricing }),
          ...(body.chargeCycle !== undefined && { chargeCycle: body.chargeCycle }),
          ...(body.metricName !== undefined && { metricName: body.metricName }),
          ...(body.limitMin !== undefined && { limitMin: body.limitMin }),
          ...(body.limitMax !== undefined && { limitMax: body.limitMax }),
          ...(body.limitRange !== undefined && { limitRange: body.limitRange }),
          ...(body.overagePolicy !== undefined && { overagePolicy: body.overagePolicy }),
          ...(body.products !== undefined && { products: body.products }),
          ...(body.status !== undefined && { status: body.status }),
          ...(body.setupFee !== undefined && { setupFee: body.setupFee }),
          ...(body.packageCategoryId !== undefined && { packageCategoryId: body.packageCategoryId }),
        },
      }),
      transformResponse: (raw: BackendPackage) => toFrontendPackage(raw),
      invalidatesTags: [{ type: 'Package', id: 'LIST' }],
    }),

    deletePackage: build.mutation<{ message: string }, DeletePackageArgs>({
      query: ({ id, hard }) => ({
        url: `packages/${id}`,
        method: 'DELETE',
        params: hard ? { hard: 'true' } : {},
      }),
      invalidatesTags: [{ type: 'Package', id: 'LIST' }],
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
  useGetProductCategoriesQuery,
  useGetProductsListQuery,
  useReorderProductsMutation,
  useGetProductByIdQuery,
  useCreateProductMutation,
  useRegenerateProductKeyMutation,
  useRegenerateProductSecretMutation,
  useRevealProductSecretMutation,
  useUpdateProductMutation,
  useGetPackagesDropdownQuery,
  useGetPackagesStripeStatusQuery,
  useGetPackagesListQuery,
  useGetPackageFilterOptionsQuery,
  useReorderPackagesMutation,
  useSyncPackagesWithStripeMutation,
  useGetPackagesByProductsQuery,
  useCreatePackageMutation,
  useUpdatePackageMutation,
  useDeletePackageMutation,
  useGetFeaturesQuery,
  useGetFeaturesForProductsQuery,
  useGetDataRequirementsQuery,
  useAddFeatureMutation,
  useUpdateFeatureMutation,
  useDeleteFeatureMutation,
} = productsApi;
