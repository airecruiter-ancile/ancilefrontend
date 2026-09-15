# Spec: Notification Center (bell dropdown + trigger channel editing)

## Spec ID
notification-center

## Status
In QA

## Linked BRD
`.ai-context/BRD.md#BRD-010` (Phase 2 implementation addendum, 2026-09-15)

## Context

BRD-010 scoped an in-app notification centre as "Phase 2," deferred at the time. A prior pass this session built the real-time backbone (a real `NotificationLog` table + WebSocket push feeding the Notifications page's "Recent notifications" list) but left it disconnected from the separately-built Notification Triggers config table — every real event pushed in-app unconditionally, regardless of a trigger's `channel`/`enabled` settings, and there was no notion of "read" at all.

This spec covers closing that gap: `channel` (Email / Internal / Both) becomes editable per trigger, an event only reaches the in-app centre when its trigger's channel is Internal or Both (and enabled), and a real notification bell in the top bar surfaces unread events with read tracking.

## API Contract (backend: `ancilebackend`, see its own spec for full detail)

- `PATCH /notification-triggers/:id` — body may now include `channel: 'EMAIL' | 'INAPP' | 'BOTH'` alongside the existing `enabled`.
- `GET /notification-log/summary` → `{ unreadCount: number; latest: NotificationLogEntry[] }` (latest = top 5 unread, newest first). Each entry gains `isRead: boolean`.
- `PATCH /notification-log/:id/read` / `PATCH /notification-log/read-all` → both return the refreshed summary shape above.

## UI States & Behavior

### Notification Triggers table (existing `NotificationsPage.tsx`, right card)
- Channel cell is a `<Select>` (Email / Internal / Both), not plain text. Changing it calls `updateNotificationTriggerChannel` immediately (no separate save step, matching the existing `enabled` `Switch`'s pattern) and shows a success/error toast.
- Loading/error states unchanged from the existing table.

### Notification bell (`NotificationBell.tsx`, mounted in `TopBar.tsx`)
- **0 unread:** plain bell icon, no badge. Dropdown, when opened, shows "You're all caught up."
- **N unread (N > 0):** a red badge on the bell showing `N`, or `9+` above 9. Dropdown lists up to 5 unread entries (icon by category/severity — reusing `notificationVisuals.ts`'s `SEVERITY`/`CATEGORY_ICON`, shared with the full page's own list), each with title, detail (2-line clamp), a relative timestamp, and a per-row "mark as read" icon button.
- Header row inside the dropdown shows "Mark all as read" only when unread > 0; disabled while the mutation is in flight.
- Footer: "View all notifications" — a router `Link` to `/notifications`, closes the dropdown on click (default `DropdownMenuItem` `onSelect` behavior).
- Marking one item read removes it from the list on the next summary refetch (the list is server-filtered to unread-only) without closing the dropdown; the badge count updates from the mutation's returned refreshed summary.
- Live updates: `useNotificationSocket`'s existing WebSocket handler invalidates the summary's RTK Query cache tag on every pushed event — no polling, the bell updates within about a second of a real event firing anywhere in the app.

### Full `/notifications` page
Deliberately left visually unchanged by this pass (no unread badges, no read-button, on the "Recent notifications" card) — only the bell dropdown's read UX was requested. The underlying `NotificationEntry` type does carry `isRead` now, so a future pass can extend the page's own list without another schema change.

## Explicitly Out of Scope
- Real email dispatch for `Email`/`Both`-channel triggers — no SMTP-trigger wiring exists anywhere in this codebase; unchanged, pre-existing gap.
- Any read/unread UI on the full `/notifications` page's list.
- RBAC-scoping the bell's broadcast by a trigger's Target Roles — every connected authenticated staff member still sees every in-app-channeled event (same explicit scope note as the prior real-time-notifications pass).

## Verification
- Manual: flip a trigger (e.g. `subscription.paused`) to Internal or Both; trigger the real event (pause a subscription); confirm the bell badge increments live in a second browser tab, the dropdown shows it unread, mark-as-read/mark-all-as-read work and the badge updates, "view all" navigates to `/notifications`.
- `tsc -b`/`eslint`/`vite build` clean (see `ancilefrontend`'s own build output for this pass).

## Revision — new `admin` category + a real category/severity bug fix (2026-09-15)

Backend catalog-wiring pass (`ancilebackend`'s `realtime-notifications.spec.md` revision, same date) added a `NotificationCategory.ADMIN` value for 6 newly-wired admin/config-change events. `notificationVisuals.ts`'s `CATEGORY_ICON` gained a `ShieldCheck` entry for it; `NotificationCategory` (`types/domain.ts`) gained the `'admin'` member.

While wiring this, found and fixed a real, pre-existing bug: `toFrontendNotification()` (`features/notifications/api.ts`) typed `category`/`severity` as this app's own lowercase unions but did a direct passthrough — the actual backend payload is Prisma's uppercase enum member name (`"SUBSCRIPTION"`, `"WARNING"`), not the lowercase DB label. Every notification ever pushed through the bell/feed (the original 3 wired events included) has had a case-mismatched category/severity since the feature first shipped, which crashes `<Category />`'s render (`CATEGORY_ICON['SUBSCRIPTION']` is `undefined`) — never caught because no live end-to-end test of the feature had been run yet. Fixed with `CATEGORY_MAP`/`SEVERITY_MAP` lookup tables in `api.ts`, the same shape already used for triggers' `channel` (`CHANNEL_MAP`).
