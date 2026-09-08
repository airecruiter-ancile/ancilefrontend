import { ClipboardCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { OnboardingStatusBadge, RegistrationSourceBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useGetClientsQuery } from '@/features/clients/api';
import { useGetProductsQuery } from '@/features/products/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Client, OnboardingStatus, ProductId } from '@/types/domain';

const STATUS_OPTIONS: { value: OnboardingStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All Status' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_PAYMENT', label: 'Pending payment' },
  { value: 'PENDING_FORMS', label: 'Pending forms' },
  { value: 'PENDING_ACTIVATION', label: 'Pending activation' },
  { value: 'ACTIVE', label: 'Active' },
];

/**
 * Every onboarding request, at every stage — from the moment a real record
 * first exists (Payment Link/Manual Invoice at Payment time, or Card/ACH's
 * Step 5 commit) through ACTIVE. This is the landing page for the "Onboarding
 * Request" nav item; the wizard itself (`OnboardingWizardPage.tsx`, `/onboarding`)
 * is reached from here via the "New Onboarding Request" button, not directly.
 */
export default function OnboardingRequestsListPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OnboardingStatus | 'all'>('all');

  const { data, isLoading, isError, refetch } = useGetClientsQuery();
  const { data: allProducts = [] } = useGetProductsQuery();

  const productNameById = useMemo(
    () => new Map(allProducts.map((p) => [p.id, p.name])),
    [allProducts],
  );

  // Funnel (client visibility portal) is always bundled — never separately
  // purchasable (BRD-006) — reflected here rather than as a real productId.
  // "Complete Suite" already covers everything, so it's shown on its own.
  const formatProducts = (productIds: ProductId[]): string => {
    if (productIds.length === 0) return '—';
    if (productIds.length === 1 && productIds[0] === 'complete-suite') {
      return productNameById.get('complete-suite') ?? 'Complete Suite';
    }
    const names = productIds.map((id) => productNameById.get(id) ?? id).join(', ');
    return `${names} + Funnel`;
  };

  const rows = useMemo<Client[]>(() => {
    let list = data ?? [];
    if (statusFilter !== 'all') {
      list = list.filter((c) => c.onboardingStatus === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (c) => c.name.toLowerCase().includes(q) || c.contactName.toLowerCase().includes(q) || c.contactEmail.toLowerCase().includes(q),
      );
    }
    return list;
  }, [data, statusFilter, search]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[20%]">Company</TableHead>
      <TableHead className="w-[22%]">Product selected</TableHead>
      <TableHead className="w-[14%]">Payment</TableHead>
      <TableHead className="w-[12%]">Status</TableHead>
      <TableHead className="w-[10%]">Source</TableHead>
      <TableHead className="w-[12%]">Created by</TableHead>
      <TableHead className="w-[10%]">Created on</TableHead>
    </TableRow>
  );

  return (
    <>
      <PageHeader
        title="Onboarding Requests"
        description="Every client onboarding request and where it stands, from first payment or commit through activation."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Onboarding Requests' },
        ]}
        actions={
          <Button asChild>
            <Link to="/onboarding">
              <ClipboardCheck className="h-4 w-4" />
              New Onboarding Request
            </Link>
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by company or contact…',
              width: 'w-[280px]',
            }}
            filters={
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as OnboardingStatus | 'all')}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
            count={`${rows.length} requests`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={tableHeader}
            isLoading={isLoading}
            isError={isError}
            errorState={<TableError entity="onboarding requests" onRetry={refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="onboarding requests" filtered={search.length > 0 || statusFilter !== 'all'} onRetry={refetch} />}
          >
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium text-foreground">{c.name}</TableCell>
                <TableCell>{formatProducts(c.productIds)}</TableCell>
                <TableCell>
                  {c.paid ? (
                    <Badge variant="success">Paid {formatCurrency(c.amount ?? 0)}</Badge>
                  ) : (
                    <Badge variant="warning">Pending</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {c.onboardingStatus ? <OnboardingStatusBadge status={c.onboardingStatus} /> : '—'}
                </TableCell>
                <TableCell>
                  <RegistrationSourceBadge source={c.registrationSource} />
                </TableCell>
                <TableCell>{c.createdByName ?? '—'}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDate(c.createdAt)}</TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </>
  );
}
