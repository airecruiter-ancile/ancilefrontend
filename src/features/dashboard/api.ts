import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  actionItems,
  activity,
  dashboardKpis,
  usageHighlights,
} from '@/lib/api/mockDb';
import type {
  ActionItem,
  ActivityEntry,
  DashboardKpis,
  SystemHealthEntry,
  UsageHighlight,
} from '@/types/domain';

/** `GET /health` (Terminus): overall status, and each indicator up / down. */
interface HealthCheckResponse {
  status: 'ok' | 'error' | 'shutting_down';
  details?: Record<string, { status: 'up' | 'down'; message?: string }>;
}

/** Indicator keys as people read them. */
const HEALTH_INDICATOR_LABEL: Record<string, string> = { database: 'Database' };

function isHealthCheck(value: unknown): value is HealthCheckResponse {
  return typeof value === 'object' && value !== null && 'status' in value;
}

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
    /**
     * The backend's health API (`GET /health`): the API itself (with how long
     * the check took) and each indicator it reports. A failing check answers
     * 503 with the same body, so its details still show; no answer at all
     * shows the API as failed.
     */
    getSystemHealth: build.query<SystemHealthEntry[], void>({
      queryFn: async (_arg, _api, _extra, baseQuery) => {
        const started = performance.now();
        const result = await baseQuery('health');
        const ms = Math.round(performance.now() - started);
        const body = result.error ? result.error.data : result.data;
        if (!isHealthCheck(body)) {
          return {
            data: [{ id: 'api', name: 'BM API', status: 'failed', note: 'Not responding' }],
          };
        }
        const apiOk = body.status === 'ok';
        return {
          data: [
            {
              id: 'api',
              name: 'BM API',
              status: apiOk ? 'healthy' : 'degraded',
              note: `${apiOk ? 'Healthy' : 'Degraded'} · ${ms} ms`,
            },
            ...Object.entries(body.details ?? {}).map(([key, indicator]) => ({
              id: key,
              name: HEALTH_INDICATOR_LABEL[key] ?? key.charAt(0).toUpperCase() + key.slice(1),
              status: indicator.status === 'up' ? ('healthy' as const) : ('failed' as const),
              note: indicator.status === 'up' ? 'Up' : (indicator.message ?? 'Down'),
            })),
          ],
        };
      },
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
