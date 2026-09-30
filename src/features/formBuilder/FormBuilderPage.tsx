import { Archive, Plus, Rss, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FormTemplate } from '@/types/domain';

import { useAppDispatch } from '@/app/hooks';
import { Can } from '@/features/auth/Can';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { FormEditor } from '@/features/formBuilder/FormEditor';
import { NewFormDialog } from '@/features/formBuilder/NewFormDialog';
import {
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
  const [newFormOpen, setNewFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preFilledFormId, setPreFilledFormId] = useState<string | null>(null);
  // Snapshot of a just-created form with fields: [] — bypasses RTK cache until
  // the user adds their first field, so backend-seeded fields never appear.
  const [newFormSnapshot, setNewFormSnapshot] = useState<FormTemplate | null>(null);

  const forms = useMemo(() => formsQ.data?.rows ?? [], [formsQ.data]);

  const editingForm = useMemo(
    () => forms.find((f) => f.id === editingId) ?? null,
    [forms, editingId],
  );

  // Use the snapshot for newly created/active forms; fall back to live RTK data.
  // Snapshot is updated after every mutation (add/save/delete) so it is always
  // at least as fresh as the RTK cache. It is cleared only when the user
  // switches to a different form.
  const displayForm = useMemo(() => {
    if (newFormSnapshot && editingId === newFormSnapshot.id) return newFormSnapshot;
    return editingForm;
  }, [newFormSnapshot, editingId, editingForm]);


  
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

  return (
    <>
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
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              Add Form
            </Button>
          </Can>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Form templates</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <DataTable
              className="table-fixed"
              header={
                <TableRow>
                  <TableHead className="w-[30%]">Form name</TableHead>
                  <TableHead className="w-[25%]">Product</TableHead>
                  <TableHead className="w-[10%]">Version</TableHead>
                  <TableHead className="w-[10%] text-right">Fields</TableHead>
                  <TableHead className="w-[14%] text-center">Status</TableHead>
                  <TableHead className="w-[11%] pl-6 text-right">Actions</TableHead>
                </TableRow>
              }
              isLoading={formsQ.isLoading}
              loadingRows={3}
              isError={isError}
              errorState={<TableError entity="form templates" onRetry={refetch} />}
              isEmpty={forms.length === 0}
              emptyState={<TableEmpty entity="form templates" onRetry={refetch} />}
              wrapperClassName="max-h-[calc(100vh-22rem)]"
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
                  <TableCell className="pl-6 text-right">
                    <TooltipProvider delayDuration={300}>
                      <div className="flex items-center justify-end gap-1">
                        {/* Not <Can>-gated on purpose — opening the editor is a
                            view action (forms:view already gates the whole page);
                            the editor's own Add/Save/Publish/Delete buttons are
                            what actually require forms:add/edit/delete. */}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              onClick={() => {
                                setEditingId(f.id);
                                setPreFilledFormId(null);
                                setNewFormSnapshot(null);
                              }}
                            >
                              <SquarePen className="h-5 w-5" />
                              <span className="sr-only">Edit</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Edit</TooltipContent>
                        </Tooltip>
                        {f.status !== 'archived' && (
                          <>
                            {f.status === 'draft' && (
                              <Can permission="forms:edit">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-8 w-8"
                                      onClick={() => handlePublish(f.id)}
                                    >
                                      <Rss className="h-5 w-5" />
                                      <span className="sr-only">Publish</span>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Publish</TooltipContent>
                                </Tooltip>
                              </Can>
                            )}
                            <Can permission="forms:delete">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                    onClick={() => handleArchive(f.id)}
                                  >
                                    <Archive className="h-5 w-5" />
                                    <span className="sr-only">Archive</span>
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Archive</TooltipContent>
                              </Tooltip>
                            </Can>
                          </>
                        )}
                      </div>
                    </TooltipProvider>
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
          ) : null}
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
        <section className="mt-4">
          <FormEditor
            form={displayForm}
            preFilled={editingId === preFilledFormId}
            onDismissBanner={() => setPreFilledFormId(null)}
            onFormUpdated={(updated) => setNewFormSnapshot(updated)}
          />
        </section>
      )}

      <NewFormDialog
        open={newFormOpen}
        onOpenChange={setNewFormOpen}
        onCreated={(form) => {
          setEditingId(form.id);
          setPreFilledFormId(null);
          setNewFormSnapshot({ ...form, fields: [] });
        }}
      />
    </>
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
