import { FileText, Plus, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { EmptyState } from '@/components/EmptyState';
import {
  ClientStatusBadge,
  ClientUserStatusBadge,
  InvoiceStatusBadge,
  RegistrationSourceBadge,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AddClientUserDialog } from '@/features/clients/AddClientUserDialog';
import { AddSubscriptionDialog } from '@/features/clients/AddSubscriptionDialog';
import { useGetClientByIdQuery } from '@/features/clients/api';
import {
  useDeactivateClientUserMutation,
  useReactivateClientUserMutation,
  useResendClientUserInviteMutation,
} from '@/features/clientUsers/api';
import { useGetFormTemplatesByProductsQuery } from '@/features/formBuilder/api';
import { useActivateOnboardingCustomerMutation } from '@/features/onboarding/api';
import { ChangeNextBillingDateDialog } from '@/features/subscriptions/ChangeNextBillingDateDialog';
import { useAppDispatch } from '@/app/hooks';
import type { Subscription } from '@/types/domain';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency, formatDate } from '@/lib/format';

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

function DefRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b last:border-0">
      <span className="detail-label">{label}</span>
      <span className="detail-value text-right">{value}</span>
    </div>
  );
}

// ---- Main component -----------------------------------------------------

export default function ClientDetailPage() {
  const { clientId = '' } = useParams<{ clientId: string }>();
  const { data, isLoading, isError } = useGetClientByIdQuery(clientId);
  // Called unconditionally (before the loading/error early-returns below) so
  // hook order stays stable across renders — falls back to an empty array
  // until `data` itself has loaded, and `skip` avoids firing at all when
  // there's nothing to resolve labels for.
  const formResponseProductIds = data?.formResponseGroups.map((g) => g.productId) ?? [];
  const { data: formTemplateResults = [] } = useGetFormTemplatesByProductsQuery(formResponseProductIds, {
    skip: formResponseProductIds.length === 0,
  });
  const dispatch = useAppDispatch();
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [addSubOpen, setAddSubOpen] = useState(false);
  const [billingDateTarget, setBillingDateTarget] = useState<Subscription | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<{ label: string; src: string } | null>(null);
  const [activate, { isLoading: isActivating }] = useActivateOnboardingCustomerMutation();
  const [resendInvite] = useResendClientUserInviteMutation();
  const [deactivateUser] = useDeactivateClientUserMutation();
  const [reactivateUser] = useReactivateClientUserMutation();

  // --- Loading skeleton ---
  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-5 w-96" />
        <Skeleton className="h-5 w-64" />
        <div className="flex gap-2 pt-2">
          <Skeleton className="h-9 w-20" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
        <Skeleton className="h-10 w-full mt-6" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4">
          <div className="lg:col-span-7 space-y-4">
            <Skeleton className="h-64" />
            <Skeleton className="h-36" />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <Skeleton className="h-52" />
            <Skeleton className="h-36" />
          </div>
        </div>
      </div>
    );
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

  const { client, subscriptions, usageRows, clientUsers, invoices, formResponseGroups } = data;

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
        ) : '—';
        return { label, value: rowValue };
      }

      const displayValue = Array.isArray(value)
        ? value.join(', ')
        : value === null || value === undefined || value === ''
          ? '—'
          : String(value);
      return { label, value: displayValue };
    });
    return { productId: group.productId, productName: group.productName, version: template?.version, rows };
  });

  // Build subtitle
  const firstSub = subscriptions[0];
  const productLabel = firstSub?.productOrPackage ?? (client.productIds[0] ?? '');
  const billingCycle = firstSub
    ? firstSub.billingCycle.charAt(0).toUpperCase() + firstSub.billingCycle.slice(1)
    : '';
  const onboardedAt = formatDate(client.createdAt, 'dd MMM yyyy');
  const subtitle = [
    client.id,
    productLabel,
    billingCycle,
    `Onboarded ${onboardedAt}`,
  ]
    .filter(Boolean)
    .join(' · ');

  // AI Recruitment usage
  const aiUsage = usageRows.find((u) => u.productId === 'ai-recruitment');
  const aiUsed = typeof aiUsage?.used === 'number' ? aiUsage.used : 0;
  const aiLimit = typeof aiUsage?.limit === 'number' ? aiUsage.limit : 0;
  const aiUsagePct = aiLimit > 0 ? Math.round((aiUsed / aiLimit) * 100) : 0;

  // Next billing
  const nextBilling = client.nextBillingDate
    ? formatDate(client.nextBillingDate)
    : '—';

  // Subscriptions count — total subscriptions on this customer, any status
  // (a freshly self-registered customer's one subscription sits at `pending`
  // until BM staff activates it, so filtering to status === 'active' here
  // would always read 0 even though the subscription genuinely exists).
  const activeSubCount = subscriptions.length;

  function handleStub(label: string) {
    dispatch(toastPushed({ message: `${label} — coming soon`, variant: 'info' }));
  }

  // Assignment id (`user.id` here — not the person's own id, see
  // toFrontendClientUser's doc comment), same three actions the global
  // Client Users page already wires — this per-client Users tab used to
  // only have stubs.
  async function handleResendInvite(assignmentId: string, fullName: string) {
    try {
      await resendInvite({ id: assignmentId }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `Invitation re-sent to ${fullName}.` }));
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: extractErrorMessage(err, 'Could not resend invitation.'),
        }),
      );
    }
  }

  async function handleDeactivateUser(assignmentId: string, fullName: string) {
    try {
      await deactivateUser({ id: assignmentId }).unwrap();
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

  async function handleReactivateUser(assignmentId: string, fullName: string) {
    try {
      await reactivateUser({ id: assignmentId }).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: `${fullName} reactivated — invitation re-sent.` }),
      );
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: extractErrorMessage(err, 'Could not reactivate this user.'),
        }),
      );
    }
  }

  // Creates the real recurring Stripe Subscription (OnboardingService.activate,
  // recurring-subscription-billing.spec.md) — the only step that does. Until
  // this runs, the customer only has the one-off Payment-step charge; nothing
  // auto-bills them going forward. Self-registered clients (registrationSource
  // EXTERNAL) land in pending_activation with no other UI path to this step.
  async function handleActivate() {
    try {
      await activate({ customerId: client.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${client.name} activated — recurring billing is now live in Stripe.`,
        }),
      );
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: extractErrorMessage(err, 'Could not activate. Please try again.'),
        }),
      );
    }
  }

  return (
    <>
    <AddClientUserDialog defaultClientId={client.id} open={addUserOpen} onOpenChange={setAddUserOpen} />
    <AddSubscriptionDialog clientId={client.id} open={addSubOpen} onOpenChange={setAddSubOpen} />
    <ChangeNextBillingDateDialog
      subscription={billingDateTarget}
      open={billingDateTarget !== null}
      onOpenChange={(open) => { if (!open) setBillingDateTarget(null); }}
    />
    <Dialog open={signaturePreview !== null} onOpenChange={(open) => { if (!open) setSignaturePreview(null); }}>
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
    <div className="space-y-5">
      {/* ---- Breadcrumb ---- */}
      <Breadcrumb>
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
            <BreadcrumbPage>{client.clientName ?? client.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* ---- Title row: name + meta (left) | action buttons (right) ---- */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="page-title">{client.name}</h1>
          <p className="mt-1 page-desc">{subtitle}</p>
        </div>

        {client.status === 'pending_activation' && (
          <Button onClick={handleActivate} disabled={isActivating}>
            {isActivating ? 'Activating…' : 'Activate'}
          </Button>
        )}
      </div>

      {/* ---- Status badge pills row ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <ClientStatusBadge status={client.status} />
        <RegistrationSourceBadge source={client.registrationSource} />
        <Badge variant="muted">
          Customer ID: {client.customerCode ?? '—'}
        </Badge>
        <Badge variant="muted">
          {client.clientUserCount} Users
        </Badge>
      </div>

      {/* ---- Underline Tabs ---- */}
      <Tabs defaultValue="overview">
        <TabsList className="bg-transparent border-b rounded-none w-full justify-start gap-0 h-auto p-0">
          {[
            { value: 'overview', label: 'Overview' },
            { value: 'subscriptions', label: 'Subscriptions' },
            { value: 'users', label: 'Users' },
            { value: 'entitlements', label: 'Entitlements' },
            { value: 'formdata', label: 'Form Data' },
            { value: 'payments', label: 'Payments' },
          ].map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2 text-sm"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="mt-4">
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
                <DefRow label="Customer Code" value={client.customerCode ?? '—'} />
                <DefRow label="Registration No." value={client.registrationNo ?? '—'} />
                <DefRow label="Primary Contact" value={client.contactName} />
                <DefRow label="Email" value={client.contactEmail} />
                <DefRow label="Phone" value={client.contactPhone ?? '—'} />
                <DefRow label="Address" value={client.address ?? '—'} />
                <DefRow label="Customer Since" value={formatDate(client.createdAt)} />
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
                      .join(', ') || '—'
                  }
                />
                <DefRow label="Active Subscriptions" value={activeSubCount.toString()} />
                <DefRow label="Monthly Spend" value={formatCurrency(client.mrr)} />
                <DefRow label="Next Billing" value={nextBilling} />
                <DefRow
                  label="Stripe Customer ID"
                  value={<span className="font-mono text-xs">{client.stripeCustomerId ?? '—'}</span>}
                />
                <DefRow
                  label="Total Paid (Lifetime)"
                  value={client.totalPaidLifetime !== undefined ? formatCurrency(client.totalPaidLifetime) : '—'}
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
                <DefRow label="Tenant ID" value={client.tenantId ?? '—'} />
                <DefRow label="Tenant Name" value={client.tenantName ?? '—'} />
                <DefRow
                  label="Status"
                  value={
                    <Badge variant="success">
                      {client.tenantStatus === 'active' ? 'Active' : (client.tenantStatus ?? '—')}
                    </Badge>
                  }
                />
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
        <TabsContent value="subscriptions" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-0">
              <CardTitle>Subscriptions</CardTitle>
              <Button size="sm" onClick={() => setAddSubOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Subscription
              </Button>
            </CardHeader>
            <CardContent className="p-0 mt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Subscription ID</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Cycle</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead>Next Billing</TableHead>
                    <TableHead>Stripe Sub ID</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {subscriptions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                        No subscriptions found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    subscriptions.map((sub) => (
                      <TableRow key={sub.id}>
                        <TableCell className="font-mono text-xs font-semibold">{`SUB-${sub.subscriptionId}`}</TableCell>
                        <TableCell>{sub.productOrPackage}</TableCell>
                        <TableCell className="capitalize">{sub.billingCycle}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(sub.amount)}/mo</TableCell>
                        <TableCell>
                          {sub.nextBillingDate ? formatDate(sub.nextBillingDate) : '—'}
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {sub.stripeSubscriptionId ?? '—'}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <SubscriptionStatusBadge status={sub.status} />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 justify-end">
                            {(sub.status === 'active' || sub.status === 'pending') && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setBillingDateTarget(sub)}
                              >
                                Change Billing Date
                              </Button>
                            )}
                            {sub.status === 'active' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleStub('Pause subscription')}
                              >
                                Pause
                              </Button>
                            )}
                            {sub.status !== 'cancelled' && sub.status !== 'expired' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={() => handleStub('Cancel subscription')}
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* USERS TAB */}
        <TabsContent value="users" className="mt-4">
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
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                        No users found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    clientUsers.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-semibold">{user.fullName}</TableCell>
                        <TableCell>{user.email}</TableCell>
                        <TableCell className="text-center">
                          <ClientUserStatusBadge status={user.status} />
                        </TableCell>
                        <TableCell>{formatDate(user.invitedAt)}</TableCell>
                        <TableCell>
                          {user.activatedAt ? formatDate(user.activatedAt) : '—'}
                        </TableCell>
                        <TableCell>{user.createdByName ?? '—'}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 justify-end">
                            {user.status === 'invited' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleResendInvite(user.id, user.fullName)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Resend
                              </Button>
                            )}
                            {(user.status === 'active' || user.status === 'invited') && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={() => handleDeactivateUser(user.id, user.fullName)}
                              >
                                Remove
                              </Button>
                            )}
                            {user.status === 'inactive' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-green-200 text-green-600 hover:bg-green-50 hover:text-green-700"
                                onClick={() => handleReactivateUser(user.id, user.fullName)}
                              >
                                Reactivate
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ENTITLEMENTS TAB */}
        <TabsContent value="entitlements" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Entitlements</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Metric</TableHead>
                    <TableHead className="text-right">Limit</TableHead>
                    <TableHead className="text-right">Used</TableHead>
                    <TableHead>Usage</TableHead>
                    <TableHead>Reset Date</TableHead>
                    <TableHead>Overage Policy</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usageRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                        No entitlements configured.
                      </TableCell>
                    </TableRow>
                  ) : (
                    usageRows.map((row) => {
                      const limit = row.limit === 'unlimited' ? null : row.limit;
                      const used = typeof row.used === 'number' ? row.used : null;
                      const pct =
                        limit !== null && used !== null && limit > 0
                          ? Math.round((used / limit) * 100)
                          : null;

                      const overagePolicy =
                        row.metric === 'ai_credits'
                          ? 'Notify at 80% · Block at 100%'
                          : row.metric === 'video_sessions'
                          ? 'Notify at 80%'
                          : '—';

                      const resetDate = firstSub?.nextBillingDate
                        ? formatDate(firstSub.nextBillingDate)
                        : '—';

                      const metricLabel =
                        row.metric === 'ai_credits'
                          ? 'ai_recruitment_credits'
                          : row.metric === 'unlimited'
                          ? 'unlimited'
                          : row.metric;

                      return (
                        <TableRow key={row.productId}>
                          <TableCell className="font-semibold">{row.productName}</TableCell>
                          <TableCell>
                            <span className="font-mono text-xs">{metricLabel}</span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {limit !== null ? limit.toLocaleString() : 'Unlimited'}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{used !== null ? used.toLocaleString() : '—'}</TableCell>
                          <TableCell>
                            {pct !== null ? (
                              <div className="flex items-center gap-2 min-w-[120px]">
                                <Progress
                                  value={pct}
                                  className={`h-1.5 flex-1 ${pct >= 80 ? '[&>div]:bg-amber-500' : ''}`}
                                />
                                <span className="text-xs tabular-nums w-8 text-right">{pct}%</span>
                              </div>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                          <TableCell>{resetDate}</TableCell>
                          <TableCell className="text-muted-foreground">{overagePolicy}</TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* FORM DATA TAB */}
        <TabsContent value="formdata" className="mt-4">
          {resolvedFormData.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No form data on record for this customer.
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
                      Submitted {formatDate(client.createdAt)} · Stored against Customer {client.id}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* PAYMENTS TAB */}
        <TabsContent value="payments" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                        No invoices found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    invoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell>
                          <span className="font-mono text-xs font-semibold">{inv.id}</span>
                        </TableCell>
                        <TableCell className="font-semibold text-right tabular-nums">
                          {formatCurrency(inv.amount)}
                        </TableCell>
                        <TableCell>{inv.period}</TableCell>
                        <TableCell>{formatDate(inv.issuedAt)}</TableCell>
                        <TableCell className="text-center">
                          <InvoiceStatusBadge status={inv.status} />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleStub('Download PDF')}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              PDF
                            </Button>
                            {inv.status === 'paid' && !inv.refund && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleStub('Refund invoice')}
                              >
                                Refund
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>


      </Tabs>
    </div>
    </>
  );
}
