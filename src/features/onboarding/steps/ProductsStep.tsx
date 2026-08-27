import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Info } from 'lucide-react';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetAllPlansQuery, useGetProductsQuery } from '@/features/products/api';
import { cn } from '@/lib/utils';

import { productsSchema, type ProductsFormInput } from '../schemas';
import type { ProductsSection } from '../types';

interface ProductsStepProps {
  initial?: ProductsSection;
  onSubmit: (values: ProductsFormInput) => void;
  onBack: () => void;
}

export function ProductsStep({ initial, onSubmit, onBack }: ProductsStepProps) {
  const { data: allProducts = [], isLoading: productsLoading } = useGetProductsQuery();
  const activeProducts = useMemo(
    () => allProducts.filter((p) => p.status === 'active'),
    [allProducts],
  );

  const { data: allPlans = [] } = useGetAllPlansQuery();

  const minPriceByProduct = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const p of activeProducts) {
      const prices = allPlans
        .filter((pl) => pl.productId === p.id)
        .filter((pl) => pl.planType === 'monthly')
        .map((pl) => pl.price)
        .filter((price) => price > 0);
      map[p.id] = prices.length > 0 ? Math.min(...prices) : null;
    }
    return map;
  }, [activeProducts, allPlans]);

  const form = useForm<ProductsFormInput>({
    resolver: zodResolver(productsSchema),
    defaultValues: {
      productIds: initial?.productIds ?? [],
      backendProductIds: initial?.backendProductIds ?? [],
    },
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

      {productsLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border-2 border-border p-4 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          ))}
        </div>
      ) : (
        <Controller
          name="productIds"
          control={control}
          render={({ field }) => {
            const selectedIds = new Set(field.value);

            const toggle = (productId: string, backendId: string) => {
              const newIds = new Set(selectedIds);
              const currentBackendIds = new Set(form.getValues('backendProductIds'));
              if (newIds.has(productId)) {
                newIds.delete(productId);
                currentBackendIds.delete(backendId);
              } else {
                newIds.add(productId);
                currentBackendIds.add(backendId);
              }
              field.onChange(Array.from(newIds));
              form.setValue('backendProductIds', Array.from(currentBackendIds));
            };

            return (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {activeProducts.map((product) => {
                  const isSelected = selectedIds.has(product.id);
                  const minPrice = minPriceByProduct[product.id];
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => toggle(product.id, product.backendId)}
                      aria-pressed={isSelected}
                      className={cn(
                        'relative flex flex-col items-start rounded-xl border-2 p-4 text-left transition',
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card hover:border-primary/40 hover:bg-primary/[0.02]',
                      )}
                    >
                      <div className="flex w-full items-start justify-between">
                        <div className="flex items-center gap-2">
                          {product.logoUrl && (
                            <img
                              src={product.logoUrl}
                              alt={product.name}
                              className="h-6 w-6 rounded object-cover shrink-0"
                            />
                          )}
                          <div className="font-semibold">{product.name}</div>
                        </div>
                        <div
                          className={cn(
                            'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2',
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-muted-foreground/40',
                          )}
                        >
                          {isSelected ? <Check className="h-3 w-3" /> : null}
                        </div>
                      </div>
                      {minPrice !== null && (
                        <div className="mt-1 text-sm font-semibold text-primary">
                          From ${minPrice.toLocaleString()}/mo
                        </div>
                      )}
                      {product.description && (
                        <div className="mt-2 text-xs text-muted-foreground">
                          {product.description}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          }}
        />
      )}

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
        <Button type="submit" disabled={productsLoading}>
          Next
        </Button>
      </div>
    </form>
  );
}
