import { Plus, Search, UserRound } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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

  return (
    <>
      <AddClientUserDialog defaultClientId="" open={addUserOpen} onOpenChange={setAddUserOpen} />

      {/* ── Page header ── */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="page-title">Client Users</h1>
          <p className="mt-1 page-desc">All Funnel users across all customers</p>
        </div>
        <Button onClick={() => setAddUserOpen(true)}>
          <Plus className="h-4 w-4" />
          Add User
        </Button>
      </div>

      {/* ── Search + filter toolbar ── */}
      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              placeholder="Search by name, email or customer"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-[280px] pl-8"
              aria-label="Search client users"
            />
          </div>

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

          <span className="ml-auto detail-label">
            {rows.length} {rows.length === 1 ? 'user' : 'users'}
          </span>
        </CardContent>
      </Card>

      {/* ── Table ── */}
      <Card>
        <CardContent className="p-0 overflow-y-auto max-h-[calc(100vh-18rem)]">
          {usersQ.isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : usersQ.isError ? (
            <EmptyState
              title="Couldn't load users"
              action={
                <Button variant="outline" onClick={() => usersQ.refetch()}>
                  Retry
                </Button>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<UserRound className="h-6 w-6" />}
              title="No users match those filters"
              description="Try a different combination of status and customer."
            />
          ) : (
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Invited</TableHead>
                  <TableHead>Created By</TableHead>
                  <TableHead>Funnel Access</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((u) => {
                  const s = STATUS_LABEL[u.status];
                  const f = FUNNEL_LABEL[u.funnelAccess];
                  return (
                    <TableRow key={u.id}>
                      {/* User */}
                      <TableCell>
                        <div className="font-semibold text-foreground">{u.fullName}</div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </TableCell>

                      {/* Customer */}
                      <TableCell className="text-[13px]">{u.clientName}</TableCell>

                      {/* Status */}
                      <TableCell>
                        <Badge variant={s.variant}>{s.label}</Badge>
                      </TableCell>

                      {/* Invited */}
                      <TableCell>{formatDate(u.invitedAt)}</TableCell>

                      {/* Created By */}
                      <TableCell className="text-muted-foreground">{u.createdBy}</TableCell>

                      {/* Funnel Access */}
                      <TableCell>
                        <Badge variant={f.variant}>{f.label}</Badge>
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {u.status === 'invited' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={resending}
                              onClick={() => handleResend(u)}
                            >
                              Resend
                            </Button>
                          )}
                          {(u.status === 'active' || u.status === 'invited') && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={deactivating}
                              className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                              onClick={() => handleDeactivate(u)}
                            >
                              Deactivate
                            </Button>
                          )}
                          {u.status === 'inactive' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={reactivating}
                              onClick={() => handleReactivate(u)}
                            >
                              Reactivate
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
