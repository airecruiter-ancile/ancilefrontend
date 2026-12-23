import { Badge } from '@/components/ui/badge';
import type { PaymentLinkStatus } from '@/features/billing/paymentLinkApi';
import { PAYMENT_LINK_STATUS } from '@/features/billing/paymentLinkDisplay';

export function PaymentLinkStatusBadge({ status }: { status: PaymentLinkStatus }) {
  const { label, variant, hint } = PAYMENT_LINK_STATUS[status];
  return (
    <Badge variant={variant} title={hint}>
      {label}
    </Badge>
  );
}
