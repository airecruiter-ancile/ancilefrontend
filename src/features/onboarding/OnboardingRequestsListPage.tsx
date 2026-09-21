import { ClipboardCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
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
import { useGetOnboardingRequestsListQuery } from '@/features/clients/api';
import { useGetOnboardingDraftsQuery } from '@/features/onboarding/api';
import { useGetProductsQuery } from '@/features/products/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { OnboardingStatus, ProductId, RegistrationSource } from '@/types/domain';

/**
 * One row on this list — either a real, committed `Client`/`OnboardingRequest`
 * or an in-progress `onboarding_drafts` row (2026-09-09: drafts were
 * previously invisible here entirely, a deliberate deferral documented in
 * this feature's spec — see the dated addenda). Deliberately NOT the full
 * `Client` type: that type carries many fields (`industry`, `mrr`,
 * `usagePct`, `nextBillingDate`, ...) that have no meaning for a draft, and
 * fabricating placeholder values for them just to satisfy the type would be
 * dishonest. This row type covers only what the table actually renders.
 */
interface OnboardingListRow {
  id: string;
  name: string;
  contactName?: string;
  contactEmail?: string;
  productIds: ProductId[];
  paid: boolean;
  amount: number | null;
  onboardingStatus?: OnboardingStatus;
  registrationSource: RegistrationSource;
  createdByName: string | null;
  createdAt: string;
  isDraft: boolean;
  draftId?: string;
}

const STATUS_OPTIONS: { value: OnboardingStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All Status' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_PAYMENT', label: 'Pending payment' },
  { value: 'PENDING_FORMS', label: 'Pending forms' },
  { value: 'PENDING_ACTIVATION', label: 'Pending activation' },
  { value: 'ACTIVE', label: 'Active' },
];

/**
 * Every onboarding request, at every stage — from a saved-but-uncommitted
 * Step 1-4 draft (2026-09-09), through the moment a real record first exists
 * (Payment Link/Manual Invoice at Payment time, or Card/ACH's Step 5
 * commit), through ACTIVE. This is the landing page for the "Onboarding
 * Request" nav item; the wizard itself (`OnboardingWizardPage.tsx`, `/onboarding`)
 * is reached from here via the "New Onboarding Request" button, not directly.
 */
export default function OnboardingRequestsListPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OnboardingStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const { data, isLoading, isError, refetch } = useGetOnboardingRequestsListQuery({
    search,
    status: statusFilter,
    page,
    pageSize,
  });
  const {
    data: drafts,
    isLoading: draftsLoading,
    isError: draftsError,
    refetch: refetchDrafts,
  } = useGetOnboardingDraftsQuery();
  const { data: allProducts = [] } = useGetProductsQuery();

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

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

  // Real committed rows come pre-filtered from the server (search/status are
  // sent as query params to onboarding-requests) — only the still-unpaginated
  // drafts side needs its own client-side search/status filtering here.
  const rows = useMemo<OnboardingListRow[]>(() => {
    const realRows: OnboardingListRow[] = (data?.rows ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      contactName: c.contactName,
      contactEmail: c.contactEmail,
      productIds: c.productIds,
      paid: c.paid ?? false,
      amount: c.amount ?? null,
      onboardingStatus: c.onboardingStatus,
      registrationSource: c.registrationSource,
      createdByName: c.createdByName,
      createdAt: c.createdAt,
      isDraft: false,
    }));

    // No real Client/Company row exists yet for a draft — Product
    // Selected/Payment are honestly shown as "—" (see the spec addendum for
    // why product enrichment from the draft payload was deliberately not
    // attempted) rather than guessed at. A draft's only status is 'DRAFT'
    // and its only searchable field is its name (no contact captured yet),
    // so filtering it out entirely when the current status/search filter
    // can't match a draft avoids drafts leaking into an unrelated filtered view.
    const matchesDraftFilters = statusFilter === 'all' || statusFilter === 'DRAFT';
    const q = search.trim().toLowerCase();
    const draftRows: OnboardingListRow[] = matchesDraftFilters
      ? (drafts ?? [])
          .filter((d) => !q || d.name.toLowerCase().includes(q))
          .map((d) => ({
            id: d.id,
            name: d.name,
            productIds: [],
            paid: false,
            amount: null,
            onboardingStatus: 'DRAFT' as const,
            registrationSource: 'INTERNAL' as const,
            createdByName: d.createdByName,
            createdAt: d.createdAt,
            isDraft: true,
            draftId: d.id,
          }))
      : [];

    return [...realRows, ...draftRows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [data, drafts, statusFilter, search]);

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
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by company or contact…',
              width: 'w-[280px]',
            }}
            filters={
              <Select
                value={statusFilter}
                onValueChange={resetToFirstPage((v: string) => setStatusFilter(v as OnboardingStatus | 'all'))}
              >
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
            className="table-fixed"
            header={tableHeader}
            isLoading={isLoading || draftsLoading}
            isError={isError || draftsError}
            errorState={
              <TableError
                entity="onboarding requests"
                onRetry={() => {
                  refetch();
                  refetchDrafts();
                }}
              />
            }
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="onboarding requests" filtered={search.length > 0 || statusFilter !== 'all'} onRetry={refetch} />}
          >
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium text-foreground">
                  {r.isDraft ? (
                    <Link to={`/onboarding?draftId=${r.draftId}`} className="text-primary hover:underline">
                      {r.name}
                    </Link>
                  ) : r.registrationSource === 'INTERNAL' && r.onboardingStatus !== 'ACTIVE' ? (
                    <Link to={`/onboarding?resume=${r.id}`} className="text-primary hover:underline">
                      {r.name}
                    </Link>
                  ) : (
                    r.name
                  )}
                </TableCell>
                <TableCell>{formatProducts(r.productIds)}</TableCell>
                <TableCell>
                  {r.paid ? (
                    <Badge variant="success">Paid {formatCurrency(r.amount ?? 0)}</Badge>
                  ) : r.isDraft ? (
                    '—'
                  ) : (
                    <Badge variant="warning">Pending</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {r.onboardingStatus ? <OnboardingStatusBadge status={r.onboardingStatus} /> : '—'}
                </TableCell>
                <TableCell>
                  <RegistrationSourceBadge source={r.registrationSource} />
                </TableCell>
                <TableCell>{r.createdByName ?? '—'}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDate(r.createdAt)}</TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {!isLoading && !isError && data && data.rows.length > 0 ? (
          <PaginationFooter
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : null}
      </Card>
    </>
  );
}
