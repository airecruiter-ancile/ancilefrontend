import { Calendar, CreditCard, Lock, Send, ShieldCheck, User } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import type { PaymentMethod, PaymentSection } from '../types';

interface PaymentStepProps {
  initial?: PaymentSection;
  clientEmail?: string;
  onSubmit: (values: { method: PaymentMethod }) => void;
  onBack: () => void;
}

function formatCardNumber(v: string) {
  return v.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length >= 3 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

export function PaymentStep({ initial: _initial, onSubmit, onBack }: PaymentStepProps) {
  const [cardNumber, setCardNumber] = useState('');
  const [nameOnCard, setNameOnCard] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');

  return (
    <div className="space-y-5">

      {/* Card Form */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

        {/* Stripe Brand Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <span className="text-xl font-bold tracking-tight text-[#635bff]">stripe</span>
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            256-bit Encrypted
          </div>
        </div>

        {/* Fields */}
        <div className="grid grid-cols-1 gap-x-5 gap-y-4 p-5 md:grid-cols-2">

          {/* Card Number */}
          <div className="space-y-1.5">
            <Label htmlFor="card-number" className="text-sm font-medium text-slate-700">
              Card Number
            </Label>
            <div className="relative">
              <CreditCard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="card-number"
                className="pl-9 focus-visible:ring-2 focus-visible:ring-indigo-500"
                placeholder="4242 4242 4242 4242"
                inputMode="numeric"
                autoComplete="cc-number"
                value={cardNumber}
                onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
              />
            </div>
          </div>

          {/* Name on Card */}
          <div className="space-y-1.5">
            <Label htmlFor="name-on-card" className="text-sm font-medium text-slate-700">
              Name on Card
            </Label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="name-on-card"
                className="pl-9 focus-visible:ring-2 focus-visible:ring-indigo-500"
                placeholder="Cardholder name"
                autoComplete="cc-name"
                value={nameOnCard}
                onChange={(e) => setNameOnCard(e.target.value)}
              />
            </div>
          </div>

          {/* Expiry */}
          <div className="space-y-1.5">
            <Label htmlFor="expiry" className="text-sm font-medium text-slate-700">
              Expiry (MM/YY)
            </Label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="expiry"
                className="pl-9 focus-visible:ring-2 focus-visible:ring-indigo-500"
                placeholder="MM/YY"
                inputMode="numeric"
                autoComplete="cc-exp"
                value={expiry}
                onChange={(e) => setExpiry(formatExpiry(e.target.value))}
              />
            </div>
          </div>

          {/* CVC */}
          <div className="space-y-1.5">
            <Label htmlFor="cvc" className="text-sm font-medium text-slate-700">
              CVC
            </Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="cvc"
                className="pl-9 font-mono tracking-widest focus-visible:ring-2 focus-visible:ring-indigo-500"
                placeholder="···"
                inputMode="numeric"
                autoComplete="cc-csc"
                value={cvc}
                onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Or Divider */}
      <div className="relative flex items-center gap-3">
        <div className="h-px flex-1 border-t border-slate-200" />
        <span className="text-xs font-medium text-slate-400">or</span>
        <div className="h-px flex-1 border-t border-slate-200" />
      </div>

      {/* Send Payment Link */}
      <Button
        type="button"
        variant="outline"
        className="w-full gap-2 hover:bg-slate-50"
        onClick={() => onSubmit({ method: 'stripe_link' })}
      >
        <Send className="h-4 w-4" />
        Send Stripe Payment Link to Client
      </Button>

      {/* Footer Actions */}
      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button
          type="button"
          onClick={() => onSubmit({ method: 'card' })}
        >
          Submit Payment
        </Button>
      </div>
    </div>
  );
}
