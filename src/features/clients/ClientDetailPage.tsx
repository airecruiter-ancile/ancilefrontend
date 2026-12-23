import { Download, Plus, ShieldMinus, Star, UserCheck, UserMinus } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import { DateTimeStack } from '@/components/DateTimeStack';
import { EmptyState } from '@/components/EmptyState';
import { TableMessageRow } from '@/components/TableStates';
import { EmptyValue } from '@/components/EmptyValue';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import {
  ClientStatusBadge,
  ClientUserStatusBadge,
  CompanyStatusBadge,
  SubscriptionStatusBadge,
} from '@/components/StatusBadge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { selectHasPermission } from '@/features/auth/authSlice';
import { ClientBillingTab } from '@/features/clients/ClientBillingTab';
import { ClientLogsTab } from '@/features/clients/ClientLogsTab';
import { AddClientUserDialog } from '@/features/clients/AddClientUserDialog';
import { exportClientCsv } from '@/features/clients/exportClientCsv';
import { AddSubscriptionDialog } from '@/features/clients/AddSubscriptionDialog';
import { useGetClientByIdQuery, useGetClientCreditsQuery } from '@/features/clients/api';
import {
  useDeactivateClientUserMutation,
  useReactivateClientUserMutation,
  useRemoveClientUserAssignmentMutation,
} from '@/features/clientUsers/api';
import { fetchFormImage, useGetFormTemplatesByProductsQuery } from '@/features/formBuilder/api';
import { isFormImageAnswer, toImageAnswers } from '@/features/formBuilder/formImages';
import { optionLabelFor } from '@/features/formBuilder/optionValues';
import { CancelSubscriptionDialog } from '@/features/subscriptions/CancelSubscriptionDialog';
import { ChangeNextBillingDateDialog } from '@/features/subscriptions/ChangeNextBillingDateDialog';
import { useGetSubscriptionsQuery } from '@/features/subscriptions/api';
import { NextBillingCouponDialog } from '@/features/subscriptions/NextBillingCouponDialog';
import { SubscriptionPrice } from '@/features/subscriptions/SubscriptionAmount';
import { ChangePlanDialog, type ChangePlanIntent } from '@/features/subscriptions/ChangePlanDialog';
import { PauseSubscriptionDialog } from '@/features/subscriptions/PauseSubscriptionDialog';
import { ResumeSubscriptionDialog } from '@/features/subscriptions/ResumeSubscriptionDialog';
import { SubscriptionActionsMenu } from '@/features/subscriptions/SubscriptionActionsMenu';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import type { Client, Subscription } from '@/types/domain';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency, formatCurrencyExact, formatDate, formatDateTime } from '@/lib/format';

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  if (err && typeof err === 'object' && 'data' in err) {
    const data = (err as { data: unknown }).data;
    if (data && typeof data === 'object' && 'message' in data) {
      return String((data as { message: unknown }).message);
    }
  }
  return fallback;
}

// ---- Definition row helper ---------------------------------------------

const CLIENT_TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'subscriptions', label: 'Subscriptions' },
  { value: 'users', label: 'Users' },
  { value: 'formdata', label: 'Forms' },
  { value: 'billing', label: 'Billing' },
];

const TAB_TRIGGER_CLASS =
  'rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2 text-sm';

/** The Overview cards' titles and field labels, shown while the client loads. */
const LOADING_OVERVIEW_CARDS = [
  {
    title: 'Company Details',
    span: 'lg:col-span-7',
    labels: ['Company Name', 'Company Code', 'Company Status', 'Primary Contact', 'Email', 'Phone', 'Onboarded on'],
  },
  {
    title: 'Account Summary',
    span: 'lg:col-span-5',
    labels: [
      'Products',
      'Active Subscriptions',
      'Monthly Spend',
      'Next Billing',
      'Stripe Customer ID',
      'Available Credit',
      'Total Paid (Lifetime)',
    ],
  },
  { title: 'Tenant', span: 'lg:col-span-7', labels: ['Tenant ID', 'Tenant Name', 'Status'] },
  {
    title: 'Funnel Access',
    span: 'lg:col-span-5',
    labels: ['Funnel Web', 'Funnel Mobile', 'Active Funnel Users'],
  },
];

const LOADING_KEY_FACTS = ['Client code', 'Registration', 'Account owner', 'Created'];

/** Same frame as the loaded page — breadcrumb, title row with its actions,
 * key-facts strip, tabs (Logs too for staff who see it), the Overview cards
 * with their labels and the Credits card — laid out the same way; only the
 * client's own values are placeholders. */
function ClientDetailLoading({ showLogsTab }: { showLogsTab: boolean }) {
  return (
    <div className="flex h-full flex-col">
      <Breadcrumb className="shrink-0">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="/">Dashboard</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink href="/client-contacts">Clients</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <Skeleton className="h-4 w-32" />
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* Title row: name + status, subtitle, actions */}
      <div className="mt-5 flex shrink-0 flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Client account overview, activity and configuration
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled>
            <Download className="h-4 w-4" />
            Export
          </Button>
          <Button size="sm" disabled>
            <Plus className="h-4 w-4" />
            Add user
          </Button>
        </div>
      </div>

      {/* Key facts strip */}
      <Card className="mt-5 shrink-0">
        <CardContent className="grid grid-cols-2 gap-y-4 p-0 md:grid-cols-4 md:divide-x">
          {LOADING_KEY_FACTS.map((label) => (
            <div key={label} className="min-w-0 px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {label}
              </div>
              <Skeleton className="mt-1.5 h-4 w-32" />
            </div>
          ))}
        </CardContent>
      </Card>

      <Tabs value="overview" className="mt-5 flex min-h-0 flex-1 flex-col">
        <TabsList className="shrink-0 bg-transparent border-b rounded-none w-full justify-start gap-0 h-auto p-0 overflow-x-auto scrollbar-hide">
          {[...CLIENT_TABS, ...(showLogsTab ? [{ value: 'logs', label: 'Logs' }] : [])].map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value} disabled className={TAB_TRIGGER_CLASS}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* The scroll area holds the grid, as the loaded Overview tab does —
            the grid itself filling the height would stretch its rows. */}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto scrollbar-thin pb-2">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {LOADING_OVERVIEW_CARDS.map((card) => (
              <Card key={card.title} className={`${card.span} h-full`}>
                <CardHeader>
                  <CardTitle>{card.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  {card.labels.map((label) => (
                    <DefRow key={label} label={label} value={<Skeleton className="h-4 w-28" />} />
                  ))}
                </CardContent>
              </Card>
            ))}
            <Card className="lg:col-span-12">
              <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle>Credits</CardTitle>
                  <Skeleton className="mt-2 h-3 w-96 max-w-full" />
                </div>
                <div className="flex shrink-0 gap-6 text-right">
                  <div>
                    <p className="detail-label">Available</p>
                    <Skeleton className="ml-auto mt-1 h-6 w-16" />
                  </div>
                  <div>
                    <p className="detail-label">Used</p>
                    <Skeleton className="ml-auto mt-1 h-6 w-16" />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Source</TableHead>
                      <TableHead>Credited on</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Used on</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={5} className="py-3">
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      </Tabs>
    </div>
  );
}

function DefRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b last:border-0">
      <span className="detail-label">{label}</span>
      <span className="detail-value text-right">{value}</span>
    </div>
  );
}

// ---- Main component -----------------------------------------------------

/** The key-facts strip's Registration value (the same wording as the registration badge). */
const REGISTRATION_LABEL: Record<Client['registrationSource'], string> = {
  INTERNAL: 'Internal',
  EXTERNAL: 'Self-registered',
  REMOTE_ONBOARDING: 'Remote onboarding',
};

export default function ClientDetailPage() {
  const { clientId = '' } = useParams<{ clientId: string }>();
  // A link can open a tab (`?tab=subscriptions` — the Dashboard's change requests).
  const [searchParams] = useSearchParams();
  const linkedTab = searchParams.get('tab');
  // Payments and Payment Links are one Billing tab now — older links still land on it.
  const requestedTab =
    linkedTab === 'payments' || linkedTab === 'paymentlinks' ? 'billing' : linkedTab;
  const initialTab = CLIENT_TABS.some((tab) => tab.value === requestedTab)
    ? (requestedTab as string)
    : 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);
  // Reviewing a request from the Dashboard (`?review=cancel&subscription=<id>`):
  // that subscription offers only the request's action while it's still open.
  const reviewedSubscriptionId =
    searchParams.get('review') === 'cancel' ? searchParams.get('subscription') : null;
  const { data, isLoading, isError } = useGetClientByIdQuery(clientId);
  const canViewLogs = useAppSelector(selectHasPermission('audit-log:view'));
  // Called unconditionally (before the loading/error early-returns below) so
  // hook order stays stable across renders — falls back to an empty array
  // until `data` itself has loaded, and `skip` avoids firing at all when
  // there's nothing to resolve labels for.
  const formResponseProductIds = data?.formResponseGroups.map((g) => g.productId) ?? [];
  const { data: formTemplateResults = [] } = useGetFormTemplatesByProductsQuery(formResponseProductIds, {
    skip: formResponseProductIds.length === 0,
  });
  // Credit from "Credit and Cancel" — keyed on the Client's own UUID.
  const realClientId = data?.client.realClientId;
  const { data: credits } = useGetClientCreditsQuery(realClientId ?? '', {
    skip: !realClientId,
  });
  // The same subscriptions as the Subscriptions list returns them — what the
  // client is billed (package price + card fee for a card) and how they pay,
  // so this page's Price matches that list.
  const { data: billedSubscriptions } = useGetSubscriptionsQuery(
    { clientId: realClientId ?? '', stripeMode: 'all', pageSize: 100 },
    { skip: !realClientId },
  );
  const billedById = useMemo(
    () => new Map((billedSubscriptions?.rows ?? []).map((s) => [s.id, s])),
    [billedSubscriptions],
  );
  const dispatch = useAppDispatch();

  // Image upload answers are stored privately — fetched with the staff
  // session only when they click View, shown in the same dialog as signatures
  // and released when it closes.
  const openFormImage = async (label: string, imageId: string) => {
    try {
      const blob = await fetchFormImage(imageId);
      setSignaturePreview({ label, src: URL.createObjectURL(blob) });
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: err instanceof Error ? err.message : 'Could not load the image.',
        }),
      );
    }
  };
  const closeImagePreview = () => {
    if (signaturePreview?.src.startsWith('blob:')) URL.revokeObjectURL(signaturePreview.src);
    setSignaturePreview(null);
  };
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [addSubOpen, setAddSubOpen] = useState(false);
  const [billingDateTarget, setBillingDateTarget] = useState<Subscription | null>(null);
  const [couponTarget, setCouponTarget] = useState<Subscription | null>(null);
  const [changePlanTarget, setChangePlanTarget] = useState<Subscription | null>(null);
  const [changePlanIntent, setChangePlanIntent] = useState<ChangePlanIntent>('upgrade');
  const [pauseTarget, setPauseTarget] = useState<Subscription | null>(null);
  const [resumeTarget, setResumeTarget] = useState<Subscription | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Subscription | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<{ label: string; src: string } | null>(null);
  // Subscriptions tab's own pagination — client-side, since this whole page
  // comes back as one bundle (useGetClientByIdQuery), not a separate
  // server-paginated list endpoint. Same PaginationFooter bar every
  // server-paginated list page uses, just slicing the already-fetched array
  // instead of driving a page param through the query.
  const [subscriptionsPage, setSubscriptionsPage] = useState(1);
  const [subscriptionsPageSize, setSubscriptionsPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [removeAssignment] = useRemoveClientUserAssignmentMutation();
  const [deactivateUser] = useDeactivateClientUserMutation();
  const [reactivateUser] = useReactivateClientUserMutation();

  // --- Loading: the page's own frame, values as placeholders ---
  if (isLoading) {
    return <ClientDetailLoading showLogsTab={canViewLogs} />;
  }

  // --- Error / not found ---
  if (isError || !data) {
    return (
      <EmptyState
        title="Client not found"
        description={`No client with ID ${clientId} exists or it could not be loaded.`}
        action={
          <Button asChild>
            <Link to="/client-contacts">View all clients</Link>
          </Button>
        }
      />
    );
  }

  const { client, subscriptions, usageRows, clientUsers, formResponseGroups } = data;

  // Primary Subscription Rules: at most one active Main package per Client
  // (SubscriptionService.create()'s own server-side guard). Same
  // non-terminal definition as this page's own canCancel below
  // (everything except cancelled/expired) — passed to AddSubscriptionDialog
  // so it can hide Main-category plans from the picker before the staff
  // member ever gets a chance to pick one the backend would reject.
  const hasActiveMainPackage = subscriptions.some(
    (sub) => sub.isMainPackage === true && sub.status !== 'cancelled' && sub.status !== 'expired',
  );

  const subscriptionsTotalPages = Math.max(1, Math.ceil(subscriptions.length / subscriptionsPageSize));
  // Clamped rather than reset via an effect — a client whose subscription
  // count just shrank below the current page (e.g. after a cancel) simply
  // falls back to the last real page on this same render, no extra state.
  const subscriptionsClampedPage = Math.min(subscriptionsPage, subscriptionsTotalPages);
  const pagedSubscriptions = subscriptions.slice(
    (subscriptionsClampedPage - 1) * subscriptionsPageSize,
    subscriptionsClampedPage * subscriptionsPageSize,
  );

  // Resolve each submitted answer's field id to its readable label via that
  // product's own (currently published) form template — the response itself
  // only stores field ids (DynamicField/ProductFormStep write answers keyed
  // by field.id, not label). A field that's since been deleted/renamed in
  // the template falls back to showing its raw id, rather than dropping the
  // answer silently.
  const resolvedFormData = formResponseGroups.map((group) => {
    const template = formTemplateResults.find((r) => r.productId === group.productId)?.template ?? null;
    const rows = Object.entries(group.responses).map(([fieldId, value]) => {
      const field = template?.fields.find((f) => f.id === fieldId);
      const label = field?.label ?? fieldId;

      // An Image upload answer is a list of { name, fileName, id } — each
      // document gets its own View button (the image itself is private).
      if (field?.type === 'image' || (Array.isArray(value) && value.some(isFormImageAnswer))) {
        const images = toImageAnswers(value);
        const rowValue: React.ReactNode = images.length > 0 ? (
          <div className="space-y-1">
            {images.map((image) => (
              <div key={image.id} className="flex items-center gap-2">
                <span className="min-w-0 truncate">
                  {image.name}: <span className="text-muted-foreground">{image.fileName}</span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void openFormImage(`${label} — ${image.name}`, image.id)}
                >
                  View
                </Button>
              </div>
            ))}
          </div>
        ) : <EmptyValue />;
        return { label, value: rowValue };
      }

      // A signature answer is a PNG data URL (see FormField 'signature' /
      // SignaturePad.tsx) — far too long to show as text, and not useful as
      // text anyway. Detected via the template field's type, falling back to
      // sniffing the value itself when the field's since been deleted from
      // the template (so `field` is undefined but the stored answer is still
      // recognizably an image).
      const isSignature =
        field?.type === 'signature' || (typeof value === 'string' && value.startsWith('data:image'));
      if (isSignature) {
        const src = typeof value === 'string' ? value : '';
        const rowValue: React.ReactNode = src ? (
          <Button variant="outline" size="sm" onClick={() => setSignaturePreview({ label, src })}>
            Preview
          </Button>
        ) : <EmptyValue />;
        return { label, value: rowValue };
      }

      // Choice fields save each option's stored value — show the labels.
      if (field && ['dropdown', 'radio', 'multiselect', 'multicheckbox'].includes(field.type)) {
        if (typeof value === 'string' && value !== '') {
          return { label, value: optionLabelFor(field, value) };
        }
        if (Array.isArray(value) && value.length > 0) {
          return { label, value: value.map((v) => optionLabelFor(field, String(v))).join(', ') };
        }
      }

      const displayValue = Array.isArray(value)
        ? value.join(', ')
        : value === null || value === undefined || value === ''
          ? <EmptyValue />
          : String(value);
      return { label, value: displayValue };
    });
    return {
      productId: group.productId,
      productName: group.productName,
      version: template?.version,
      rows,
      template,
      responses: group.responses,
    };
  });

  // AI Recruitment usage
  const aiUsage = usageRows.find((u) => u.productId === 'ai-recruitment');
  const aiUsed = typeof aiUsage?.used === 'number' ? aiUsage.used : 0;
  const aiLimit = typeof aiUsage?.limit === 'number' ? aiUsage.limit : 0;
  const aiUsagePct = aiLimit > 0 ? Math.round((aiUsed / aiLimit) * 100) : 0;

  // Next billing
  const nextBilling = client.nextBillingDate
    ? formatDate(client.nextBillingDate)
    : <EmptyValue />;

  // Subscriptions count — total subscriptions on this customer, any status
  // (a freshly self-registered customer's one subscription sits at `pending`
  // until BM staff activates it, so filtering to status === 'active' here
  // would always read 0 even though the subscription genuinely exists).
  const activeSubCount = subscriptions.length;

  // `user.id` is this mapping's ASSIGNMENT id (Remove acts on just this
  // client); `user.personId` is the person (Deactivate/Reactivate act on the
  // person across ALL their clients — status is per person).
  async function handleRemoveFromClient(assignmentId: string, fullName: string) {
    try {
      await removeAssignment({ id: assignmentId }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${fullName} removed from this client.` }));
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: extractErrorMessage(err, 'Could not remove this user.'),
        }),
      );
    }
  }

  async function handleDeactivateUser(personId: string, fullName: string) {
    try {
      await deactivateUser({ id: personId }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${fullName} deactivated on all clients.` }));
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: extractErrorMessage(err, 'Could not deactivate this user.'),
        }),
      );
    }
  }

  async function handleReactivateUser(personId: string, fullName: string) {
    try {
      await reactivateUser({ id: personId }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${fullName} reactivated on all clients.` }));
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: extractErrorMessage(err, 'Could not reactivate this user.'),
        }),
      );
    }
  }

  return (
    <>
    <AddClientUserDialog defaultClientId={client.id} open={addUserOpen} onOpenChange={setAddUserOpen} />
    <AddSubscriptionDialog
      clientId={client.id}
      realClientId={client.realClientId ?? ''}
      clientName={client.clientName ?? client.name}
      hasActiveMainPackage={hasActiveMainPackage}
      open={addSubOpen}
      onOpenChange={setAddSubOpen}
    />
    <NextBillingCouponDialog
      subscription={couponTarget}
      onOpenChange={(open) => { if (!open) setCouponTarget(null); }}
    />
    <ChangeNextBillingDateDialog
      subscription={billingDateTarget}
      open={billingDateTarget !== null}
      onOpenChange={(open) => { if (!open) setBillingDateTarget(null); }}
    />
    <ChangePlanDialog
      subscription={changePlanTarget}
      intent={changePlanIntent}
      open={changePlanTarget !== null}
      onOpenChange={(open) => { if (!open) setChangePlanTarget(null); }}
    />
    <PauseSubscriptionDialog
      subscription={pauseTarget}
      open={pauseTarget !== null}
      onOpenChange={(open) => { if (!open) setPauseTarget(null); }}
    />
    <ResumeSubscriptionDialog
      subscription={resumeTarget}
      open={resumeTarget !== null}
      onOpenChange={(open) => { if (!open) setResumeTarget(null); }}
    />
    <CancelSubscriptionDialog
      subscription={cancelTarget}
      open={cancelTarget !== null}
      onOpenChange={(open) => { if (!open) setCancelTarget(null); }}
    />
    <Dialog open={signaturePreview !== null} onOpenChange={(open) => { if (!open) closeImagePreview(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{signaturePreview?.label ?? 'Signature'}</DialogTitle>
        </DialogHeader>
        {signaturePreview ? (
          <img
            src={signaturePreview.src}
            alt={signaturePreview.label}
            className="w-full rounded-md border bg-white"
          />
        ) : null}
      </DialogContent>
    </Dialog>
    {/* Fills <main>'s real available height (AppShell.tsx) exactly, so the
        Subscriptions tab's table card below gets whatever's actually left
        after the breadcrumb/title/badges/tabs-list — no guessed
        viewport-relative rem subtraction (this page's chrome isn't the same
        shape as Companies/Clients' plain PageHeader, so a borrowed
        `h-[calc(var(--vh)*100-20rem)]` would drift). */}
    <div className="flex h-full flex-col">
      {/* ---- Breadcrumb ---- */}
      <Breadcrumb className="shrink-0">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="/">Dashboard</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          {/* 2026-09-08 — unconditional, regardless of which of this page's
              several origins (Companies list, Clients directory,
              Subscriptions, Audit, Notifications, SuccessStep, Onboarding
              Requests list) the admin came from. Supersedes an earlier
              origin-conditional version (see onboarding-internal.spec.md's
              2026-09-08 addenda) — this page always identifies as a Client
              in its breadcrumb, even though its own <h1>/"Company Details"
              card still show Company-sourced fields. */}
          <BreadcrumbItem>
            <BreadcrumbLink href="/client-contacts">Clients</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{client.clientName ?? client.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* ---- Title row: name + status, subtitle, actions ---- */}
      <div className="mt-5 flex shrink-0 flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{client.clientName ?? client.name}</h1>
            <ClientStatusBadge status={client.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Client account overview, activity and configuration
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportClientCsv(client, clientUsers, subscriptions)}
          >
            <Download className="h-4 w-4" />
            Export
          </Button>
          <Button size="sm" onClick={() => setAddUserOpen(true)}>
            <Plus className="h-4 w-4" />
            Add user
          </Button>
        </div>
      </div>

      {/* ---- Key facts strip ---- */}
      <Card className="mt-5 shrink-0">
        <CardContent className="grid grid-cols-2 gap-y-4 p-0 md:grid-cols-4 md:divide-x">
          {[
            { label: 'Client code', value: client.clientCode },
            { label: 'Registration', value: REGISTRATION_LABEL[client.registrationSource] },
            { label: 'Account owner', value: client.contactName },
            { label: 'Created', value: formatDateTime(client.createdAt) },
          ].map((fact) => (
            <div key={fact.label} className="min-w-0 px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {fact.label}
              </div>
              <div className="mt-1 truncate text-sm font-medium" title={fact.value ?? undefined}>
                {fact.value ?? <EmptyValue />}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ---- Underline Tabs ---- */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-5 flex min-h-0 flex-1 flex-col">
        <TabsList className="shrink-0 bg-transparent border-b rounded-none w-full justify-start gap-0 h-auto p-0 overflow-x-auto scrollbar-hide">
          {[
            // The Users tab shows its count; Logs only for staff who can see the logs.
            ...CLIENT_TABS.map((tab) =>
              tab.value === 'users' ? { ...tab, count: client.clientUserCount } : tab,
            ),
            ...(canViewLogs && client.clientNumericId !== undefined
              ? [{ value: 'logs', label: 'Logs' }]
              : []),
          ].map((tab: { value: string; label: string; count?: number }) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className={TAB_TRIGGER_CLASS}
            >
              {tab.label}
              {tab.count !== undefined ? (
                <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">
                  {tab.count}
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Breadcrumb, title, badges and tabs stay put; each tab panel scrolls
            on its own (min-h-0/flex-1/overflow only — no display utility on
            TabsContent, see the Subscriptions tab note below). */}
        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="mt-4 min-h-0 flex-1 overflow-y-auto scrollbar-thin pb-2">
          {/*
           * Cards sit directly in the 12-col grid — no column wrapper divs.
           * CSS grid auto-row stretches paired cards to the same height.
           * AI Recruitment Usage spans col-span-12 as a full-width bottom row.
           */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">

            {/* ── Row 1 ─────────────────────────────────────────────── */}

            {/* Company Details — left 7 cols */}
            <Card className="lg:col-span-7 h-full">
              <CardHeader>
                <CardTitle>Company Details</CardTitle>
              </CardHeader>
              <CardContent>
                <DefRow label="Company Name" value={client.companyLegalName ?? client.name} />
                <DefRow label="Company Code" value={client.companyCode ?? <EmptyValue />} />
                <DefRow
                  label="Company Status"
                  value={<CompanyStatusBadge status={client.companyStatus ?? 'inactive'} />}
                />
                <DefRow label="Primary Contact" value={client.contactName} />
                <DefRow label="Email" value={client.contactEmail} />
                <DefRow label="Phone" value={client.contactPhone ?? <EmptyValue />} />
                <DefRow label="Onboarded on" value={formatDateTime(client.createdAt)} />
              </CardContent>
            </Card>

            {/* Account Summary — right 5 cols */}
            <Card className="lg:col-span-5 h-full">
              <CardHeader>
                <CardTitle>Account Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <DefRow
                  label="Products"
                  value={
                    client.productIds
                      .map((pid) =>
                        pid === 'manual-recruitment'
                          ? 'Manual'
                          : pid === 'ai-recruitment'
                          ? 'AI Recruitment'
                          : 'Video Interview',
                      )
                      .join(', ') || <EmptyValue />
                  }
                />
                <DefRow label="Active Subscriptions" value={activeSubCount.toString()} />
                <DefRow label="Monthly Spend" value={formatCurrency(client.mrr)} />
                <DefRow label="Next Billing" value={nextBilling} />
                <DefRow
                  label="Stripe Customer ID"
                  value={<span className="font-mono text-xs">{client.stripeCustomerId ?? <EmptyValue />}</span>}
                />
                <DefRow
                  label="Available Credit"
                  value={
                    credits ? (
                      <span
                        className={
                          credits.availableCents > 0 ? 'font-semibold text-emerald-600' : undefined
                        }
                      >
                        {formatCurrencyExact(credits.availableCents / 100)}
                      </span>
                    ) : (
                      <EmptyValue />
                    )
                  }
                />
                <DefRow
                  label="Total Paid (Lifetime)"
                  value={client.totalPaidLifetime !== undefined ? formatCurrency(client.totalPaidLifetime) : <EmptyValue />}
                />
              </CardContent>
            </Card>

            {/* ── Row 2 ─────────────────────────────────────────────── */}

            {/* Tenant — left 7 cols */}
            <Card className="lg:col-span-7 h-full">
              <CardHeader>
                <CardTitle>Tenant</CardTitle>
              </CardHeader>
              <CardContent>
                <DefRow label="Tenant ID" value={client.id} />
                <DefRow label="Tenant Name" value={client.clientName ?? client.name} />
                <DefRow label="Status" value={<ClientStatusBadge status={client.status} />} />
              </CardContent>
            </Card>

            {/* Funnel Access — right 5 cols */}
            <Card className="lg:col-span-5 h-full">
              <CardHeader>
                <CardTitle>Funnel Access</CardTitle>
              </CardHeader>
              <CardContent>
                <DefRow
                  label="Funnel Web"
                  value={
                    <Badge variant={client.funnelWebEnabled ? 'success' : 'muted'}>
                      {client.funnelWebEnabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                  }
                />
                <DefRow
                  label="Funnel Mobile"
                  value={
                    <Badge variant={client.funnelMobileEnabled ? 'success' : 'muted'}>
                      {client.funnelMobileEnabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                  }
                />
                <DefRow
                  label="Active Funnel Users"
                  value={(client.activeFunnelUsers ?? 0).toString()}
                />
              </CardContent>
            </Card>

            {/* Credits — full width: what "Credit and Cancel" credited this
                client, how much is still available, and what's been used. */}
            <Card className="lg:col-span-12">
              <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle>Credits</CardTitle>
                  <p className="mt-1 text-xs text-muted-foreground">
                    From Credit and Cancel — the final renewal is billed and credited back instead
                    of refunded. Available credit is applied automatically to the client&apos;s
                    next upgrade charge.
                  </p>
                </div>
                <div className="flex shrink-0 gap-6 text-right">
                  <div>
                    <p className="detail-label">Available</p>
                    <p className="text-lg font-semibold text-emerald-600">
                      {formatCurrencyExact((credits?.availableCents ?? 0) / 100)}
                    </p>
                  </div>
                  <div>
                    <p className="detail-label">Used</p>
                    <p className="text-lg font-semibold">
                      {formatCurrencyExact((credits?.appliedCents ?? 0) / 100)}
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Source</TableHead>
                        <TableHead>Credited on</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Used on</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {!credits || credits.credits.length === 0 ? (
                        <TableMessageRow>
                          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                            No credits yet. A credit appears here when a subscription is cancelled
                            with Credit and Cancel and its final renewal is paid.
                          </p>
                        </TableMessageRow>
                      ) : null}
                      {(credits?.credits ?? []).map((credit) => (
                        <TableRow key={credit.id}>
                          <TableCell>{credit.source}</TableCell>
                          <TableCell><DateTimeStack value={credit.createdAt} /></TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                credit.status === 'AVAILABLE'
                                  ? 'success'
                                  : credit.status === 'APPLIED'
                                    ? 'info'
                                    : 'muted'
                              }
                            >
                              {credit.status === 'AVAILABLE'
                                ? 'Available'
                                : credit.status === 'APPLIED'
                                  ? 'Used'
                                  : 'Voided'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {credit.appliedAt ? formatDate(credit.appliedAt) : <EmptyValue />}
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {formatCurrencyExact(credit.amountCents / 100)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
              </CardContent>
            </Card>

            {/* ── Row 3 — full-width ─────────────────────────────────── */}

            {/* AI Recruitment Usage — spans all 12 cols */}
            {client.productIds.includes('ai-recruitment') && aiUsage && (
              <Card className="lg:col-span-12">
                <CardHeader>
                  <CardTitle>AI Recruitment Usage</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="detail-label">This month</span>
                      <Badge variant={aiUsagePct >= 80 ? 'warning' : 'info'}>
                        {aiUsagePct}%
                      </Badge>
                    </div>
                    <Progress
                      value={aiUsagePct}
                      className={`h-2 ${aiUsagePct >= 80 ? '[&>div]:bg-amber-500' : ''}`}
                    />
                    <p className="detail-label">
                      {aiUsed.toLocaleString()} /{' '}
                      {typeof aiUsage.limit === 'number'
                        ? aiUsage.limit.toLocaleString()
                        : 'Unlimited'}{' '}
                      credits used
                    </p>
                  </div>

                  {aiUsagePct >= 80 && (
                    <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
                      Usage above 80% threshold. Operations team has been notified.
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* SUBSCRIPTIONS TAB */}
        {/* A `flex`/height utility directly on TabsContent would fight Radix's
            own `hidden` attribute on every OTHER (inactive) tab — both land at
            equal CSS specificity, and Tailwind's utilities layer compiles
            after Preflight's `[hidden]{display:none}`, so `.flex` would win
            and this panel would never actually hide, silently stacking a
            tall blank flex-1 box ahead of whichever tab really is selected.
            The flex/height sizing lives on this inner wrapper div instead —
            TabsContent itself keeps only spacing utilities. */}
        <TabsContent value="subscriptions" className="mt-4 min-h-0 flex-1">
          <div className="flex h-full min-h-0 flex-col">
          <Card className="flex min-h-[420px] flex-1 flex-col">
            <CardHeader className="flex shrink-0 flex-row items-center justify-between space-y-0 pb-0">
              <CardTitle>Subscriptions</CardTitle>
              <Button size="sm" onClick={() => setAddSubOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Subscription
              </Button>
            </CardHeader>
            <CardContent className="min-h-0 flex-1 overflow-y-auto p-0 mt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Subscription ID</TableHead>
                    <TableHead>Onboarding ID</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Package Category</TableHead>
                    <TableHead>Cycle</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead>Current Billing</TableHead>
                    <TableHead>Next Billing</TableHead>
                    <TableHead>Stripe Sub ID</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {subscriptions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center text-muted-foreground py-8">
                        No subscriptions found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    pagedSubscriptions.map((clientRow) => {
                      // The Subscriptions list's version of this row when it has
                      // loaded — billed amount, payment method, scheduled
                      // cancellation/pause — so the status, price and actions
                      // match that list.
                      const sub = billedById.get(clientRow.id) ?? clientRow;
                      const reviewing =
                        sub.id === reviewedSubscriptionId &&
                        !!sub.clientCancellationRequest &&
                        !sub.pendingCancellation;
                      return (
                        <Fragment key={sub.id}>
                          <TableRow className={reviewing ? 'bg-amber-50/60 hover:bg-amber-50' : undefined}>
                        <TableCell className="font-mono text-xs font-semibold">{`SUB-${sub.subscriptionId}`}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {sub.onboardingRequestId !== undefined ? `REQ-${sub.onboardingRequestId}` : <EmptyValue />}
                        </TableCell>
                        <TableCell>
                          {sub.isMainPackage !== undefined ? (
                            <Badge variant={sub.isMainPackage ? 'default' : 'muted'} className="align-middle">
                              {sub.isMainPackage ? 'Main' : 'Add-on'}
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell>{sub.packageCategoryName ?? <EmptyValue />}</TableCell>
                        <TableCell className="capitalize">{sub.billingCycle}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          <SubscriptionPrice subscription={sub} />
                        </TableCell>
                        <TableCell>
                          {sub.currentBillingDate ? formatDate(sub.currentBillingDate) : <EmptyValue />}
                        </TableCell>
                        <TableCell>
                          {sub.nextBillingDate ? formatDate(sub.nextBillingDate) : <EmptyValue />}
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {sub.stripeSubscriptionId ?? <EmptyValue />}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <SubscriptionStatusBadge
                            status={sub.status}
                            pendingCancellation={sub.pendingCancellation}
                            clientCancellationRequest={sub.clientCancellationRequest}
                          />
                        </TableCell>
                        <TableCell>
                          <SubscriptionActionsMenu
                            subscription={sub}
                            {...(reviewing && { onlyAction: 'cancel' as const })}
                            onEditRequested={setBillingDateTarget}
                            onCouponRequested={setCouponTarget}
                            onPauseRequested={setPauseTarget}
                            onResumeRequested={setResumeTarget}
                            onCancelRequested={setCancelTarget}
                            onChangePlanRequested={(target, intent) => {
                              setChangePlanIntent(intent);
                              setChangePlanTarget(target);
                            }}
                          />
                        </TableCell>
                          </TableRow>
                        </Fragment>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
            {subscriptions.length > 0 ? (
              <PaginationFooter
                page={subscriptionsClampedPage}
                totalPages={subscriptionsTotalPages}
                total={subscriptions.length}
                onPageChange={setSubscriptionsPage}
                pageSize={subscriptionsPageSize}
                onPageSizeChange={(size) => {
                  setSubscriptionsPageSize(size);
                  setSubscriptionsPage(1);
                }}
              />
            ) : (
              <DisabledPaginationFooter pageSize={subscriptionsPageSize} />
            )}
          </Card>
          </div>
        </TabsContent>

        {/* USERS TAB */}
        <TabsContent value="users" className="mt-4 min-h-0 flex-1 overflow-y-auto scrollbar-thin pb-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-0">
              <CardTitle>Users</CardTitle>
              <Button size="sm" onClick={() => setAddUserOpen(true)}>
                <Plus className="h-4 w-4" />
                Add User
              </Button>
            </CardHeader>
            <CardContent className="p-0 mt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead>Invited</TableHead>
                    <TableHead>Activated</TableHead>
                    <TableHead>Created By</TableHead>
                    <TableHead className="text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {clientUsers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                        No users found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    // The client's primary user first, then the rest in their order.
                    [...clientUsers]
                      .sort((a, b) => Number(b.isPrimary === true) - Number(a.isPrimary === true))
                      .map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-semibold">
                          <div className="flex items-center gap-1.5">
                            <span>{user.fullName}</span>
                            {user.isPrimary === true && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />
                                Primary
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{user.email}</TableCell>
                        <TableCell>{user.roleName ?? <EmptyValue />}</TableCell>
                        <TableCell className="text-center">
                          <ClientUserStatusBadge status={user.status} />
                        </TableCell>
                        <TableCell><DateTimeStack value={user.invitedAt} /></TableCell>
                        <TableCell>
                          {user.activatedAt ? <DateTimeStack value={user.activatedAt} /> : <EmptyValue />}
                        </TableCell>
                        <TableCell>{user.createdByName ?? <EmptyValue />}</TableCell>
                        <TableCell>
                          <TooltipProvider delayDuration={300}>
                            <div className="flex items-center gap-1.5 justify-end">
                              {user.status === 'inactive' ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-8 w-8 text-green-600 hover:bg-green-50 hover:text-green-700"
                                      onClick={() => handleReactivateUser(user.personId ?? user.id, user.fullName)}
                                    >
                                      <UserCheck className="h-4 w-4" aria-hidden />
                                      <span className="sr-only">Reactivate {user.fullName}</span>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Reactivate</TooltipContent>
                                </Tooltip>
                              ) : (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-8 w-8"
                                      onClick={() => handleDeactivateUser(user.personId ?? user.id, user.fullName)}
                                    >
                                      <ShieldMinus className="h-4 w-4" aria-hidden />
                                      <span className="sr-only">Deactivate {user.fullName}</span>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Deactivate</TooltipContent>
                                </Tooltip>
                              )}
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                                    onClick={() => handleRemoveFromClient(user.id, user.fullName)}
                                  >
                                    <UserMinus className="h-4 w-4" aria-hidden />
                                    <span className="sr-only">Remove {user.fullName}</span>
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Remove</TooltipContent>
                              </Tooltip>
                            </div>
                          </TooltipProvider>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* FORM DATA TAB */}
        <TabsContent value="formdata" className="mt-4 min-h-0 flex-1 overflow-y-auto scrollbar-thin pb-2">
          {resolvedFormData.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No form data on record for this client.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {resolvedFormData.map((group) => (
                <Card key={group.productId}>
                  <CardHeader>
                    <CardTitle>
                      Onboarding Form — {group.productName}
                      {group.version ? ` (${group.version})` : ''}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {group.rows.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No answers recorded.</p>
                    ) : (
                      group.rows.map((row, i) => <DefRow key={`${row.label}-${i}`} label={row.label} value={row.value} />)
                    )}
                    <Separator className="mt-4 mb-3" />
                    <p className="detail-label">
                      Submitted {formatDateTime(client.createdAt)} · Stored against Client {client.id}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* BILLING TAB — this client's invoices and payment links in one list.
            Flex sizing on an inner div, not on TabsContent (see the
            Subscriptions tab note above). */}
        <TabsContent value="billing" className="mt-4 min-h-0 flex-1">
          <div className="flex h-full min-h-0 flex-col">
            {client.clientNumericId !== undefined ? (
              <ClientBillingTab
                clientId={realClientId ?? ''}
                clientNumericId={client.clientNumericId}
              />
            ) : null}
          </div>
        </TabsContent>

        {/* LOGS TAB — this client's audit, sync and error log rows */}
        {canViewLogs && client.clientNumericId !== undefined ? (
          <TabsContent value="logs" className="mt-4 min-h-0 flex-1">
            <div className="flex h-full min-h-0 flex-col">
              <ClientLogsTab clientNumericId={client.clientNumericId} />
            </div>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
    </>
  );
}
