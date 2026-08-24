import { Package as PackageIcon, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { UsageMetric } from '@/types/domain';

const METRIC_LABEL: Record<UsageMetric, string> = {
  unlimited: 'Unlimited',
  ai_credits: 'AI Credits',
  video_sessions: 'Interview Sessions',
};

/**
 * Commercial product catalogue. Pricing tiers live on the standalone
 * `/plans` page; product-bundle deals live on `/packages`.
 */
export default function ProductsPage() {
  const dispatch = useAppDispatch();
  const productsQ = useGetProductsQuery();

  const handleAdd = () => {
    dispatch(
      toastPushed({
        variant: 'info',
        message: 'Product editor lands with the next commercial spec.',
      }),
    );
  };

  return (
    <>
      <PageHeader
        title="Products"
        description="Commercially independent products executed through ATS. Recruitment execution details are handled downstream — this catalogue is BM-facing only."
        actions={
          <Button onClick={handleAdd}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add product
          </Button>
        }
      />

      <section className="mb-6">
        {productsQ.isLoading || !productsQ.data ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-40" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {productsQ.data.map((product) => (
              <Card key={product.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PackageIcon
                        className="h-4 w-4 text-muted-foreground"
                        aria-hidden
                      />
                      <CardTitle>{product.name}</CardTitle>
                    </div>
                    <Badge variant="success">Active</Badge>
                  </div>
                  <CardDescription>{product.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Execution</span>
                    <span className="font-medium">{product.executionSystem}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Usage metric</span>
                    <span className="font-medium">
                      {METRIC_LABEL[product.usageMetric]}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Funnel</span>
                    <Badge variant="info">Bundled</Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <p className="mt-3 rounded-md border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
          Funnel is always bundled with any active product — never separately
          purchasable. See{' '}
          <Link to="/plans" className="font-semibold underline">
            Plans &amp; Pricing
          </Link>{' '}
          for tier pricing, or{' '}
          <Link to="/packages" className="font-semibold underline">
            Packages
          </Link>{' '}
          for pre-configured product bundles.
        </p>
      </section>
    </>
  );
}
