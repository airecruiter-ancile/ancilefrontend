/**
 * Which `{{variable}}` names are available to substitute into a given
 * trigger's content templates — one entry per real `notificationLog.record()`
 * call site in the backend (ancilebackend/src). Kept in sync by hand: a new
 * call site's `variables` map should get a matching entry here so the
 * content-editor UI can show the right hints. Falls back to an empty list
 * for an eventKey not listed here (e.g. a brand-new, not-yet-wired trigger)
 * — the textarea still accepts any `{{...}}` text, this is only a hint.
 */
export const EVENT_VARIABLES: Record<string, string[]> = {
  'registration.new': ['clientName'],
  'user.invitation.sent': ['clientName', 'email'],
  'onboarding.abandoned': ['clientName'],
  'client_user.company_changed': ['personName', 'previousCompanyName', 'newCompanyName'],
  'subscription.created': ['clientName', 'planName'],
  'subscription.upgraded': ['clientName', 'previousPlanName', 'planName'],
  'subscription.downgrade_scheduled': ['clientName', 'previousPlanName', 'planName', 'date'],
  'subscription.downgraded': ['planName'],
  'subscription.plan_changed': ['clientName', 'planName', 'cancelledPlanName'],
  'subscription.pause_scheduled': ['clientName', 'planName', 'reason', 'date'],
  'subscription.resumed': ['clientName', 'planName', 'amount', 'currency'],
  'subscription.cancellation_rejected': ['clientName', 'planName', 'addOnCount'],
  'subscription.cancellation_scheduled': ['clientName', 'planName', 'date', 'addOnCount'],
  'subscription.expiring_7d': ['clientName', 'planName', 'date'],
  'subscription.cancellation_finalized': ['clientName', 'planName'],
  'subscription.pause_finalized': ['clientName', 'planName'],
  'payment.failed': ['invoiceId', 'errorMessage', 'status'],
  'product.status_changed': ['productName', 'previousStatus', 'status'],
  'form.published': ['formName', 'version'],
  'tenant.status_changed': ['companyName', 'previousStatus', 'status'],
  'business_suite.sync_failed': ['event', 'attempts', 'errorMessage'],
  'audit.role_permission_changed': ['roleName', 'permissionCount'],
  'staff.created': ['staffName', 'staffEmail', 'department'],
  'staff.updated': ['staffName', 'changes'],
  'staff.suspended': ['staffName'],
  'staff.reactivated': ['staffName'],
  'report.export_requested': ['rowCount'],
};
