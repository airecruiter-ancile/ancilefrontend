import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { selectSession } from '@/features/auth/authSlice';
import {
  resolveModuleOrder,
  useGetPermissionModulesQuery,
  useGetRoleByIdQuery,
  useReorderPermissionModulesMutation,
  useUpdateRoleMutation,
} from '@/features/roles/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { cn } from '@/lib/utils';
import {
  PERMISSION_MODULE_KEYS,
  PERMISSION_MODULE_LABEL,
  SUBSCRIPTION_ACTION_KEYS,
  SUBSCRIPTION_ACTION_LABEL,
  type PermissionModuleKey,
  type Role,
  type RoleActionKey,
  type RolePermissionMatrix,
  type SubscriptionActionKey,
} from '@/types/domain';

// `edit` is excluded here — `subscriptions:edit` no longer exists
// server-side (2026-10-05), replaced by the 6 granular actions rendered in
// their own section below (see SUBSCRIPTION_ACTION_KEYS). Every other
// module still uses the full 4-action set; only the `subscriptions` row's
// `edit` column renders a disabled placeholder (see the table body below).
const ACTIONS: RoleActionKey[] = ['view', 'add', 'edit', 'delete'];

function allTrue(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: true, add: true, edit: true, delete: true };
  }
  return out;
}

function allFalse(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: false, add: false, edit: false, delete: false };
  }
  return out;
}

function matrixEqual(a: RolePermissionMatrix, b: RolePermissionMatrix): boolean {
  return PERMISSION_MODULE_KEYS.every((module) =>
    ACTIONS.every((action) => a[module][action] === b[module][action]),
  );
}

function subscriptionActionsEqual(
  a: Record<SubscriptionActionKey, boolean>,
  b: Record<SubscriptionActionKey, boolean>,
): boolean {
  return SUBSCRIPTION_ACTION_KEYS.every((action) => a[action] === b[action]);
}

/**
 * One draggable module row in the permission matrix — same grip-handle
 * convention as `SortableTableRow` (Products/Packages/Package Categories),
 * but inlined here rather than reused directly: this row's drag handle
 * lives inside the existing Module-name cell (next to the "select all"
 * header's own checkbox column) instead of a brand-new leading column, and
 * the row this wraps is only the main view/add/edit/delete row — the
 * Subscriptions module's expandable actions sub-row renders as a sibling
 * `<TableRow>` right after it (see RoleEditor's table body), not part of
 * this draggable unit, so it just visually follows its parent module as
 * `moduleOrder` reorders without needing to be dragged as one DOM node.
 */
function SortableModuleRow({
  id,
  label,
  disabled,
  children,
  onRowClick,
}: {
  id: string;
  label: string;
  disabled: boolean;
  children: ReactNode;
  /** Clicking anywhere on the row (outside the drag handle/checkbox cells,
   * which stop propagation themselves) fires this — used by the
   * Subscriptions row to expand/collapse its action sub-panel without
   * requiring a precise click on its small "edit" checkbox. */
  onRowClick?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={cn(isDragging && 'relative z-10 bg-muted/60', onRowClick && 'cursor-pointer')}
      onClick={onRowClick}
    >
      <TableCell>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={disabled ? 'Reordering unavailable' : 'Drag to reorder'}
            disabled={disabled}
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'flex h-6 w-6 shrink-0 touch-none items-center justify-center text-muted-foreground',
              disabled
                ? 'cursor-not-allowed opacity-40'
                : 'cursor-grab hover:text-foreground active:cursor-grabbing',
            )}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
          {label}
        </div>
      </TableCell>
      {children}
    </TableRow>
  );
}

interface RoleEditorProps {
  role: Role;
}

export function RoleEditor({ role }: RoleEditorProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [updateRole] = useUpdateRoleMutation();
  // The roles LIST doesn't carry permission grants (rbac-admin.spec.md AC28) —
  // fetch the real matrix for whichever role is selected.
  const detailQ = useGetRoleByIdQuery(role.id);

  // Module row drag-to-reorder (rbac-admin, 2026-10-06) — persisted
  // server-side (`PermissionModule.sortOrder`) so the order is the same for
  // every role/staff member, not a per-viewer preference. Shared across
  // every role being edited, hence its own query rather than something
  // folded into `detailQ`.
  const modulesQ = useGetPermissionModulesQuery();
  const [reorderPermissionModules] = useReorderPermissionModulesMutation();
  const serverModuleOrder = useMemo(
    () => resolveModuleOrder(modulesQ.data ?? []),
    [modulesQ.data],
  );
  const [moduleOrder, setModuleOrder] = useState<PermissionModuleKey[]>(serverModuleOrder);
  useEffect(() => {
    setModuleOrder(serverModuleOrder);
  }, [serverModuleOrder]);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleModuleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = moduleOrder.indexOf(active.id as PermissionModuleKey);
    const newIndex = moduleOrder.indexOf(over.id as PermissionModuleKey);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(moduleOrder, oldIndex, newIndex);
    setModuleOrder(reordered);
    try {
      await reorderPermissionModules({ resources: reordered }).unwrap();
    } catch {
      setModuleOrder(serverModuleOrder);
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not save the new module order.' }),
      );
    }
  };

  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description);
  const [matrix, setMatrix] = useState<RolePermissionMatrix>(role.permissions);
  const [subscriptionActions, setSubscriptionActions] = useState<
    Record<SubscriptionActionKey, boolean>
  >(role.subscriptionActions);
  // `saving` drives the button's disabled/"Saving…" look; `savingRef` is a
  // synchronous mirror of it checked at the very top of `handleSave` — state
  // updates only take effect on the next render, which lags a genuine rapid
  // double-click by a frame or two, so the ref (updated immediately, no
  // render wait) is what actually blocks a second concurrent save.
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // Collapsed by default — clicking anywhere on the Subscriptions row (or
  // just its "edit"-column checkbox) toggles this, purely a display
  // concern. Works identically for Super Admin as for any other role: even
  // though Super Admin's 6 action checkboxes underneath are always
  // checked+disabled (it bypasses RBAC entirely, see fullMatrix() in
  // roles/api.ts), the panel itself still collapses/expands on click rather
  // than being permanently forced open.
  const [subscriptionActionsExpanded, setSubscriptionActionsExpanded] = useState(false);

  const readOnly = role.type === 'system';

  // The list-row `role.permissions`/`role.subscriptionActions` props are
  // always empty (rbac-admin.spec.md AC28) — the real saved values only
  // exist once `detailQ` loads, exactly like `handleReset` already accounts
  // for below.
  const baselineMatrix = detailQ.data?.permissions ?? role.permissions;
  const baselineSubscriptionActions =
    detailQ.data?.subscriptionActions ?? role.subscriptionActions;
  const isDirty =
    name !== role.name ||
    description !== role.description ||
    !matrixEqual(matrix, baselineMatrix) ||
    !subscriptionActionsEqual(subscriptionActions, baselineSubscriptionActions);

  useEffect(() => {
    setName(role.name);
    setDescription(role.description);
  }, [role]);

  useEffect(() => {
    if (detailQ.data) {
      setMatrix(detailQ.data.permissions);
      setSubscriptionActions(detailQ.data.subscriptionActions);
    }
  }, [detailQ.data]);

  const toggle = (module: keyof RolePermissionMatrix, action: RoleActionKey) => {
    if (readOnly) return;
    setMatrix((prev) => ({
      ...prev,
      [module]: { ...prev[module], [action]: !prev[module][action] },
    }));
  };

  // Every cell checked (any module/action, PLUS every subscription action)
  // drives the master checkbox's indeterminate/checked state
  // (rbac-admin.AC30). `subscriptions.edit` is excluded — it's a disabled
  // placeholder (see the table body below) that can never be true, so
  // including it would make "all checked" permanently unreachable.
  const allCells = [
    ...PERMISSION_MODULE_KEYS.flatMap((m) =>
      ACTIONS.filter((a) => !(m === 'subscriptions' && a === 'edit')).map((a) => matrix[m][a]),
    ),
    ...SUBSCRIPTION_ACTION_KEYS.map((a) => subscriptionActions[a]),
  ];
  const allChecked = allCells.every(Boolean);
  const someChecked = allCells.some(Boolean);

  const toggleAll = () => {
    if (readOnly) return;
    const next = !allChecked;
    setMatrix(next ? allTrue() : allFalse());
    const nextSubscriptionActions = {} as Record<SubscriptionActionKey, boolean>;
    for (const action of SUBSCRIPTION_ACTION_KEYS) {
      nextSubscriptionActions[action] = next;
    }
    setSubscriptionActions(nextSubscriptionActions);
  };

  const toggleSubscriptionAction = (action: SubscriptionActionKey) => {
    if (readOnly) return;
    setSubscriptionActions((prev) => ({ ...prev, [action]: !prev[action] }));
  };

  const toggleColumn = (action: RoleActionKey) => {
    if (readOnly) return;
    const columnAllChecked = PERMISSION_MODULE_KEYS.every(
      (m) => m === 'subscriptions' && action === 'edit' ? true : matrix[m][action],
    );
    setMatrix((prev) => {
      const next = { ...prev };
      for (const module of PERMISSION_MODULE_KEYS) {
        if (module === 'subscriptions' && action === 'edit') continue;
        next[module] = { ...next[module], [action]: !columnAllChecked };
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await updateRole({
        id: role.id,
        name,
        description,
        permissions: matrix,
        subscriptionActions,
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
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleReset = () => {
    setName(role.name);
    setDescription(role.description);
    // `role.permissions`/`role.subscriptionActions` (the list-row props) are
    // always empty — the real saved values only exist on the detail query's
    // data.
    setMatrix(detailQ.data?.permissions ?? role.permissions);
    setSubscriptionActions(detailQ.data?.subscriptionActions ?? role.subscriptionActions);
    dispatch(
      toastPushed({
        variant: 'info',
        message: 'Changes discarded.',
      }),
    );
  };

  return (
    <Card className="flex min-h-0 flex-1 flex-col">
      <CardHeader className="shrink-0">
        <CardTitle>Role editor — {role.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col space-y-4 overflow-hidden">
        <div className="grid shrink-0 grid-cols-1 gap-3 md:grid-cols-2">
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

        <div className="flex min-h-0 flex-1 flex-col">
          <h3 className="mb-2 shrink-0 text-sm font-semibold">Module permissions</h3>
          <div className="min-h-0 flex-1 overflow-hidden rounded-md border">
            {/* table-layout: fixed pins every column's width to the header
                row permanently — without it, a browser's default auto
                layout re-measures column widths against EVERY row's
                content, including the wide subscription-actions sub-row
                below, which was shifting the view/add/edit/delete column
                boundaries out of alignment with their own header
                checkboxes whenever that sub-row was present. */}
            <Table wrapperClassName="h-full" className="table-fixed">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead className="w-[40%]">
                    <label className="inline-flex items-center gap-1.5 normal-case tracking-normal text-foreground">
                      <input
                        type="checkbox"
                        aria-label="Select all permissions"
                        className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = someChecked && !allChecked;
                        }}
                        disabled={readOnly}
                        onChange={toggleAll}
                      />
                      Module
                    </label>
                  </TableHead>
                  {ACTIONS.map((a) => (
                    <TableHead key={a} className="w-[15%] text-center">
                      <label className="inline-flex items-center justify-center gap-1.5 normal-case tracking-normal">
                        <input
                          type="checkbox"
                          aria-label={`Select all ${a}`}
                          className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
                          checked={PERMISSION_MODULE_KEYS.every((m) =>
                          m === 'subscriptions' && a === 'edit' ? true : matrix[m][a],
                        )}
                          disabled={readOnly}
                          onChange={() => toggleColumn(a)}
                        />
                        {a}
                      </label>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                <DndContext
                  sensors={dndSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleModuleDragEnd}
                >
                  <SortableContext items={moduleOrder} strategy={verticalListSortingStrategy}>
                {moduleOrder.map((module) => (
                  <Fragment key={module}>
                    <SortableModuleRow
                      id={module}
                      disabled={readOnly}
                      label={PERMISSION_MODULE_LABEL[module]}
                      // Clicking anywhere on the Subscriptions row expands/
                      // collapses its action sub-panel — not just its small
                      // "edit"-column checkbox, which was easy to miss. Every
                      // per-action cell below stops its own click from
                      // bubbling here so checking view/add/delete doesn't
                      // also toggle the panel.
                      onRowClick={
                        module === 'subscriptions'
                          ? () => setSubscriptionActionsExpanded((v) => !v)
                          : undefined
                      }
                    >
                      {ACTIONS.map((action) => {
                        // `subscriptions:edit` no longer exists server-side
                        // (2026-10-05) — replaced by the 6 granular actions
                        // rendered in an expandable row directly below this
                        // one. Stays a checkbox visually (matching every
                        // other cell in the grid), but acts as an
                        // expand/collapse toggle rather than a grant/deny
                        // control — checked means "expanded", not "granted".
                        if (module === 'subscriptions' && action === 'edit') {
                          return (
                            <TableCell
                              key={action}
                              className="text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                aria-label={
                                  subscriptionActionsExpanded
                                    ? 'Collapse subscription actions'
                                    : 'Expand subscription actions'
                                }
                                aria-expanded={subscriptionActionsExpanded}
                                className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
                                // Super Admin (readOnly) displays every cell
                                // as checked (fullMatrix(), see roles/api.ts)
                                // since it bypasses RBAC entirely rather than
                                // holding real per-cell grants — this one
                                // cell isn't a real grant at all (it's the
                                // expand toggle), so it mirrors that same
                                // all-checked convention here instead of
                                // tracking expand state, to stay visually
                                // consistent with the rest of the row.
                                checked={readOnly ? true : subscriptionActionsExpanded}
                                disabled={readOnly}
                                onChange={() => setSubscriptionActionsExpanded((v) => !v)}
                              />
                            </TableCell>
                          );
                        }
                        return (
                          <TableCell
                            key={action}
                            className="text-center"
                            onClick={module === 'subscriptions' ? (e) => e.stopPropagation() : undefined}
                          >
                            <input
                              type="checkbox"
                              aria-label={`${PERMISSION_MODULE_LABEL[module]} · ${action}`}
                              className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
                              checked={matrix[module][action]}
                              disabled={readOnly}
                              onChange={() => toggle(module, action)}
                            />
                          </TableCell>
                        );
                      })}
                    </SortableModuleRow>
                    {module === 'subscriptions' && subscriptionActionsExpanded ? (
                      <TableRow key={`${module}-actions`}>
                        <TableCell className="border-0 p-0" />
                        <TableCell colSpan={ACTIONS.length} className="bg-muted/30 py-3">
                          {/* A fixed 4-column grid (matching the real
                              view/add/edit/delete columns above) breaks
                              down here — these labels are full phrases
                              ("Change Billing Date"), not single words, so
                              a narrow column clips/overlaps the next
                              checkbox. Each label gets its own
                              fixed-width cell sized for the longest one
                              instead, 2 per row — still a clean grid, just
                              sized to its actual content. */}
                          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pl-12">
                            {SUBSCRIPTION_ACTION_KEYS.map((action) => (
                              <label
                                key={action}
                                className="flex items-center gap-2 text-sm normal-case tracking-normal"
                              >
                                <input
                                  type="checkbox"
                                  aria-label={SUBSCRIPTION_ACTION_LABEL[action]}
                                  className="h-4 w-4 shrink-0 accent-primary disabled:cursor-not-allowed"
                                  checked={subscriptionActions[action]}
                                  disabled={readOnly}
                                  onChange={() => toggleSubscriptionAction(action)}
                                />
                                <span className="truncate">{SUBSCRIPTION_ACTION_LABEL[action]}</span>
                              </label>
                            ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                ))}
                  </SortableContext>
                </DndContext>
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2">
          <Button variant="outline" onClick={handleReset} disabled={readOnly || saving || !isDirty}>
            Reset
          </Button>
          <Button onClick={handleSave} disabled={readOnly || saving || !isDirty}>
            {saving ? 'Saving…' : 'Save role'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
