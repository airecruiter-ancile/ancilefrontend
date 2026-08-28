import { Archive, Pencil, Plus, Send } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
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
  useSetFormStatusMutation,
} from '@/features/formBuilder/api';
import { toastPushed } from '@/features/ui/toastSlice';

export default function FormBuilderPage() {
  const dispatch = useAppDispatch();
  const formsQ = useGetFormTemplatesQuery();
  const { isError, refetch } = formsQ;
  const [setStatus] = useSetFormStatusMutation();
  const [newFormOpen, setNewFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const forms = useMemo(() => formsQ.data ?? [], [formsQ.data]);

  const editingForm = useMemo(
    () => forms.find((f) => f.id === editingId) ?? null,
    [forms, editingId],
  );

  const stats = useMemo(() => {
    const total = forms.length;
    const published = forms.filter((f) => f.status === 'published').length;
    const draft = forms.filter((f) => f.status === 'draft').length;
    const totalSubmissions = forms.reduce(
      (sum, f) => sum + f.submissionCount,
      0,
    );
    const mostUsed = [...forms].sort(
      (a, b) => b.submissionCount - a.submissionCount,
    )[0];
    return { total, published, draft, totalSubmissions, mostUsed };
  }, [forms]);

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
      const next = await setStatus({ formId, status: 'published' }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Published ${next.version}.`,
        }),
      );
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
          <Button onClick={() => setNewFormOpen(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add Form
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Form templates</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <DataTable
              header={
                <TableRow>
                  <TableHead>Form name</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead className="text-right">Fields</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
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
                  <TableCell className="text-muted-foreground">
                    {f.productName}
                  </TableCell>
                  <TableCell className="text-sm">{f.version}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {f.fields.length}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge
                      variant={
                        f.status === 'published'
                          ? 'success'
                          : f.status === 'draft'
                            ? 'warning'
                            : 'muted'
                      }
                    >
                      {f.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <TooltipProvider delayDuration={300}>
                      <div className="flex items-center justify-end gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              onClick={() => setEditingId(f.id)}
                            >
                              <Pencil className="h-5 w-5" />
                              <span className="sr-only">Edit</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Edit</TooltipContent>
                        </Tooltip>
                        {f.status === 'draft' ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                onClick={() => handlePublish(f.id)}
                              >
                                <Send className="h-5 w-5" />
                                <span className="sr-only">Publish</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Publish</TooltipContent>
                          </Tooltip>
                        ) : f.status === 'published' ? (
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
                        ) : null}
                      </div>
                    </TooltipProvider>
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Form statistics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row label="Total forms">{stats.total}</Row>
            <Row label="Published">{stats.published}</Row>
            <Row label="Draft">{stats.draft}</Row>
            <Row label="Total submissions">
              {stats.totalSubmissions.toLocaleString('en-US')}
            </Row>
            <Row label="Most used form">
              {stats.mostUsed?.name ?? '—'}
            </Row>
          </CardContent>
        </Card>
      </div>

      {editingForm ? (
        <section className="mt-4">
          <FormEditor form={editingForm} />
        </section>
      ) : (
        <p className="mt-4 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Select a form above to open the field editor.
        </p>
      )}

      <NewFormDialog
        open={newFormOpen}
        onOpenChange={setNewFormOpen}
        onCreated={(id) => setEditingId(id)}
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
