import { ClipboardCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { OnboardingStatusBadge, RegistrationSourceBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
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
import { formatDate } from '@/lib/format';
import type { Client, OnboardingStatus } from '@/types/domain';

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
      <TableHead className="w-[24%]">Company</TableHead>
      <TableHead className="w-[22%]">Primary contact</TableHead>
      <TableHead className="w-[14%]">Status</TableHead>
      <TableHead className="w-[12%]">Source</TableHead>
      <TableHead className="w-[14%]">Created by</TableHead>
      <TableHead className="w-[14%]">Created on</TableHead>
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
                <TableCell>
                  <Link to={`/clients/${c.id}`} className="font-medium text-foreground hover:underline">
                    {c.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <div className="text-sm">{c.contactName || '—'}</div>
                  <div className="text-xs text-muted-foreground">{c.contactEmail}</div>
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
