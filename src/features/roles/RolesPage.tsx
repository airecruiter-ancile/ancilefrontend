import { Eye, EllipsisVertical, Plus, SquarePen, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  TableCell,
  TableHead,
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
import type { Role, RoleType } from '@/types/domain';

// Display-only labels — r.type/r.status themselves stay their raw lowercase
// values (compared against elsewhere, e.g. `role.type === 'system'`); only
// how they're rendered here changes.
const ROLE_TYPE_LABEL: Record<RoleType, string> = {
  system: 'System',
  standard: 'Standard',
  custom: 'Custom',
};

export default function RolesPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const rolesQ = useGetRolesQuery({ page, pageSize });
  const { isError, refetch } = rolesQ;
  const [deleteRole] = useDeleteRoleMutation();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);

  const roles = useMemo(() => rolesQ.data?.rows ?? [], [rolesQ.data]);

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
    <div className="flex h-full flex-col">
      <div className="shrink-0">
        <PageHeader
          title="Roles & Permissions"
          description="Dynamic role-based access control — module and action level. System roles are read-only; create custom roles for anything else."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Roles & Permissions' },
          ]}
          actions={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Create Role
            </Button>
          }
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 xl:flex-row">
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardHeader className="shrink-0">
            <CardTitle>Roles</CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 p-0">
            <DataTable
              className="table-fixed"
              header={
                <TableRow>
                  <TableHead className="w-[51%]">Role</TableHead>
                  <TableHead className="w-[14%] text-center">Type</TableHead>
                  <TableHead className="w-[12%] text-right">Users</TableHead>
                  <TableHead className="w-[14%] text-center">Status</TableHead>
                  <TableHead className="w-[9%] text-right">Actions</TableHead>
                </TableRow>
              }
              isLoading={rolesQ.isLoading}
              isEmpty={roles.length === 0}
              isError={isError}
              errorState={<TableError entity="roles" onRetry={refetch} />}
              emptyState={<TableEmpty entity="roles" onRetry={refetch} />}
            >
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
                  <TableCell className="text-center">
                    <Badge
                      variant={
                        r.type === 'system'
                          ? 'purple'
                          : r.type === 'custom'
                            ? 'info'
                            : 'muted'
                      }
                    >
                      {ROLE_TYPE_LABEL[r.type]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.userCount}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge
                      variant={r.status === 'active' ? 'success' : 'muted'}
                    >
                      {r.status === 'active' ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label="Role actions"
                        >
                          <EllipsisVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setSelectedRoleId(r.id)}>
                          {r.type === 'system' ? (
                            <Eye className="h-4 w-4" />
                          ) : (
                            <SquarePen className="h-4 w-4" />
                          )}
                          {r.type === 'system' ? 'View' : 'Edit'}
                        </DropdownMenuItem>
                        {r.type !== 'system' ? (
                          <DropdownMenuItem
                            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                            onClick={() => handleDelete(r)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          </CardContent>
          {!rolesQ.isLoading && !isError && rolesQ.data && roles.length > 0 ? (
            <PaginationFooter
              page={rolesQ.data.page}
              totalPages={rolesQ.data.totalPages}
              total={rolesQ.data.total}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={resetToFirstPage(setPageSize)}
            />
          ) : null}
        </Card>

        {selectedRole ? <RoleEditor role={selectedRole} /> : null}
      </div>

      <CreateRoleDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(id) => setSelectedRoleId(id)}
      />
    </div>
  );
}
