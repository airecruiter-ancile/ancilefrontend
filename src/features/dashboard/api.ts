import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  actionItems,
  activity,
  dashboardKpis,
  systemHealth,
  usageHighlights,
} from '@/lib/api/mockDb';
import type {
  ActionItem,
  ActivityEntry,
  DashboardKpis,
  SystemHealthEntry,
  UsageHighlight,
} from '@/types/domain';

const dashboardApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getDashboardKpis: build.query<DashboardKpis, void>({
      queryFn: () => withLatency(dashboardKpis),
      providesTags: [{ type: 'Dashboard', id: 'KPIS' }],
    }),
    getActionItems: build.query<ActionItem[], void>({
      queryFn: () => withLatency(actionItems),
      providesTags: [{ type: 'Dashboard', id: 'ACTIONS' }],
    }),
    getRecentActivity: build.query<ActivityEntry[], void>({
      queryFn: () => withLatency(activity),
      providesTags: [{ type: 'Activity', id: 'RECENT' }],
    }),
    getSystemHealth: build.query<SystemHealthEntry[], void>({
      queryFn: () => withLatency(systemHealth),
      providesTags: [{ type: 'Dashboard', id: 'SYSTEM_HEALTH' }],
    }),
    getUsageHighlights: build.query<UsageHighlight[], void>({
      queryFn: () => withLatency(usageHighlights),
      providesTags: [{ type: 'Dashboard', id: 'USAGE_HIGHLIGHTS' }],
    }),
  }),
});

export const {
  useGetDashboardKpisQuery,
  useGetActionItemsQuery,
  useGetRecentActivityQuery,
  useGetSystemHealthQuery,
  useGetUsageHighlightsQuery,
} = dashboardApi;
