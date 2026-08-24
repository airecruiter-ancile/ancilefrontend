import { useEffect, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { selectSession } from '@/features/auth/authSlice';
import { useUpdateRoleMutation } from '@/features/roles/api';
import { toastPushed } from '@/features/ui/toastSlice';
import {
  PERMISSION_MODULE_KEYS,
  PERMISSION_MODULE_LABEL,
  type Role,
  type RoleActionKey,
  type RolePermissionMatrix,
} from '@/types/domain';

const ACTIONS: RoleActionKey[] = ['view', 'add', 'edit', 'delete'];

interface RoleEditorProps {
  role: Role;
}

export function RoleEditor({ role }: RoleEditorProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [updateRole, { isLoading }] = useUpdateRoleMutation();

  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description);
  const [matrix, setMatrix] = useState<RolePermissionMatrix>(role.permissions);

  const readOnly = role.type === 'system';

  useEffect(() => {
    setName(role.name);
    setDescription(role.description);
    setMatrix(role.permissions);
  }, [role]);

  const toggle = (module: keyof RolePermissionMatrix, action: RoleActionKey) => {
    if (readOnly) return;
    setMatrix((prev) => ({
      ...prev,
      [module]: { ...prev[module], [action]: !prev[module][action] },
    }));
  };

  const handleSave = async () => {
    try {
      await updateRole({
        id: role.id,
        name,
        description,
        permissions: matrix,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Role "${name}" saved.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not save role.',
        }),
      );
    }
  };

  const handleReset = () => {
    setName(role.name);
    setDescription(role.description);
    setMatrix(role.permissions);
    dispatch(
      toastPushed({
        variant: 'info',
        message: 'Changes discarded.',
      }),
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Role editor — {role.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {readOnly ? (
          <div className="rounded-md border border-amber-100 bg-amber-50 p-3 text-xs text-amber-900">
            System roles are locked — their permissions cannot be edited. Clone
            into a custom role to adjust.
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="re-name">Role name</Label>
            <Input
              id="re-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="re-desc">Description</Label>
            <Input
              id="re-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={readOnly}
            />
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Module permissions</h3>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Module</th>
                  {ACTIONS.map((a) => (
                    <th key={a} className="px-3 py-2 text-center">
                      {a}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_MODULE_KEYS.map((module) => (
                  <tr key={module} className="border-t">
                    <td className="px-3 py-2">
                      {PERMISSION_MODULE_LABEL[module]}
                    </td>
                    {ACTIONS.map((action) => (
                      <td key={action} className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${PERMISSION_MODULE_LABEL[module]} · ${action}`}
                          className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
                          checked={matrix[module][action]}
                          disabled={readOnly}
                          onChange={() => toggle(module, action)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handleReset} disabled={readOnly || isLoading}>
            Reset
          </Button>
          <Button onClick={handleSave} disabled={readOnly || isLoading}>
            {isLoading ? 'Saving…' : 'Save role'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
