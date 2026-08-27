import { ExternalLink, FileText, Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { CreateEditProductDialog } from '@/features/products/CreateEditProductDialog';
import { useGetProductsQuery } from '@/features/products/api';
import type { Product } from '@/types/domain';

export default function ProductsPage() {
  const navigate = useNavigate();
  const productsQ = useGetProductsQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>(undefined);
  const [search, setSearch] = useState('');

  const filteredProducts = useMemo(() => {
    const all = productsQ.data ?? [];
    if (!search.trim()) return all;
    const q = search.toLowerCase();
    return all.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.productKey ?? '').toLowerCase().includes(q),
    );
  }, [productsQ.data, search]);

  const handleAdd = () => {
    setEditProduct(undefined);
    setDialogOpen(true);
  };

  const handleEdit = (product: Product) => {
    setEditProduct(product);
    setDialogOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Products"
        description="Register and manage products that Business Suite provisions to clients. Each product receives a unique Key and Secret on registration."
        actions={
          <Button onClick={handleAdd}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Register product
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by name, code or key…',
              width: 'w-[260px]',
            }}
            count={`${filteredProducts.length} ${filteredProducts.length === 1 ? 'product' : 'products'}`}
          />
        </CardContent>
      </Card>

      <Card className="mb-4 flex h-[calc(100vh-22rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Product Name</TableHead>
                <TableHead>Product Code</TableHead>
                <TableHead>Product Type</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>Product Key</TableHead>
                <TableHead>Sync Endpoint</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={productsQ.isLoading}
            isEmpty={filteredProducts.length === 0}
          >
            {filteredProducts.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    {product.logoUrl ? (
                      <img
                        src={product.logoUrl}
                        alt={product.name}
                        className="h-8 w-8 shrink-0 rounded object-cover"
                      />
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-muted text-xs font-bold text-muted-foreground">
                        {product.name.charAt(0)}
                      </div>
                    )}
                    <div>
                      <div className="font-semibold">{product.name}</div>
                      {product.description && (
                        <div className="max-w-[180px] truncate text-xs text-muted-foreground">
                          {product.description}
                        </div>
                      )}
                    </div>
                  </div>
                </TableCell>

                <TableCell>
                  <div className="font-mono text-xs text-muted-foreground">{product.productCode}</div>
                </TableCell>

                <TableCell>
                  <Badge
                    variant={
                      product.productType === 'ENTERPRISE'
                        ? 'warning'
                        : product.productType === 'PROFESSIONAL'
                          ? 'purple'
                          : 'info'
                    }
                  >
                    {product.productType.charAt(0) + product.productType.slice(1).toLowerCase()}
                  </Badge>
                </TableCell>

                <TableCell className="text-sm">
                  {product.version ?? <span className="text-muted-foreground">—</span>}
                </TableCell>

                <TableCell className="font-mono text-xs">
                  {product.productKey ? (
                    <span className="rounded bg-muted px-1.5 py-0.5">{product.productKey}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>

                <TableCell className="max-w-[180px]">
                  {product.syncEndpoint ? (
                    <a
                      href={product.syncEndpoint}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 truncate text-xs text-blue-600 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      {product.syncEndpoint.replace(/^https?:\/\//, '')}
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">Not configured</span>
                  )}
                </TableCell>

                <TableCell className="text-center">
                  <Badge variant={product.status === 'active' ? 'success' : 'muted'}>
                    {product.status.charAt(0).toUpperCase() + product.status.slice(1)}
                  </Badge>
                </TableCell>

                <TableCell className="text-center">
                  <div className="flex items-center justify-center gap-1">
                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => handleEdit(product)}
                          >
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit product</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => navigate('/form-builder')}
                          >
                            <FileText className="h-4 w-4" />
                            <span className="sr-only">Forms</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Manage forms</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>

      <CreateEditProductDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        product={editProduct}
      />
    </>
  );
}
