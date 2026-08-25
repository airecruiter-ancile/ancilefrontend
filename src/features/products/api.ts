import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addProduct,
  mutateProduct,
  nextProductId,
  packages,
  plans,
  products,
} from '@/lib/api/mockDb';
import type { Package, Plan, Product, ProductId } from '@/types/domain';

interface CreateProductArgs {
  name: string;
  description: string;
  executionSystem: 'ATS' | 'Funnel' | 'External';
  status: 'active' | 'inactive' | 'archived';
}

interface UpdateProductArgs {
  id: string;
  name: string;
  description: string;
  executionSystem: 'ATS' | 'Funnel' | 'External';
  status: 'active' | 'inactive' | 'archived';
}

const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getProducts: build.query<Product[], void>({
      queryFn: () => withLatency(products),
      providesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    createProduct: build.mutation<Product, CreateProductArgs>({
      queryFn: ({ name, description, executionSystem, status }) => {
        const product: Product = {
          id: nextProductId(name) as ProductId,
          name,
          description,
          usageMetric: 'unlimited',
          executionSystem,
          status,
          activeSubscriberCount: 0,
        };
        addProduct(product);
        return withLatency(product);
      },
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    updateProduct: build.mutation<Product, UpdateProductArgs>({
      queryFn: ({ id, ...patch }) => {
        const updated = mutateProduct(id, (p) => ({ ...p, ...patch }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, message: `Product ${id} not found` },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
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

export const {
  useGetProductsQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useGetPlansQuery,
  useGetPackagesQuery,
} = productsApi;
