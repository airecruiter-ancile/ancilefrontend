import { Info, Lock, Send } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import type { PaymentSection, PaymentMethod } from '../types';

interface PaymentStepProps {
  initial?: PaymentSection;
  clientEmail?: string;
  onSubmit: (values: { method: PaymentMethod }) => void;
  onBack: () => void;
}

/**
 * Constitution-critical: BM never accepts card details. This step offers only
 * (a) send a Stripe-hosted payment link to the client, or (b) mark as paid
 * for test / demo flows. The Stripe-Elements integration (Phase 2) will
 * mount a Stripe iframe here — this component owns the surface but never
 * the card fields themselves.
 */
export function PaymentStep({
  initial,
  clientEmail,
  onSubmit,
  onBack,
}: PaymentStepProps) {
  const [method, setMethod] = useState<PaymentMethod>(
    initial?.method ?? 'stripe_link',
  );

  const handleSubmit = () => onSubmit({ method });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Stripe payment setup</h2>
        <p className="text-sm text-muted-foreground">
          BM never handles card details directly. In Phase 2 a Stripe Elements
          iframe mounts here; in Phase 1 either send the client a hosted
          payment link, or mark the subscription as paid for test flows.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <PaymentOption
          selected={method === 'stripe_link'}
          onSelect={() => setMethod('stripe_link')}
          icon={<Send className="h-5 w-5 text-primary" />}
          title="Send Stripe payment link"
          description={
            clientEmail
              ? `The client will receive a secure Stripe-hosted checkout link at ${clientEmail}. Onboarding continues once payment is captured (webhook).`
              : 'The client will receive a secure Stripe-hosted checkout link. Onboarding continues once payment is captured (webhook).'
          }
        />
        <PaymentOption
          selected={method === 'test_paid'}
          onSelect={() => setMethod('test_paid')}
          icon={<Lock className="h-5 w-5 text-muted-foreground" />}
          title="Mark as paid (test / demo)"
          description="Simulate a successful capture for testing this flow end-to-end. Not available with a live Stripe key."
        />
      </div>

      <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          Card details are processed by Stripe. Ancile does not store them —
          per constitution and PCI. No card fields will ever be added to this
          form.
        </div>
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="button" onClick={handleSubmit}>
          Next: Product forms
        </Button>
      </div>
    </div>
  );
}

interface PaymentOptionProps {
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
}

function PaymentOption({
  selected,
  onSelect,
  icon,
  title,
  description,
}: PaymentOptionProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'flex items-start gap-3 rounded-xl border-2 p-4 text-left transition',
        selected
          ? 'border-primary bg-primary/5'
          : 'border-border bg-card hover:border-primary/40',
      )}
    >
      <div className="mt-0.5">{icon}</div>
      <div>
        <div className="font-semibold">{title}</div>
        <div className="mt-1 text-xs text-muted-foreground">{description}</div>
      </div>
    </button>
  );
}
