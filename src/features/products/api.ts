import { baseApi, withLatency } from '@/lib/api/baseApi';
import { packages, plans, products } from '@/lib/api/mockDb';
import type { Package, Plan, Product } from '@/types/domain';

const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getProducts: build.query<Product[], void>({
      queryFn: () => withLatency(products),
      providesTags: [{ type: 'Product', id: 'LIST' }],
    }),
    getPlans: build.query<Plan[], void>({
      queryFn: () => withLatency(plans),
      providesTags: [{ type: 'Plan', id: 'LIST' }],
    }),
    getPackages: build.query<Package[], void>({
      queryFn: () => withLatency(packages),
      providesTags: [{ type: 'Package', id: 'LIST' }],
    }),
  }),
});

export const { useGetProductsQuery, useGetPlansQuery, useGetPackagesQuery } =
  productsApi;
