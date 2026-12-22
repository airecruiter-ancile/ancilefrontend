import { CircleCheck } from 'lucide-react';

/**
 * Where Stripe sends a client after paying on a payment link (the
 * checkout's `success_url`). Public — the payer has no BM account.
 */
export default function PaymentCompletePage() {
  return (
    <main className="flex min-h-viewport items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
        <CircleCheck className="mx-auto h-12 w-12 text-emerald-600 dark:text-emerald-400" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">Payment received</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Thank you — your payment went through. Your invoice and receipt are on their way to your
          email. You can close this page.
        </p>
        <p className="mt-4 text-xs text-muted-foreground">
          Paid by bank (ACH)? The debit can take a few business days to clear.
        </p>
      </div>
    </main>
  );
}
