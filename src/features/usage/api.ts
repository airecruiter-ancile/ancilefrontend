import { baseApi, withLatency } from '@/lib/api/baseApi';
import { usageRows } from '@/lib/api/mockDb';
import type { UsageRow } from '@/types/domain';

const usageApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getUsageRows: build.query<UsageRow[], void>({
      queryFn: () => withLatency(usageRows),
      providesTags: [{ type: 'Usage', id: 'LIST' }],
    }),
  }),
});

export const { useGetUsageRowsQuery } = usageApi;
