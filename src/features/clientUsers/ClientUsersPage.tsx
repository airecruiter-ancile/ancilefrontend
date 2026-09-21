import { Pencil, Plus, ShieldCheck, ShieldMinus, Star } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { ClientUserStatusBadge } from '@/components/StatusBadge';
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
import { AddClientUserDialog } from '@/features/clients/AddClientUserDialog';
import { useGetClientsQuery } from '@/features/clients/api';
import {
  useDeactivateClientUserMutation,
  useGetClientUsersQuery,
  useReactivateClientUserMutation,
} from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { ClientUserPerson, ClientUserStatus } from '@/types/domain';

/** One status per person: inactive only when every mapping is inactive. */
function personStatus(u: ClientUserPerson): ClientUserStatus {
  if (u.assignments.every((a) => a.status === 'inactive')) return 'inactive';
  if (u.assignments.some((a) => a.status === 'active')) return 'active';
  return 'invited';
}

function earliestAddedAt(u: ClientUserPerson): string {
  return u.assignments.map((a) => a.invitedAt).filter(Boolean).sort()[0] ?? u.createdAt;
}

export default function ClientUsersPage() {
  const dispatch = useAppDispatch();

  const [status, setStatus] = useState<ClientUserStatus | 'all'>('all');
  const [clientId, setClientId] = useState<string | 'all'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<ClientUserPerson | null>(null);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const usersQ = useGetClientUsersQuery({
    status,
    search,
    clientId: clientId === 'all' ? undefined : clientId,
    page,
    pageSize,
  });
  const clientsQ = useGetClientsQuery();

  const [deactivateUser, { isLoading: deactivating }] = useDeactivateClientUserMutation();
  const [reactivateUser, { isLoading: reactivating }] = useReactivateClientUserMutation();

  const rows = useMemo(() => usersQ.data?.rows ?? [], [usersQ.data]);

  // Status is per PERSON — deactivate/reactivate apply to every client the
  // person is mapped to (the API takes the person id).
  const handleDeactivate = async (person: ClientUserPerson) => {
    try {
      await deactivateUser({ id: person.id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${person.fullName} deactivated on all clients.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not deactivate user.' }));
    }
  };

  const handleReactivate = async (person: ClientUserPerson) => {
    try {
      await reactivateUser({ id: person.id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${person.fullName} reactivated on all clients.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not reactivate user.' }));
    }
  };

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[27%]">User</TableHead>
      <TableHead className="w-[14%]">Client</TableHead>
      <TableHead className="w-[14%]">Company</TableHead>
      <TableHead className="w-[10%] text-center">Status</TableHead>
      <TableHead className="w-[12%]">Added</TableHead>
      <TableHead className="w-[14%]">Created By</TableHead>
      <TableHead className="w-[9%] text-right">Actions</TableHead>
    </TableRow>
  );

  return (
    <>
      <AddClientUserDialog
        defaultClientId=""
        open={addUserOpen || editingPerson !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAddUserOpen(false);
            setEditingPerson(null);
          }
        }}
        editingPerson={editingPerson}
      />

      <PageHeader
        title="Client Users"
        description="All client users across all clients"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Client Users' },
        ]}
        actions={
          <Button onClick={() => setAddUserOpen(true)}>
            <Plus className="h-4 w-4" />
            Add User
          </Button>
        }
      />

      {/* Filter card */}
      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by name, email, client or company',
              width: 'w-[340px]',
            }}
            filters={
              <>
                <Select
                  value={status}
                  onValueChange={resetToFirstPage((v: string) => setStatus(v as ClientUserStatus | 'all'))}
                >
                  <SelectTrigger className="w-[150px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={clientId} onValueChange={resetToFirstPage(setClientId)}>
                  <SelectTrigger className="w-[220px]">
                    <SelectValue placeholder="All Clients" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Clients</SelectItem>
                    {(clientsQ.data ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.clientName ?? c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            }
            count={`${usersQ.data?.total ?? rows.length} ${(usersQ.data?.total ?? rows.length) === 1 ? 'user' : 'users'}`}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={tableHeader}
            isLoading={usersQ.isLoading}
            isError={usersQ.isError}
            errorState={<TableError entity="users" onRetry={usersQ.refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="users" filtered={search.length > 0 || status !== 'all' || clientId !== 'all'} onRetry={usersQ.refetch} />}
          >
            {/* One row per person; only Client lists one line per client
                (Company is shown once — one company per person). */}
            {rows.map((u) => (
              <TableRow key={u.id}>
                {/* User */}
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-foreground">{u.fullName}</span>
                    {u.assignments.some((a) => a.isPrimary) && (
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          </TooltipTrigger>
                          <TooltipContent>Primary contact on at least one client</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">{u.email}</div>
                </TableCell>

                {/* Client */}
                <TableCell className="text-[13px]">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{u.assignments[0]?.clientName ?? '—'}</span>
                    {u.assignments.length > 1 && (
                      <TooltipProvider delayDuration={200}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="shrink-0 cursor-default rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                              +{u.assignments.length - 1}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="space-y-0.5">
                            {u.assignments.map((a) => (
                              <div key={a.assignmentId}>{a.clientName}</div>
                            ))}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                </TableCell>

                {/* Company — a person is only ever mapped to clients within
                    one company, so show it once, not once per client. */}
                <TableCell className="align-top text-[13px]">
                  {[...new Set(u.assignments.map((a) => a.companyName))].join(', ')}
                </TableCell>

                {/* Status — per person (across all their clients), not per client */}
                <TableCell className="text-center">
                  <ClientUserStatusBadge status={personStatus(u)} />
                </TableCell>

                {/* Added */}
                <TableCell>{formatDate(earliestAddedAt(u))}</TableCell>

                {/* Created By */}
                <TableCell className="text-muted-foreground">{u.createdByName ?? '—'}</TableCell>

                {/* Actions — all person-level */}
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => setEditingPerson(u)}
                          >
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                    {personStatus(u) === 'inactive' ? (
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-green-600 hover:bg-green-50 hover:text-green-700"
                              disabled={reactivating}
                              onClick={() => handleReactivate(u)}
                            >
                              <ShieldCheck className="h-4 w-4" />
                              <span className="sr-only">Reactivate</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Reactivate on all clients</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                              disabled={deactivating}
                              onClick={() => handleDeactivate(u)}
                            >
                              <ShieldMinus className="h-4 w-4" />
                              <span className="sr-only">Deactivate</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Deactivate on all clients</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {!usersQ.isLoading && !usersQ.isError && usersQ.data && rows.length > 0 ? (
          <PaginationFooter
            page={usersQ.data.page}
            totalPages={usersQ.data.totalPages}
            total={usersQ.data.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : null}
      </Card>
    </>
  );
}
