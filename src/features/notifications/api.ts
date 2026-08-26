import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  mutateNotificationTrigger,
  notifications,
  notificationTriggers,
} from '@/lib/api/mockDb';
import type {
  NotificationEntry,
  NotificationTrigger,
} from '@/types/domain';

/**
 * Notifications = two surfaces:
 *   (1) recent notification log (system events emitted outward)
 *   (2) trigger config (which events send email, to whom, and enabled toggle)
 *
 * BRD-010 explicitly scopes Phase 1 to email only; in-app centre is Phase 2.
 * The trigger `channel` field carries `inapp` / `both` for forward-compat but
 * the current toggle only flips `enabled`.
 */

interface UpdateTriggerArgs {
  id: string;
  enabled: boolean;
}

const notificationsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getNotifications: build.query<NotificationEntry[], void>({
      queryFn: () => withLatency([...notifications]),
      providesTags: (result) =>
        result
          ? [
              ...result.map((n) => ({
                type: 'Notification' as const,
                id: n.id,
              })),
              { type: 'Notification' as const, id: 'LIST' },
            ]
          : [{ type: 'Notification' as const, id: 'LIST' }],
    }),

    getNotificationTriggers: build.query<NotificationTrigger[], void>({
      queryFn: () => withLatency([...notificationTriggers]),
      providesTags: [{ type: 'Notification' as const, id: 'TRIGGERS' }],
    }),

    updateNotificationTrigger: build.mutation<
      NotificationTrigger,
      UpdateTriggerArgs
    >({
      queryFn: ({ id, enabled }) => {
        const updated = mutateNotificationTrigger(id, (t) => ({
          ...t,
          enabled,
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Trigger ${id} not found` } },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: [{ type: 'Notification', id: 'TRIGGERS' }],
    }),
  }),
});

export const {
  useGetNotificationsQuery,
  useGetNotificationTriggersQuery,
  useUpdateNotificationTriggerMutation,
} = notificationsApi;
