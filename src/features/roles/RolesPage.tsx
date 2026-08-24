import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { CreateRoleDialog } from '@/features/roles/CreateRoleDialog';
import { RoleEditor } from '@/features/roles/RoleEditor';
import {
  useDeleteRoleMutation,
  useGetRolesQuery,
} from '@/features/roles/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Role } from '@/types/domain';

export default function RolesPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const rolesQ = useGetRolesQuery();
  const [deleteRole] = useDeleteRoleMutation();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);

  const roles = useMemo(() => rolesQ.data ?? [], [rolesQ.data]);

  useEffect(() => {
    if (!selectedRoleId && roles.length > 0) {
      // Default to first non-system role so the matrix is editable at first glance
      const firstEditable = roles.find((r) => r.type !== 'system') ?? roles[0];
      setSelectedRoleId(firstEditable.id);
    }
  }, [roles, selectedRoleId]);

  const selectedRole =
    roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;

  const handleDelete = async (role: Role) => {
    if (role.type === 'system') {
      dispatch(
        toastPushed({
          variant: 'warning',
          message: 'System roles cannot be deleted.',
        }),
      );
      return;
    }
    if (role.userCount > 0) {
      dispatch(
        toastPushed({
          variant: 'warning',
          message: `Reassign ${role.userCount} user${role.userCount === 1 ? '' : 's'} before deleting this role.`,
        }),
      );
      return;
    }
    try {
      await deleteRole({
        id: role.id,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Role "${role.name}" deleted.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not delete role.',
        }),
      );
    }
  };

  return (
    <>
      <PageHeader
        title="Roles & Permissions"
        description="Dynamic role-based access control — module and action level. System roles are read-only; create custom roles for anything else."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Create role
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Roles</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {rolesQ.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Users</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((r) => (
                    <TableRow
                      key={r.id}
                      data-state={r.id === selectedRoleId ? 'selected' : undefined}
                      className={
                        r.id === selectedRoleId ? 'bg-muted/40' : undefined
                      }
                    >
                      <TableCell>
                        <div className="font-medium">{r.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.description}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            r.type === 'system'
                              ? 'purple'
                              : r.type === 'custom'
                                ? 'info'
                                : 'muted'
                          }
                        >
                          {r.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.userCount}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={r.status === 'active' ? 'success' : 'muted'}
                        >
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedRoleId(r.id)}
                          >
                            {r.type === 'system' ? 'View' : 'Edit'}
                          </Button>
                          {r.type === 'custom' ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => handleDelete(r)}
                            >
                              Delete
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {selectedRole ? <RoleEditor role={selectedRole} /> : null}
      </div>

      <CreateRoleDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(id) => setSelectedRoleId(id)}
      />
    </>
  );
}
