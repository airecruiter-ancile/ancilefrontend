import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  ClientStatus,
  InvoiceStatus,
  SubscriptionStatus,
  WebhookDeliveryStatus,
} from '@/types/domain';

type StatusVariant = NonNullable<BadgeProps['variant']>;

/**
 * Maps domain statuses to Badge variants. Keeping the mapping centralised
 * (constitution: no colour-only status indication + consistent lifecycle vocab).
 */

const CLIENT_STATUS: Record<ClientStatus, { label: string; variant: StatusVariant }> = {
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'purple' },
  payment_failed: { label: 'Payment failed', variant: 'destructive' },
  pending_activation: { label: 'Pending activation', variant: 'warning' },
  suspended: { label: 'Suspended', variant: 'destructive' },
  draft: { label: 'Draft', variant: 'muted' },
};

const SUBSCRIPTION_STATUS: Record<
  SubscriptionStatus,
  { label: string; variant: StatusVariant }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'purple' },
  payment_failed: { label: 'Payment failed', variant: 'destructive' },
  suspended: { label: 'Suspended', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'muted' },
  expired: { label: 'Expired', variant: 'muted' },
};

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  const { label, variant } = CLIENT_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

export function SubscriptionStatusBadge({ status }: { status: SubscriptionStatus }) {
  const { label, variant } = SUBSCRIPTION_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const INVOICE_STATUS: Record<
  InvoiceStatus,
  { label: string; variant: StatusVariant }
> = {
  paid: { label: 'Paid', variant: 'success' },
  open: { label: 'Open', variant: 'info' },
  failed: { label: 'Failed', variant: 'destructive' },
  refunded: { label: 'Refunded', variant: 'purple' },
  void: { label: 'Void', variant: 'muted' },
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const { label, variant } = INVOICE_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const WEBHOOK_STATUS: Record<
  WebhookDeliveryStatus,
  { label: string; variant: StatusVariant }
> = {
  delivered: { label: 'Delivered', variant: 'success' },
  retrying: { label: 'Retrying', variant: 'warning' },
  failed: { label: 'Failed', variant: 'destructive' },
};

export function WebhookStatusBadge({ status }: { status: WebhookDeliveryStatus }) {
  const { label, variant } = WEBHOOK_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}
