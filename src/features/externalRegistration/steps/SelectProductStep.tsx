import { ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

import { useGetExternalProductPricingQuery, useGetExternalProductsQuery } from '../api';
import type { ProductSelection } from '../types';

interface SelectProductStepProps {
  initial?: ProductSelection;
  onSubmit: (selection: ProductSelection) => void;
  onBack: () => void;
}

export function SelectProductStep({ initial, onSubmit, onBack }: SelectProductStepProps) {
  const { data: products = [], isLoading: productsLoading } = useGetExternalProductsQuery();
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);
  const backendIds = useMemo(() => activeProducts.map((p) => p.backendId), [activeProducts]);

  const { data: pricing = [], isLoading: pricingLoading } = useGetExternalProductPricingQuery(backendIds, {
    skip: backendIds.length === 0,
  });

  const priceFor = (backendId: string) => {
    const entry = pricing.find((p) => p.productBackendId === backendId)?.individualPackage;
    if (!entry) return null;
    const monthly = entry.pricing.find((p) => p.priceType === 'MONTHLY');
    return monthly ? { pkg: entry, price: monthly.priceValue } : null;
  };

  const [selected, setSelected] = useState<ProductSelection | undefined>(initial);

  const handleSelect = (backendId: string, frontendId: string, name: string) => {
    const found = priceFor(backendId);
    if (!found) return;
    setSelected({
      productId: frontendId,
      backendProductId: backendId,
      productName: name,
      packageId: found.pkg.id,
      packageName: found.pkg.name,
      pricing: found.pkg.pricing,
    });
  };

  const isLoading = productsLoading || pricingLoading;

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600">
        Select the product or package you wish to subscribe to. Funnel (client visibility portal) is included with
        every selection.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading products…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {activeProducts.map((product) => {
            const found = priceFor(product.backendId);
            const isSelected = selected?.backendProductId === product.backendId;
            return (
              <button
                key={product.backendId}
                type="button"
                disabled={!found}
                onClick={() => handleSelect(product.backendId, product.id, product.name)}
                className={cn(
                  'relative rounded-xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50',
                  isSelected
                    ? 'border-primary bg-primary/5'
                    : 'border-slate-200 bg-white hover:border-primary/40 hover:bg-primary/[0.02]',
                )}
              >
                {isSelected ? (
                  <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                ) : null}
                <div className="text-sm font-semibold text-slate-900">{product.name}</div>
                <div className="mt-1 text-sm font-medium text-primary">
                  {found ? `From ${formatCurrency(found.price)}/mo` : 'Pricing unavailable'}
                </div>
                <p className="mt-1 text-xs text-slate-500">{product.description}</p>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="button" disabled={!selected} onClick={() => selected && onSubmit(selected)}>
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
