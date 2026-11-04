import type { ClientCardAccount } from '@/features/clientAuth/api';

type PaymentMethod = ClientCardAccount['paymentMethod'];

const BRAND_LABEL: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
};

/** "Visa", "Mastercard"… — or "Card" when the brand is unknown. */
export function cardBrandName(pm: PaymentMethod): string {
  return pm.brand ? (BRAND_LABEL[pm.brand] ?? pm.brand) : 'Card';
}

/** "08/28" — or null when Stripe gave no expiry. */
export function cardExpiry(pm: PaymentMethod): string | null {
  if (!pm.expMonth || !pm.expYear) return null;
  return `${String(pm.expMonth).padStart(2, '0')}/${String(pm.expYear).slice(-2)}`;
}

/** One line describing the saved method, e.g. "Visa ending in 4242 · Expires 08/28". */
export function paymentMethodSummary(pm: PaymentMethod): string {
  if (pm.type === 'ach') {
    const bank = pm.bankName ?? 'Bank account';
    return pm.last4 ? `${bank} ending in ${pm.last4}` : (pm.label ?? bank);
  }
  const expiry = cardExpiry(pm);
  return [
    pm.last4 ? `${cardBrandName(pm)} ending in ${pm.last4}` : cardBrandName(pm),
    expiry ? `Expires ${expiry}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 10300, 'usd' → "$103.00". */
export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(
    cents / 100,
  );
}
