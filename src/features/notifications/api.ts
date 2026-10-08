import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type {
  NotificationCategory,
  NotificationEntry,
  NotificationSeverity,
  NotificationTrigger,
} from '@/types/domain';

/**
 * Notifications = two surfaces, both real HTTP and fully live now
 * (realtime-notifications.spec.md's channel-gating + read-tracking revision):
 *   (1) recent notification log (system events emitted outward) —
 *       `GET /notification-log`, pushed live over WebSocket by
 *       `useNotificationSocket` as new events happen (see AppShell.tsx), plus
 *       `GET /notification-log/summary` (unread count + latest 5 unread) for
 *       `NotificationBell`. Whether an event reaches this feed at all is
 *       governed server-side by its trigger's `channel` (below) — `EMAIL`-only
 *       or disabled triggers never produce an entry here.
 *   (2) trigger config (which events send email and/or push in-app, to whom,
 *       and enabled toggle) — `ancilebackend`'s notification-triggers module
 *       (notification-triggers.spec.md). `channel` is now editable, not just
 *       `enabled`.
 */

interface UpdateTriggerEnabledArgs {
  id: string;
  enabled: boolean;
}

interface UpdateTriggerChannelArgs {
  id: string;
  channel: NotificationTrigger['channel'];
}

interface UpdateTriggerRolesArgs {
  id: string;
  roleIds: string[];
}

interface UpdateTriggerDescriptionArgs {
  id: string;
  description: string;
}

export interface TriggerContentArgs {
  inAppTitleTemplate?: string;
  inAppDetailTemplate?: string;
  emailSubjectTemplate?: string;
  emailBodyTemplate?: string;
}

interface UpdateTriggerContentArgs extends TriggerContentArgs {
  id: string;
}

interface CreateTriggerArgs extends TriggerContentArgs {
  eventKey: string;
  description: string;
  channel?: NotificationTrigger['channel'];
  roleIds?: string[];
}

// ---- Backend response shapes ------------------------------------------------

interface BackendNotificationTriggerRole {
  role: { id: string; roleName: string };
}

type BackendNotificationChannel = 'EMAIL' | 'INAPP' | 'BOTH';

interface BackendNotificationTrigger {
  id: string;
  eventKey: string;
  description: string;
  channel: BackendNotificationChannel;
  enabled: boolean;
  targetRoles: BackendNotificationTriggerRole[];
  inAppTitleTemplate?: string | null;
  inAppDetailTemplate?: string | null;
  emailSubjectTemplate?: string | null;
  emailBodyTemplate?: string | null;
}

const CHANNEL_MAP: Record<BackendNotificationChannel, NotificationTrigger['channel']> = {
  EMAIL: 'email',
  INAPP: 'inapp',
  BOTH: 'both',
};

const CHANNEL_MAP_REVERSE: Record<NotificationTrigger['channel'], BackendNotificationChannel> = {
  email: 'EMAIL',
  inapp: 'INAPP',
  both: 'BOTH',
};

// Prisma enums serialize as their (uppercase) member names, not their
// lowercase `@map`'d DB labels — the wire payload genuinely says
// `"category": "SUBSCRIPTION"`, `"severity": "WARNING"`, etc. Mapped down to
// this app's lowercase `NotificationCategory`/`NotificationSeverity` here,
// the same shape as `CHANNEL_MAP` below for triggers' `channel`.
type BackendNotificationCategory =
  | 'PAYMENT'
  | 'USAGE'
  | 'ONBOARDING'
  | 'USER'
  | 'SUBSCRIPTION'
  | 'RENEWAL'
  | 'ADMIN';
type BackendNotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER';

const CATEGORY_MAP: Record<BackendNotificationCategory, NotificationCategory> = {
  PAYMENT: 'payment',
  USAGE: 'usage',
  ONBOARDING: 'onboarding',
  USER: 'user',
  SUBSCRIPTION: 'subscription',
  RENEWAL: 'renewal',
  ADMIN: 'admin',
};

const SEVERITY_MAP: Record<BackendNotificationSeverity, NotificationSeverity> = {
  INFO: 'info',
  SUCCESS: 'success',
  WARNING: 'warning',
  DANGER: 'danger',
};

export interface BackendNotificationLogEntry {
  id: string;
  title: string;
  detail: string;
  category: BackendNotificationCategory;
  severity: BackendNotificationSeverity;
  clientId: number | null;
  clientName: string | null;
  createdAt: string;
  isRead: boolean;
}

interface BackendNotificationSummary {
  unreadCount: number;
  latest: BackendNotificationLogEntry[];
}

export interface NotificationSummary {
  unreadCount: number;
  latest: NotificationEntry[];
}

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NotificationsListFilters {
  page?: number;
  pageSize?: number;
}

export interface NotificationsPageResult {
  rows: NotificationEntry[];
  page: number;
  totalPages: number;
  total: number;
}

export function toFrontendNotification(raw: BackendNotificationLogEntry): NotificationEntry {
  return {
    id: raw.id,
    title: raw.title,
    detail: raw.detail,
    category: CATEGORY_MAP[raw.category],
    severity: SEVERITY_MAP[raw.severity],
    createdAt: raw.createdAt,
    isRead: raw.isRead,
    ...(raw.clientId !== null && { clientId: String(raw.clientId) }),
    ...(raw.clientName !== null && { clientName: raw.clientName }),
  };
}

function toFrontendSummary(raw: BackendNotificationSummary): NotificationSummary {
  return {
    unreadCount: raw.unreadCount,
    latest: raw.latest.map(toFrontendNotification),
  };
}

function toFrontendTrigger(raw: BackendNotificationTrigger): NotificationTrigger {
  return {
    id: raw.id,
    event: raw.eventKey,
    description: raw.description,
    roleIds: raw.targetRoles.map((t) => t.role.id),
    roleNames: raw.targetRoles.map((t) => t.role.roleName),
    channel: CHANNEL_MAP[raw.channel],
    enabled: raw.enabled,
    inAppTitleTemplate: raw.inAppTitleTemplate ?? null,
    inAppDetailTemplate: raw.inAppDetailTemplate ?? null,
    emailSubjectTemplate: raw.emailSubjectTemplate ?? null,
    emailBodyTemplate: raw.emailBodyTemplate ?? null,
  };
}

export const notificationsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getNotifications: build.query<NotificationsPageResult, NotificationsListFilters | void>({
      query: (filters) => ({ url: 'notification-log', params: { limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE, page: filters?.page ?? 1 } }),
      transformResponse: (raw: BackendPageResult<BackendNotificationLogEntry>): NotificationsPageResult => ({
        rows: raw.data.map(toFrontendNotification),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((n) => ({
                type: 'Notification' as const,
                id: n.id,
              })),
              { type: 'Notification' as const, id: 'LIST' },
            ]
          : [{ type: 'Notification' as const, id: 'LIST' }],
    }),

    getNotificationTriggers: build.query<NotificationTrigger[], void>({
      query: () => 'notification-triggers',
      transformResponse: (raw: BackendNotificationTrigger[]) => raw.map(toFrontendTrigger),
      providesTags: (result) =>
        result
          ? [
              ...result.map((t) => ({ type: 'Notification' as const, id: t.id })),
              { type: 'Notification' as const, id: 'TRIGGERS_LIST' },
            ]
          : [{ type: 'Notification' as const, id: 'TRIGGERS_LIST' }],
    }),

    getNotificationSummary: build.query<NotificationSummary, void>({
      query: () => 'notification-log/summary',
      transformResponse: toFrontendSummary,
      providesTags: [{ type: 'Notification', id: 'SUMMARY' }],
    }),

    updateNotificationTriggerEnabled: build.mutation<NotificationTrigger, UpdateTriggerEnabledArgs>({
      query: ({ id, enabled }) => ({
        url: `notification-triggers/${id}`,
        method: 'PATCH',
        body: { enabled },
      }),
      transformResponse: (raw: BackendNotificationTrigger) => toFrontendTrigger(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Notification', id: arg.id },
        { type: 'Notification', id: 'TRIGGERS_LIST' },
      ],
    }),

    updateNotificationTriggerDescription: build.mutation<NotificationTrigger, UpdateTriggerDescriptionArgs>({
      query: ({ id, description }) => ({
        url: `notification-triggers/${id}`,
        method: 'PATCH',
        body: { description },
      }),
      transformResponse: (raw: BackendNotificationTrigger) => toFrontendTrigger(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Notification', id: arg.id },
        { type: 'Notification', id: 'TRIGGERS_LIST' },
      ],
    }),

    updateNotificationTriggerChannel: build.mutation<NotificationTrigger, UpdateTriggerChannelArgs>({
      query: ({ id, channel }) => ({
        url: `notification-triggers/${id}`,
        method: 'PATCH',
        body: { channel: CHANNEL_MAP_REVERSE[channel] },
      }),
      transformResponse: (raw: BackendNotificationTrigger) => toFrontendTrigger(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Notification', id: arg.id },
        { type: 'Notification', id: 'TRIGGERS_LIST' },
      ],
    }),

    // Editable content templates (2026-10-08) — {{variable}} placeholders,
    // substituted server-side at fire time. A trigger with no templates
    // configured keeps using the hardcoded title/detail the triggering code
    // builds itself, so this is purely opt-in.
    updateNotificationTriggerContent: build.mutation<NotificationTrigger, UpdateTriggerContentArgs>({
      query: ({ id, ...content }) => ({
        url: `notification-triggers/${id}`,
        method: 'PATCH',
        body: content,
      }),
      transformResponse: (raw: BackendNotificationTrigger) => toFrontendTrigger(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Notification', id: arg.id },
        { type: 'Notification', id: 'TRIGGERS_LIST' },
      ],
    }),

    markNotificationRead: build.mutation<NotificationSummary, string>({
      query: (id) => ({ url: `notification-log/${id}/read`, method: 'PATCH' }),
      transformResponse: toFrontendSummary,
      invalidatesTags: [
        { type: 'Notification', id: 'SUMMARY' },
        { type: 'Notification', id: 'LIST' },
      ],
    }),

    markAllNotificationsRead: build.mutation<NotificationSummary, void>({
      query: () => ({ url: 'notification-log/read-all', method: 'PATCH' }),
      transformResponse: toFrontendSummary,
      invalidatesTags: [
        { type: 'Notification', id: 'SUMMARY' },
        { type: 'Notification', id: 'LIST' },
      ],
    }),

    updateNotificationTriggerRoles: build.mutation<NotificationTrigger, UpdateTriggerRolesArgs>({
      query: ({ id, roleIds }) => ({
        url: `notification-triggers/${id}/roles`,
        method: 'PUT',
        body: { roleIds },
      }),
      transformResponse: (raw: BackendNotificationTrigger) => toFrontendTrigger(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Notification', id: arg.id },
        { type: 'Notification', id: 'TRIGGERS_LIST' },
      ],
    }),

    // Registers eventKey as configurable (channel/enabled/target
    // roles/content templates). For an eventKey some call site already
    // uses, this trigger starts firing for real (in-app and/or email) as
    // soon as it's created — see CreateNotificationTriggerDto's own doc
    // comment on the backend. A brand-new, not-yet-wired eventKey stays
    // dormant until a developer separately adds a matching
    // notificationLog.record({ eventKey }) call elsewhere.
    createNotificationTrigger: build.mutation<NotificationTrigger, CreateTriggerArgs>({
      query: ({
        eventKey,
        description,
        channel,
        roleIds,
        inAppTitleTemplate,
        inAppDetailTemplate,
        emailSubjectTemplate,
        emailBodyTemplate,
      }) => ({
        url: 'notification-triggers',
        method: 'POST',
        body: {
          eventKey,
          description,
          ...(channel !== undefined && { channel: CHANNEL_MAP_REVERSE[channel] }),
          ...(roleIds !== undefined && { roleIds }),
          ...(inAppTitleTemplate !== undefined && { inAppTitleTemplate }),
          ...(inAppDetailTemplate !== undefined && { inAppDetailTemplate }),
          ...(emailSubjectTemplate !== undefined && { emailSubjectTemplate }),
          ...(emailBodyTemplate !== undefined && { emailBodyTemplate }),
        },
      }),
      transformResponse: (raw: BackendNotificationTrigger) => toFrontendTrigger(raw),
      invalidatesTags: [{ type: 'Notification', id: 'TRIGGERS_LIST' }],
    }),
  }),
});

export const {
  useGetNotificationsQuery,
  useGetNotificationTriggersQuery,
  useGetNotificationSummaryQuery,
  useUpdateNotificationTriggerEnabledMutation,
  useUpdateNotificationTriggerChannelMutation,
  useUpdateNotificationTriggerContentMutation,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useUpdateNotificationTriggerRolesMutation,
  useUpdateNotificationTriggerDescriptionMutation,
  useCreateNotificationTriggerMutation,
} = notificationsApi;
