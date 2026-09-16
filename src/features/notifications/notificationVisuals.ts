import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Info,
  ShieldCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import type { NotificationCategory, NotificationSeverity } from "@/types/domain";

/**
 * Shared icon/color mapping for a notification entry — extracted so
 * NotificationsPage's "Recent notifications" card and NotificationBell's
 * dropdown render the exact same visuals for the same category/severity,
 * rather than two independently-maintained copies that can drift.
 */
export const SEVERITY: Record<
  NotificationSeverity,
  { icon: LucideIcon; className: string }
> = {
  info: { icon: Info, className: "bg-blue-50 text-blue-700" },
  success: { icon: CheckCircle2, className: "bg-emerald-50 text-emerald-700" },
  warning: { icon: AlertTriangle, className: "bg-amber-50 text-amber-700" },
  danger: { icon: AlertOctagon, className: "bg-red-50 text-red-700" },
};

export const CATEGORY_ICON: Record<NotificationCategory, LucideIcon> = {
  payment: CreditCard,
  usage: AlertTriangle,
  onboarding: CheckCircle2,
  user: UserPlus,
  subscription: Bell,
  renewal: CalendarClock,
  admin: ShieldCheck,
};
