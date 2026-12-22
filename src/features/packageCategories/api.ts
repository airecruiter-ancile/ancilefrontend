import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type { BackendPageResult } from '@/features/products/api';
import type { PackageCategory } from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import { auditStamp } from '@/lib/auditStamp';

// ---- Backend response shape --------------------------------------------------

interface BackendPackageCategory {
  createdAt?: string;
  updatedAt?: string;
  createdByName?: string | null;
  id: string;
  packageCategoryId: number;
  name: string;
  code: string;
  isPrimary: boolean;
  isActive: boolean;
}

function toFrontendPackageCategory(c: BackendPackageCategory): PackageCategory {
  return {
    id: c.id,
    packageCategoryId: c.packageCategoryId,
    name: c.name,
    code: c.code,
    isPrimary: c.isPrimary,
    isActive: c.isActive,
    ...auditStamp(c),
  };
}

// ---- Arg types ----------------------------------------------------------------

/** The Package Categories list's filter choices (GET package-categories/filter-options). */
export interface PackageCategoryFilterOptions {
  /** `value` is the `isPrimary` query value: true = Main Package, false = Add-on. */
  categoryTypes: { value: boolean; label: string }[];
  /** `value` is the `isActive` query value: true = Active, false = Inactive. */
  statuses: { value: boolean; label: string }[];
}

export interface PackageCategoriesListFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  search?: string;
  /** true = Main Package categories only, false = Add-on Package
   * categories only. Omit for every type. */
  isPrimary?: boolean;
  /** true = Active categories only, false = Inactive. Omit for every status. */
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}

export interface PackageCategoriesPageResult {
  rows: PackageCategory[];
  page: number;
  totalPages: number;
  total: number;
}

export interface CreatePackageCategoryArgs {
  name: string;
  code: string;
  isPrimary?: boolean;
  isActive?: boolean;
}

export interface UpdatePackageCategoryArgs {
  id: string;
  name?: string;
  code?: string;
  isPrimary?: boolean;
  isActive?: boolean;
}

// ---- API slice ------------------------------------------------------------------

const packageCategoriesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /**
     * Every active package category, unpaginated — backs the Package
     * Category dropdown in CreateEditPlanDialog. Same shape as
     * getProductCategories's own dropdown query (`GET
     * product-categories/dropdown`).
     */
    getPackageCategoriesDropdown: build.query<PackageCategory[], void>({
      query: () => 'package-categories/dropdown',
      transformResponse: (raw: BackendPackageCategory[]) => raw.map(toFrontendPackageCategory),
      providesTags: [{ type: 'PackageCategory', id: 'LIST' }],
    }),

    getPackageCategoryFilterOptions: build.query<PackageCategoryFilterOptions, void>({
      query: () => 'package-categories/filter-options',
    }),

    getPackageCategories: build.query<
      PackageCategoriesPageResult,
      PackageCategoriesListFilters | void
    >({
      query: (filters) => ({
        url: 'package-categories',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.isPrimary !== undefined && { isPrimary: filters.isPrimary }),
          ...(filters?.isActive !== undefined && { isActive: filters.isActive }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendPackageCategory>): PackageCategoriesPageResult => ({
        rows: raw.data.map(toFrontendPackageCategory),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((c) => ({ type: 'PackageCategory' as const, id: c.id })),
              { type: 'PackageCategory' as const, id: 'LIST' },
            ]
          : [{ type: 'PackageCategory' as const, id: 'LIST' }],
    }),

    createPackageCategory: build.mutation<PackageCategory, CreatePackageCategoryArgs>({
      query: (body) => ({ url: 'package-categories', method: 'POST', body }),
      transformResponse: (raw: BackendPackageCategory) => toFrontendPackageCategory(raw),
      invalidatesTags: [{ type: 'PackageCategory', id: 'LIST' }],
    }),

    updatePackageCategory: build.mutation<PackageCategory, UpdatePackageCategoryArgs>({
      query: ({ id, ...body }) => ({ url: `package-categories/${id}`, method: 'PATCH', body }),
      transformResponse: (raw: BackendPackageCategory) => toFrontendPackageCategory(raw),
      invalidatesTags: (_result, _error, { id }) => [
        { type: 'PackageCategory', id },
        { type: 'PackageCategory', id: 'LIST' },
      ],
    }),

    deletePackageCategory: build.mutation<void, string>({
      query: (id) => ({ url: `package-categories/${id}`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'PackageCategory', id: 'LIST' }],
    }),

    /** Staff drag-reorder of the Package Categories list
     * (PackageCategoriesPage.tsx) — every visible category id, in its new
     * display order. See ProductsPage.tsx's own reorderProducts for why
     * this is only meaningful against the complete, unfiltered list. */
    reorderPackageCategories: build.mutation<void, { ids: string[] }>({
      query: (body) => ({ url: 'package-categories/reorder', method: 'PATCH', body }),
      invalidatesTags: [{ type: 'PackageCategory', id: 'LIST' }],
    }),
  }),
});

export const {
  useGetPackageCategoriesDropdownQuery,
  useGetPackageCategoriesQuery,
  useGetPackageCategoryFilterOptionsQuery,
  useCreatePackageCategoryMutation,
  useUpdatePackageCategoryMutation,
  useDeletePackageCategoryMutation,
  useReorderPackageCategoriesMutation,
} = packageCategoriesApi;
