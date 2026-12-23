import {
  Archive,
  Copy,
  EllipsisVertical,
  Info,
  Plus,
  Rss,
  Settings2,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormTemplate } from '@/types/domain';

import { useAppDispatch } from '@/app/hooks';
import { Can } from '@/features/auth/Can';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { FormTemplateStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EditFormSettingsDialog } from '@/features/formBuilder/EditFormSettingsDialog';
import { FormEditor } from '@/features/formBuilder/FormEditor';
import { NewFormDialog } from '@/features/formBuilder/NewFormDialog';
import {
  useDeleteFormTemplateMutation,
  useDuplicateFormTemplateMutation,
  useGetFormTemplatesQuery,
  useGetFormTemplateStatsQuery,
  useSetFormStatusMutation,
} from '@/features/formBuilder/api';
import { toastPushed } from '@/features/ui/toastSlice';

export default function FormBuilderPage() {
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const formsQ = useGetFormTemplatesQuery({ page, pageSize });
  const { isError, refetch } = formsQ;
  const [setStatus] = useSetFormStatusMutation();
  const [duplicateForm, { isLoading: isDuplicating }] = useDuplicateFormTemplateMutation();
  const [deleteForm, { isLoading: isDeleting }] = useDeleteFormTemplateMutation();
  const [confirmDelete, setConfirmDelete] = useState<FormTemplate | null>(null);
  const [newFormOpen, setNewFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Separate from editingId — this opens EditFormSettingsDialog (name/
  // product) without leaving the list page/opening the field canvas, same
  // split as the in-editor pencil icon next to the title.
  const [settingsTargetId, setSettingsTargetId] = useState<string | null>(null);
  const [preFilledFormId, setPreFilledFormId] = useState<string | null>(null);
  // Snapshot of a just-created form with fields: [] — bypasses RTK cache until
  // the user adds their first field, so backend-seeded fields never appear.
  const [newFormSnapshot, setNewFormSnapshot] = useState<FormTemplate | null>(null);

  const forms = useMemo(() => formsQ.data?.rows ?? [], [formsQ.data]);

  const editingForm = useMemo(
    () => forms.find((f) => f.id === editingId) ?? null,
    [forms, editingId],
  );

  const settingsTargetForm = useMemo(
    () => forms.find((f) => f.id === settingsTargetId) ?? null,
    [forms, settingsTargetId],
  );

  // Use the snapshot for newly created/active forms; fall back to live RTK data.
  // Snapshot is updated after every mutation (add/save/delete) so it is always
  // at least as fresh as the RTK cache. It is cleared only when the user
  // switches to a different form.
  const displayForm = useMemo(() => {
    if (newFormSnapshot && editingId === newFormSnapshot.id) return newFormSnapshot;
    return editingForm;
  }, [newFormSnapshot, editingId, editingForm]);

  // Opening a form brings the whole editor into view: it is sized to this
  // page's scroll area, so once scrolled to it nothing is cut off at the bottom.
  // Focus moves into the editor too. The row menu that opened it would
  // otherwise hand focus back to its trigger up in the table, scrolling the
  // page back there (see `openingEditorRef`).
  const editorRef = useRef<HTMLElement>(null);
  const openingEditorRef = useRef(false);
  const editorOpen = displayForm !== null;
  useEffect(() => {
    if (!editingId || !editorOpen) return;
    const timer = window.setTimeout(() => {
      editorRef.current?.focus({ preventScroll: true });
      editorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [editingId, editorOpen]);


  
  const statsQ = useGetFormTemplateStatsQuery();
  const stats = statsQ.data;

  const handleArchive = async (formId: string) => {
    try {
      await setStatus({ formId, status: 'archived' }).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: 'Form archived.' }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not archive form.',
        }),
      );
    }
  };

  const handlePublish = async (formId: string) => {
    try {
      await setStatus({ formId, status: 'published' }).unwrap();
      // No local success toast — form.published is now a real-time
      // notification event; the global toast from useNotificationSocket
      // already confirms this without a second one stacking on top.
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not publish form.',
        }),
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const { id, name } = confirmDelete;
    try {
      await deleteForm(id).unwrap();
      if (editingId === id) {
        setEditingId(null);
        setNewFormSnapshot(null);
      }
      setConfirmDelete(null);
      dispatch(toastPushed({ variant: 'success', message: `"${name}" deleted.` }));
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not delete form. A published form must be archived first.',
        }),
      );
    }
  };

  const handleDuplicate = async (formId: string) => {
    try {
      const copy = await duplicateForm(formId).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: `Duplicated as "${copy.name}".` }),
      );
      // Open the new copy straight away, same as clicking Edit on it —
      // it's already a real saved DRAFT (the backend deep-copies it in one
      // transaction), so there's no "unsaved snapshot" step to go through
      // the way a from-scratch Add Form does.
      setEditingId(copy.id);
      setPreFilledFormId(null);
      setNewFormSnapshot(null);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not duplicate form.',
        }),
      );
    }
  };

  return (
    // Header + note stay put; everything below scrolls inside the page
    // (same layout as SettingsPage).
    <div className="flex h-full flex-col [@media(max-height:600px)]:h-auto">
      <PageHeader
        title="Form Builder"
        description="Design product-specific onboarding forms for clients. Published forms are versioned — publishing bumps the minor version."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Form Builder' },
        ]}
        actions={
          <Can permission="forms:add">
            <Button onClick={() => setNewFormOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Add Form
            </Button>
          </Can>
        }
      />

      <div className="mb-4 flex shrink-0 items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          Only <span className="font-semibold">published</span> forms appear in the onboarding form step —
          draft and archived forms are never shown to clients.
        </span>
      </div>

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto [@media(max-height:600px)]:overflow-visible px-1 pb-1">
      {/* Stats sit beside the table only from xl — below that the table
          needs the full width; on phones it keeps its column widths and
          scrolls sideways inside the card instead of crushing them. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="flex min-w-0 flex-col">
          <CardHeader>
            <CardTitle>Form templates</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <DataTable
              stickyActions
              minWidthPx={1100}
              className="table-fixed"
              header={
                <TableRow>
                  <TableHead className="w-[19%]">Form name</TableHead>
                  <TableHead className="w-[15%]">Product</TableHead>
                  <TableHead className="w-[7%]">Version</TableHead>
                  <TableHead className="w-[6%] text-right">Fields</TableHead>
                  <TableHead className="w-[11%] text-center">Status</TableHead>
                  {auditHeads('w-[11%]')}
                  <TableHead className="w-[9%] text-right">Actions</TableHead>
                </TableRow>
              }
              isLoading={formsQ.isLoading}
              loadingRows={3}
              isError={isError}
              errorState={<TableError entity="form templates" onRetry={refetch} />}
              isEmpty={forms.length === 0}
              emptyState={<TableEmpty entity="form templates" onRetry={refetch} />}
              wrapperClassName="max-h-[max(360px,calc(var(--vh)*100-22rem))]"
            >
              {forms.map((f) => (
                <TableRow
                  key={f.id}
                  data-state={f.id === editingId ? 'selected' : undefined}
                  className={
                    f.id === editingId ? 'bg-muted/40' : undefined
                  }
                >
                  <TableCell className="font-medium">{f.name}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">
                    {f.productName}
                  </TableCell>
                  <TableCell className="text-sm">{f.version}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {f.fields.length}
                  </TableCell>
                  <TableCell className="text-center">
                    <FormTemplateStatusBadge status={f.status} />
                  </TableCell>
                  {auditCells(f)}
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label="Form actions"
                        >
                          <EllipsisVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        onCloseAutoFocus={(event) => {
                          if (openingEditorRef.current) {
                            openingEditorRef.current = false;
                            event.preventDefault();
                          }
                        }}
                      >
                        {/* Not <Can>-gated on purpose — opening the editor is a
                            view action (forms:view already gates the whole page);
                            the editor's own Add/Save/Publish/Delete buttons are
                            what actually require forms:add/edit/delete. */}
                        <DropdownMenuItem
                          onClick={() => {
                            openingEditorRef.current = true;
                            setEditingId(f.id);
                            setPreFilledFormId(null);
                            setNewFormSnapshot(null);
                          }}
                        >
                          <SquarePen className="h-4 w-4" />
                          Edit fields
                        </DropdownMenuItem>
                        {/* Separate from "Edit fields" above — this edits the
                            form's own name/product, not what's inside it.
                            Same split as the in-editor pencil icon next to
                            the title (EditFormSettingsDialog). */}
                        <Can permission="forms:edit">
                          <DropdownMenuItem onClick={() => setSettingsTargetId(f.id)}>
                            <Settings2 className="h-4 w-4" />
                            Edit settings
                          </DropdownMenuItem>
                        </Can>
                        {/* Duplicating is a create action (forms:add), and
                            deliberately available regardless of status —
                            an archived form is a perfectly good source to
                            start a fresh draft from, so it sits outside the
                            `f.status !== 'archived'` guard below. */}
                        <Can permission="forms:add">
                          <DropdownMenuItem
                            disabled={isDuplicating}
                            onClick={() => handleDuplicate(f.id)}
                          >
                            <Copy className="h-4 w-4" />
                            Duplicate
                          </DropdownMenuItem>
                        </Can>
                        {f.status !== 'archived' && (
                          <>
                            {f.status === 'draft' && (
                              <Can permission="forms:edit">
                                <DropdownMenuItem
                                  disabled={f.fields.length === 0}
                                  onClick={() => handlePublish(f.id)}
                                >
                                  <Rss className="h-4 w-4" />
                                  {f.fields.length === 0 ? 'Publish (add a field first)' : 'Publish'}
                                </DropdownMenuItem>
                              </Can>
                            )}
                            <Can permission="forms:delete">
                              <DropdownMenuItem
                                className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                                onClick={() => handleArchive(f.id)}
                              >
                                <Archive className="h-4 w-4" />
                                Archive
                              </DropdownMenuItem>
                            </Can>
                          </>
                        )}
                        {/* Soft delete — a published form is what clients
                            fill in, so it has to be archived first. */}
                        <Can permission="forms:delete">
                          <DropdownMenuItem
                            disabled={f.status === 'published'}
                            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                            onClick={() => setConfirmDelete(f)}
                          >
                            <Trash2 className="h-4 w-4" />
                            {f.status === 'published' ? 'Delete (archive it first)' : 'Delete'}
                          </DropdownMenuItem>
                        </Can>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          </CardContent>
          {!formsQ.isLoading && !isError && formsQ.data && forms.length > 0 ? (
            <PaginationFooter
              page={formsQ.data.page}
              totalPages={formsQ.data.totalPages}
              total={formsQ.data.total}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={resetToFirstPage(setPageSize)}
            />
          ) : (
            <DisabledPaginationFooter pageSize={pageSize} />
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Form statistics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row label="Total forms">{stats?.total ?? <EmptyValue />}</Row>
            <Row label="Published">{stats?.published ?? <EmptyValue />}</Row>
            <Row label="Draft">{stats?.draft ?? <EmptyValue />}</Row>
            <Row label="Total submissions">
              {stats != null ? stats.totalSubmissions.toLocaleString('en-US') : <EmptyValue />}
            </Row>
            <Row label="Most used form">
              {stats?.mostUsedForm?.name ?? <EmptyValue />}
            </Row>
          </CardContent>
        </Card>
      </div>

      {displayForm && (
        <section ref={editorRef} tabIndex={-1} aria-label="Form editor" className="mt-4 outline-none xl:h-full">
          <FormEditor
            form={displayForm}
            preFilled={editingId === preFilledFormId}
            onDismissBanner={() => setPreFilledFormId(null)}
            onFormUpdated={(updated) => setNewFormSnapshot(updated)}
          />
        </section>
      )}
      </div>

      <NewFormDialog
        open={newFormOpen}
        onOpenChange={setNewFormOpen}
        onCreated={(form) => {
          setEditingId(form.id);
          setPreFilledFormId(null);
          setNewFormSnapshot({ ...form, fields: [] });
        }}
      />

      <EditFormSettingsDialog
        form={settingsTargetForm}
        open={settingsTargetId !== null}
        onOpenChange={(open) => {
          if (!open) setSettingsTargetId(null);
        }}
      />

      <Dialog
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete form</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-foreground">{confirmDelete?.name}</span>? It will be
            removed from the form list. Submissions already made with it are kept.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={isDeleting}>
              {isDeleting ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b py-2 last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-medium">{children}</span>
    </div>
  );
}
