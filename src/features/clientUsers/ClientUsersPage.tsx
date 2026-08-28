import { Plus, ShieldCheck, ShieldMinus, Star, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge, type BadgeProps } from '@/components/ui/badge';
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
import { selectSession } from '@/features/auth/authSlice';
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
import type { ClientUser, ClientUserStatus, FunnelChannel } from '@/types/domain';

const STATUS_LABEL: Record<ClientUserStatus, { label: string; variant: BadgeProps['variant'] }> = {
  active: { label: 'Active', variant: 'success' },
  invited: { label: 'Invited', variant: 'warning' },
  inactive: { label: 'Inactive', variant: 'muted' },
  expired: { label: 'Expired', variant: 'destructive' },
};

const FUNNEL_LABEL: Record<FunnelChannel, { label: string; variant: BadgeProps['variant'] }> = {
  both: { label: 'Web + Mobile', variant: 'success' },
  web: { label: 'Web Only', variant: 'info' },
  mobile: { label: 'Mobile Only', variant: 'info' },
  pending: { label: 'Pending', variant: 'muted' },
  none: { label: 'Paused', variant: 'destructive' },
};

export default function ClientUsersPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);

  const [status, setStatus] = useState<ClientUserStatus | 'all'>('all');
  const [clientId, setClientId] = useState<string | 'all'>('all');
  const [search, setSearch] = useState('');
  const [addUserOpen, setAddUserOpen] = useState(false);

  const usersQ = useGetClientUsersQuery({
    status,
    search,
    clientId: clientId === 'all' ? undefined : clientId,
  });
  const clientsQ = useGetClientsQuery();

  const [resendInvite, { isLoading: resending }] = useResendClientUserInviteMutation();
  const [deactivateUser, { isLoading: deactivating }] = useDeactivateClientUserMutation();
  const [reactivateUser, { isLoading: reactivating }] = useReactivateClientUserMutation();

  const rows = useMemo(() => usersQ.data ?? [], [usersQ.data]);

  const handleResend = async (user: ClientUser) => {
    try {
      await resendInvite({ id: user.id, actor: session?.displayName ?? 'BM Admin' }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `Invitation resent to ${user.email}.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not resend invitation.' }));
    }
  };

  const handleDeactivate = async (user: ClientUser) => {
    try {
      await deactivateUser({ id: user.id, actor: session?.displayName ?? 'BM Admin' }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${user.fullName} deactivated. Funnel access revoked.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not deactivate user.' }));
    }
  };

  const handleReactivate = async (user: ClientUser) => {
    try {
      await reactivateUser({ id: user.id, actor: session?.displayName ?? 'BM Admin' }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${user.fullName} reactivated — invitation resent.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not reactivate user.' }));
    }
  };

  const tableHeader = (
    <TableRow>
      <TableHead>User</TableHead>
      <TableHead>Customer</TableHead>
      <TableHead className="text-center">Status</TableHead>
      <TableHead>Invited</TableHead>
      <TableHead>Created By</TableHead>
      <TableHead className="text-center">Funnel Access</TableHead>
      <TableHead className="text-right">Actions</TableHead>
    </TableRow>
  );


  return (
    <>
      <AddClientUserDialog defaultClientId="" open={addUserOpen} onOpenChange={setAddUserOpen} />

      <PageHeader
        title="Client Users"
        description="All Funnel users across all customers"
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
              onChange: setSearch,
              placeholder: 'Search by name, email or customer',
              width: 'w-[280px]',
            }}
            filters={
              <>
                <Select value={status} onValueChange={(v) => setStatus(v as ClientUserStatus | 'all')}>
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

                <Select value={clientId} onValueChange={setClientId}>
                  <SelectTrigger className="w-[220px]">
                    <SelectValue placeholder="All Customers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Customers</SelectItem>
                    {(clientsQ.data ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            }
            count={`${rows.length} ${rows.length === 1 ? 'user' : 'users'}`}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={tableHeader}
            isLoading={usersQ.isLoading}
            isError={usersQ.isError}
            errorState={<TableError entity="users" onRetry={usersQ.refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="users" filtered={search.length > 0 || status !== 'all' || clientId !== 'all'} onRetry={usersQ.refetch} />}
          >
            {rows.map((u) => {
              const s = STATUS_LABEL[u.status];
              const f = FUNNEL_LABEL[u.funnelAccess];
              return (
                <TableRow key={u.id}>
                  {/* User */}
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-foreground">{u.fullName}</span>
                      {u.isPrimary && (
                        <TooltipProvider delayDuration={300}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            </TooltipTrigger>
                            <TooltipContent>Primary contact</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </TableCell>

                  {/* Customer */}
                  <TableCell className="text-[13px]">{u.clientName}</TableCell>

                  {/* Status */}
                  <TableCell className="text-center">
                    <Badge variant={s.variant}>{s.label}</Badge>
                  </TableCell>

                  {/* Invited */}
                  <TableCell>{formatDate(u.invitedAt)}</TableCell>

                  {/* Created By */}
                  <TableCell className="text-muted-foreground">{u.createdBy}</TableCell>

                  {/* Funnel Access */}
                  <TableCell className="text-center">
                    <Badge variant={f.variant}>{f.label}</Badge>
                  </TableCell>

                  {/* Actions */}
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {u.status === 'invited' && (
                        <TooltipProvider delayDuration={300}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                disabled={resending}
                                onClick={() => handleResend(u)}
                              >
                                <Undo2 className="h-4 w-4" />
                                <span className="sr-only">Resend invitation</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Resend invitation</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                      {(u.status === 'active' || u.status === 'invited') && (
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
                            <TooltipContent>Deactivate</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                      {u.status === 'inactive' && (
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
                            <TooltipContent>Reactivate</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        </CardContent>
      </Card>
    </>
  );
}
