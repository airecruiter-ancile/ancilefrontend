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
import { ChevronDown, CircleCheck, GripVertical, Info } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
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
import {
  resolveModuleOrder,
  useGetPermissionModulesQuery,
  useGetRoleByIdQuery,
  useReorderPermissionModulesMutation,
  useUpdateRoleMutation,
} from '@/features/roles/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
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

// `subscriptions:edit` is skipped — it isn't a real grant (the arrow in that
// cell only expands the subscription actions), and the server drops it on
// save, so comparing it would leave the form looking changed after a save.
function matrixEqual(a: RolePermissionMatrix, b: RolePermissionMatrix): boolean {
  return PERMISSION_MODULE_KEYS.every((module) =>
    ACTIONS.every(
      (action) =>
        (module === 'subscriptions' && action === 'edit') || a[module][action] === b[module][action],
    ),
  );
}

function subscriptionActionsEqual(
  a: Record<SubscriptionActionKey, boolean>,
  b: Record<SubscriptionActionKey, boolean>,
): boolean {
  return SUBSCRIPTION_ACTION_KEYS.every((action) => a[action] === b[action]);
}

/** A native checkbox that can also show a dash for "some, not all". */
function TriStateCheckbox({
  checked,
  indeterminate,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked'> & {
  checked: boolean;
  indeterminate: boolean;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = indeterminate && !checked;
      }}
      className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
      {...props}
    />
  );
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
  label: ReactNode;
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
      <TableCell className="py-2.5">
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
          <div className="min-w-0">{label}</div>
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

  // What's saved on the server — the form is "changed" only when it differs
  // from this. Loaded from the detail query (the list-row `role` props carry
  // empty grants, rbac-admin.spec.md AC28) and replaced by the role the save
  // itself returns, so Save/Reset disable the moment a save succeeds rather
  // than depending on when the refetches land.
  const [baseline, setBaseline] = useState<Role>(role);
  const isDirty =
    name !== baseline.name ||
    description !== baseline.description ||
    !matrixEqual(matrix, baseline.permissions) ||
    !subscriptionActionsEqual(subscriptionActions, baseline.subscriptionActions);

  const applySaved = (saved: Role) => {
    setBaseline(saved);
    setName(saved.name);
    setDescription(saved.description);
    setMatrix(saved.permissions);
    setSubscriptionActions(saved.subscriptionActions);
  };

  useEffect(() => {
    setName(role.name);
    setDescription(role.description);
    setBaseline((prev) => ({ ...prev, name: role.name, description: role.description }));
  }, [role]);

  useEffect(() => {
    if (detailQ.data) {
      applySaved(detailQ.data);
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

  const subscriptionActionCount = SUBSCRIPTION_ACTION_KEYS.filter((a) => subscriptionActions[a]).length;
  const allSubscriptionActions = subscriptionActionCount === SUBSCRIPTION_ACTION_KEYS.length;

  /** The Subscriptions row's Edit box — grants or clears all 6 edit actions. */
  const toggleAllSubscriptionActions = () => {
    if (readOnly) return;
    const next = {} as Record<SubscriptionActionKey, boolean>;
    for (const action of SUBSCRIPTION_ACTION_KEYS) {
      next[action] = !allSubscriptionActions;
    }
    setSubscriptionActions(next);
  };

  const toggleSubscriptionAction = (action: SubscriptionActionKey) => {
    if (readOnly) return;
    setSubscriptionActions((prev) => ({ ...prev, [action]: !prev[action] }));
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await updateRole({
        id: role.id,
        name,
        description,
        permissions: matrix,
        subscriptionActions,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      applySaved(saved);
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Role "${name}" saved.`,
        }),
      );
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: parseApiError(err, 'Could not save role.').message,
        }),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleReset = () => {
    applySaved(baseline);
    dispatch(
      toastPushed({
        variant: 'info',
        message: 'Changes discarded.',
      }),
    );
  };

  const columnCount = ACTIONS.length + 2;

  return (
    <Card className="flex min-h-0 flex-1 flex-col">
      <CardHeader className="shrink-0 pb-4">
        <CardTitle>Role editor — {role.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
        <div className="grid shrink-0 grid-cols-1 gap-3 md:grid-cols-[2fr_3fr]">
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
            {/* One line, the Role name's height — the two fields end level. */}
            <Input
              id="re-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={readOnly}
              title={description || undefined}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Module permissions</h3>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5" aria-hidden />A dash indicates partial access
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border">
            {/* table-layout: fixed pins every column's width to the header
                row permanently — the full-width subscription edit-actions
                panel below would otherwise re-measure and shift the
                view/add/edit/delete columns out of line with their headers. */}
            <Table wrapperClassName="h-full" className="min-w-[560px] table-fixed">
              <TableHeader className="sticky top-0 z-10 bg-muted">
                <TableRow className="hover:bg-transparent">
                  <TableHead>
                    <label className="inline-flex items-center gap-2 font-normal normal-case tracking-normal text-muted-foreground">
                      <TriStateCheckbox
                        aria-label="Select all permissions"
                        checked={allChecked}
                        indeterminate={someChecked}
                        disabled={readOnly}
                        onChange={toggleAll}
                      />
                      Select all permissions
                    </label>
                  </TableHead>
                  {ACTIONS.map((a) => (
                    <TableHead key={a} className="w-[13%] text-center capitalize">
                      {a}
                    </TableHead>
                  ))}
                  <TableHead className="w-14" aria-label="Expand" />
                </TableRow>
              </TableHeader>
              <TableBody>
                <DndContext
                  sensors={dndSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleModuleDragEnd}
                >
                  <SortableContext items={moduleOrder} strategy={verticalListSortingStrategy}>
                    {moduleOrder.map((module) => {
                      const isSubscriptions = module === 'subscriptions';
                      return (
                        <Fragment key={module}>
                          <SortableModuleRow
                            id={module}
                            disabled={readOnly}
                            label={
                              isSubscriptions ? (
                                <>
                                  <div className="font-semibold">{PERMISSION_MODULE_LABEL[module]}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {subscriptionActionCount} of {SUBSCRIPTION_ACTION_KEYS.length} edit
                                    permissions
                                  </div>
                                </>
                              ) : (
                                PERMISSION_MODULE_LABEL[module]
                              )
                            }
                            // Clicking anywhere on the Subscriptions row opens/
                            // closes its edit-permissions panel; every checkbox
                            // cell stops its own click from bubbling here.
                            onRowClick={
                              isSubscriptions
                                ? () => setSubscriptionActionsExpanded((v) => !v)
                                : undefined
                            }
                          >
                            {ACTIONS.map((action) => (
                              <TableCell
                                key={action}
                                className="text-center"
                                onClick={isSubscriptions ? (e) => e.stopPropagation() : undefined}
                              >
                                {/* `subscriptions:edit` isn't a grant of its own
                                    (2026-10-05) — this box stands for the 6
                                    granular edit actions: checked = all,
                                    dash = some. */}
                                {isSubscriptions && action === 'edit' ? (
                                  <TriStateCheckbox
                                    aria-label="Subscriptions · all edit permissions"
                                    checked={allSubscriptionActions}
                                    indeterminate={subscriptionActionCount > 0}
                                    disabled={readOnly}
                                    onChange={toggleAllSubscriptionActions}
                                  />
                                ) : (
                                  <input
                                    type="checkbox"
                                    aria-label={`${PERMISSION_MODULE_LABEL[module]} · ${action}`}
                                    className="h-4 w-4 accent-primary disabled:cursor-not-allowed"
                                    checked={matrix[module][action]}
                                    disabled={readOnly}
                                    onChange={() => toggle(module, action)}
                                  />
                                )}
                              </TableCell>
                            ))}
                            <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                              {isSubscriptions ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={
                                    subscriptionActionsExpanded
                                      ? 'Hide subscription edit permissions'
                                      : 'Show subscription edit permissions'
                                  }
                                  aria-expanded={subscriptionActionsExpanded}
                                  onClick={() => setSubscriptionActionsExpanded((v) => !v)}
                                >
                                  <ChevronDown
                                    className={cn(
                                      'h-4 w-4 transition-transform',
                                      subscriptionActionsExpanded && 'rotate-180',
                                    )}
                                    aria-hidden
                                  />
                                </Button>
                              ) : null}
                            </TableCell>
                          </SortableModuleRow>
                          {isSubscriptions && subscriptionActionsExpanded ? (
                            <TableRow className="hover:bg-transparent">
                              <TableCell colSpan={columnCount} className="bg-blue-50/60 px-6 py-4 dark:bg-blue-950/20">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-semibold">Edit permissions</span>
                                    <Badge variant="info" className="text-[11px] normal-case">
                                      {subscriptionActionCount} of {SUBSCRIPTION_ACTION_KEYS.length} selected
                                    </Badge>
                                  </div>
                                  <label className="inline-flex items-center gap-2 text-sm font-medium text-primary">
                                    <TriStateCheckbox
                                      aria-label="Select all edit permissions"
                                      checked={allSubscriptionActions}
                                      indeterminate={subscriptionActionCount > 0}
                                      disabled={readOnly}
                                      onChange={toggleAllSubscriptionActions}
                                    />
                                    Select all edit permissions
                                  </label>
                                </div>
                                <div className="grid grid-cols-1 gap-x-8 gap-y-3 pl-1 sm:grid-cols-2">
                                  {SUBSCRIPTION_ACTION_KEYS.map((action) => (
                                    <label
                                      key={action}
                                      className="flex items-center gap-2.5 text-sm normal-case tracking-normal"
                                    >
                                      <input
                                        type="checkbox"
                                        aria-label={SUBSCRIPTION_ACTION_LABEL[action]}
                                        className="h-4 w-4 shrink-0 accent-primary disabled:cursor-not-allowed"
                                        checked={subscriptionActions[action]}
                                        disabled={readOnly}
                                        onChange={() => toggleSubscriptionAction(action)}
                                      />
                                      <span>{SUBSCRIPTION_ACTION_LABEL[action]}</span>
                                    </label>
                                  ))}
                                </div>
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </SortableContext>
                </DndContext>
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <CircleCheck className="h-3.5 w-3.5" aria-hidden />
            {readOnly
              ? 'System role — read-only'
              : `Changes apply to ${role.userCount} user${role.userCount === 1 ? '' : 's'}`}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleReset} disabled={readOnly || saving || !isDirty}>
              Reset
            </Button>
            <Button onClick={handleSave} disabled={readOnly || saving || !isDirty}>
              {saving ? 'Saving…' : 'Save role'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * The role editor's frame while the roles load — title, name and
 * description, the permissions table's header, Reset / Save — so the page
 * keeps its layout and only the values arrive later.
 */
export function RoleEditorSkeleton() {
  return (
    <Card className="flex min-h-0 flex-1 flex-col">
      <CardHeader className="shrink-0 pb-4">
        <CardTitle className="flex items-center gap-2">
          Role editor — <Skeleton className="h-5 w-40" />
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
        <div className="grid shrink-0 grid-cols-1 gap-3 md:grid-cols-[2fr_3fr]">
          <div className="space-y-1.5">
            <Label>Role name</Label>
            <Input disabled value="" placeholder="" />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input disabled value="" placeholder="" />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Module permissions</h3>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5" aria-hidden />A dash indicates partial access
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border">
            <Table wrapperClassName="h-full" className="min-w-[560px] table-fixed">
              <TableHeader className="sticky top-0 z-10 bg-muted">
                <TableRow className="hover:bg-transparent">
                  <TableHead>
                    <span className="inline-flex items-center gap-2 font-normal normal-case tracking-normal text-muted-foreground">
                      <input type="checkbox" disabled className="h-4 w-4" aria-hidden />
                      Select all permissions
                    </span>
                  </TableHead>
                  {ACTIONS.map((a) => (
                    <TableHead key={a} className="w-[13%] text-center capitalize">
                      {a}
                    </TableHead>
                  ))}
                  <TableHead className="w-14" aria-label="Expand" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i} className="hover:bg-transparent">
                    <TableCell colSpan={ACTIONS.length + 2} className="py-3">
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-4 w-48" />
          <div className="flex gap-2">
            <Button variant="outline" disabled>
              Reset
            </Button>
            <Button disabled>Save role</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
