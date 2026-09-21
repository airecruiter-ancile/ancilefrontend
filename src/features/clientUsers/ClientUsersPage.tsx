import { Pencil, Plus, ShieldCheck, ShieldMinus, Star, Undo2 } from 'lucide-react';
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
  useResendClientUserInviteMutation,
} from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { ClientUserAssignment, ClientUserPerson, ClientUserStatus } from '@/types/domain';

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

  const [resendInvite, { isLoading: resending }] = useResendClientUserInviteMutation();
  const [deactivateUser, { isLoading: deactivating }] = useDeactivateClientUserMutation();
  const [reactivateUser, { isLoading: reactivating }] = useReactivateClientUserMutation();

  const rows = useMemo(() => usersQ.data?.rows ?? [], [usersQ.data]);

  // All three act on a specific (person, client) assignment now, not the
  // person as a whole — a person mapped to several clients keeps whatever
  // access they have on the ones not being acted on here.
  const handleResend = async (assignment: ClientUserAssignment, email: string) => {
    try {
      await resendInvite({ id: assignment.assignmentId }).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: `Invitation re-sent to ${email} for ${assignment.clientName}.` }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not resend invitation.' }));
    }
  };

  const handleDeactivate = async (assignment: ClientUserAssignment, fullName: string) => {
    try {
      await deactivateUser({ id: assignment.assignmentId }).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: `${fullName} deactivated on ${assignment.clientName}.` }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not deactivate user.' }));
    }
  };

  const handleReactivate = async (assignment: ClientUserAssignment, fullName: string) => {
    try {
      await reactivateUser({ id: assignment.assignmentId }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${fullName} reactivated on ${assignment.clientName} — invitation re-sent.`,
        }),
      );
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
      <TableHead className="w-[12%]">Invited</TableHead>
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
                    <SelectItem value="invited">Invited</SelectItem>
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
            {/* One row per person; the Client/Company/Status/Invited/Actions
                cells each stack one line per client they're mapped to, in
                the same order, so the lines stay aligned across columns. */}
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
                  <div className="space-y-2">
                    {u.assignments.map((a) => (
                      <div key={a.assignmentId}>{a.clientName}</div>
                    ))}
                  </div>
                </TableCell>

                {/* Company — a person is only ever mapped to clients within
                    one company, so show it once, not once per client. */}
                <TableCell className="align-top text-[13px]">
                  {[...new Set(u.assignments.map((a) => a.companyName))].join(', ')}
                </TableCell>

                {/* Status */}
                <TableCell className="text-center">
                  <div className="space-y-2">
                    {u.assignments.map((a) => (
                      <div key={a.assignmentId}>
                        <ClientUserStatusBadge status={a.status} />
                      </div>
                    ))}
                  </div>
                </TableCell>

                {/* Invited */}
                <TableCell>
                  <div className="space-y-2">
                    {u.assignments.map((a) => (
                      <div key={a.assignmentId}>{a.invitedAt ? formatDate(a.invitedAt) : '—'}</div>
                    ))}
                  </div>
                </TableCell>

                {/* Created By */}
                <TableCell className="text-muted-foreground">{u.createdByName ?? '—'}</TableCell>

                {/* Actions — Edit is person-level (name/email/clients), so
                    it renders once per row, not stacked per assignment
                    like Resend/Deactivate/Reactivate below. */}
                <TableCell className="text-right">
                  <div className="flex items-start justify-end gap-1">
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
                    <div className="space-y-2">
                    {u.assignments.map((a) => (
                      <div key={a.assignmentId} className="flex items-center justify-end gap-1">
                        {a.status === 'invited' && (
                          <TooltipProvider delayDuration={300}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8"
                                  disabled={resending}
                                  onClick={() => handleResend(a, u.email)}
                                >
                                  <Undo2 className="h-4 w-4" />
                                  <span className="sr-only">Resend invitation</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Resend invitation</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        {(a.status === 'active' || a.status === 'invited') && (
                          <TooltipProvider delayDuration={300}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                                  disabled={deactivating}
                                  onClick={() => handleDeactivate(a, u.fullName)}
                                >
                                  <ShieldMinus className="h-4 w-4" />
                                  <span className="sr-only">Deactivate</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Deactivate</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        {a.status === 'inactive' && (
                          <TooltipProvider delayDuration={300}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-green-600 hover:bg-green-50 hover:text-green-700"
                                  disabled={reactivating}
                                  onClick={() => handleReactivate(a, u.fullName)}
                                >
                                  <ShieldCheck className="h-4 w-4" />
                                  <span className="sr-only">Reactivate</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Reactivate</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                      </div>
                    ))}
                    </div>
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
