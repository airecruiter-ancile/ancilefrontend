import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Info } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ProductId } from '@/types/domain';

import { productsSchema, type ProductsFormInput } from '../schemas';
import type { ProductsSection } from '../types';

interface ProductsStepProps {
  initial?: ProductsSection;
  onSubmit: (values: ProductsFormInput) => void;
  onBack: () => void;
}

interface ProductCard {
  id: ProductId;
  name: string;
  priceFrom: string;
  description: string;
}

const PRODUCT_CARDS: ProductCard[] = [
  {
    id: 'manual-recruitment',
    name: 'Manual Recruitment',
    priceFrom: 'From $1,200/mo',
    description: 'Recruiter-managed hiring workflow via ATS + Funnel visibility',
  },
  {
    id: 'ai-recruitment',
    name: 'AI-Based Recruitment',
    priceFrom: 'From $1,800/mo',
    description: 'AI candidate screening and shortlisting + Funnel',
  },
  {
    id: 'video-interview',
    name: 'Video Interview',
    priceFrom: 'From $1,800/mo',
    description: 'Structured video interview platform + Funnel',
  },
];

export function ProductsStep({ initial, onSubmit, onBack }: ProductsStepProps) {
  const form = useForm<ProductsFormInput>({
    resolver: zodResolver(productsSchema),
    defaultValues: { productIds: initial?.productIds ?? [] },
  });

  const {
    handleSubmit,
    control,
    formState: { errors },
  } = form;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Select products</h2>
        <p className="text-sm text-muted-foreground">
          Select one or more products. Funnel (client visibility portal) is
          always bundled — never separately purchasable (BRD §9).
        </p>
      </div>

      <Controller
        name="productIds"
        control={control}
        render={({ field }) => {
          const selected = new Set(field.value);
          const toggle = (id: ProductId) => {
            if (selected.has(id)) {
              selected.delete(id);
            } else {
              selected.add(id);
            }
            field.onChange(Array.from(selected));
          };

          return (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {PRODUCT_CARDS.map((card) => {
                const isSelected = selected.has(card.id);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => toggle(card.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'relative flex flex-col items-start rounded-xl border-2 p-4 text-left transition',
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-primary/[0.02]',
                    )}
                  >
                    <div className="flex w-full items-start justify-between">
                      <div className="font-semibold">{card.name}</div>
                      <div
                        className={cn(
                          'grid h-5 w-5 place-items-center rounded-full border-2',
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-muted-foreground/40',
                        )}
                      >
                        {isSelected ? <Check className="h-3 w-3" /> : null}
                      </div>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-primary">
                      {card.priceFrom}
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {card.description}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        }}
      />

      {errors.productIds ? (
        <p className="text-xs font-medium text-destructive">
          {errors.productIds.message}
        </p>
      ) : null}

      <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          Funnel is always included and is not a separately purchasable product.
        </div>
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit">Next: Select plan</Button>
      </div>
    </form>
  );
}
