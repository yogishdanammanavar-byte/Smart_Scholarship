import type {
  AdminAuditAction,
  AdminAuditLogRecord,
  AdminRole,
  NotificationJob,
  NotificationLog,
  Opportunity,
  StudentAccountStatusRecord,
  StudentProfileDoc,
  TrackedOpportunity,
} from '../types';
import { formatIstDateTime } from './dateIst';

export function formatAdminRoleLabel(role: AdminRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Administrator';
    case 'content_admin':
      return 'Content Administrator';
    default:
      return 'Student';
  }
}

export function canAccessAdminPortal(role: AdminRole): boolean {
  return role === 'content_admin' || role === 'super_admin';
}

export function canManageOpportunities(role: AdminRole): boolean {
  return role === 'content_admin' || role === 'super_admin';
}

export function canManageDocumentRequirements(role: AdminRole): boolean {
  return role === 'content_admin' || role === 'super_admin';
}

export function canManageStudentsAndNotifications(role: AdminRole): boolean {
  return role === 'content_admin' || role === 'super_admin';
}

export function canManageAdminRoles(role: AdminRole): boolean {
  return role === 'super_admin';
}

export type OpportunityLifecycleDisplay =
  | 'Draft'
  | 'Pending Verification'
  | 'Verified'
  | 'Published'
  | 'Suspended'
  | 'Expired'
  | 'Rejected'
  | 'Demonstration Record';

export function resolveOpportunityLifecycleDisplay(
  opp: Pick<Opportunity, 'publicationStatus' | 'verificationStatus'>
): OpportunityLifecycleDisplay {
  if (opp.verificationStatus === 'Rejected') return 'Rejected';
  if (opp.verificationStatus === 'Expired') return 'Expired';
  if (opp.publicationStatus === 'suspended') return 'Suspended';
  if (opp.verificationStatus === 'Demonstration Record') return 'Demonstration Record';
  if (opp.publicationStatus === 'draft' && opp.verificationStatus === 'Draft') return 'Draft';
  if (opp.publicationStatus === 'published' && opp.verificationStatus === 'Verified') {
    return 'Published';
  }
  return opp.verificationStatus;
}

export interface AdminDashboardKpis {
  totalStudents: number;
  activeStudents: number;
  totalScholarships: number;
  totalSchemes: number;
  verifiedOpportunities: number;
  pendingVerificationOpportunities: number;
  trackedApplications: number;
  pendingNotifications: number;
  failedNotifications: number;
}

export function buildAdminDashboardKpis(params: {
  students: StudentProfileDoc[];
  accountStatuses: StudentAccountStatusRecord[];
  opportunities: Opportunity[];
  trackedApplicationsCount: number;
  notificationJobs: NotificationJob[];
  notificationLogs: NotificationLog[];
}): AdminDashboardKpis {
  const statusMap = new Map(
    params.accountStatuses.map((s) => [s.uid, s.accountStatus])
  );

  const totalStudents = params.students.length;
  const activeStudents = params.students.filter(
    (s) => (statusMap.get(s.uid) ?? 'active') === 'active'
  ).length;

  const totalScholarships = params.opportunities.filter(
    (o) => o.opportunityType === 'scholarship'
  ).length;
  const totalSchemes = params.opportunities.filter(
    (o) => o.opportunityType === 'scheme'
  ).length;

  const verifiedOpportunities = params.opportunities.filter(
    (o) => o.verificationStatus === 'Verified'
  ).length;
  const pendingVerificationOpportunities = params.opportunities.filter(
    (o) => o.verificationStatus === 'Pending Verification' || o.verificationStatus === 'Draft'
  ).length;

  const pendingNotifications = params.notificationJobs.filter(
    (j) => j.status === 'scheduled' || j.status === 'queued' || j.status === 'retrying'
  ).length;

  const failedJobIds = new Set(
    params.notificationJobs
      .filter((j) => j.status === 'failed' || j.status === 'bounced')
      .map((j) => j.jobId)
  );
  for (const log of params.notificationLogs) {
    if (log.deliveryStatus === 'failed' || log.deliveryStatus === 'bounced') {
      failedJobIds.add(log.jobId);
    }
  }

  return {
    totalStudents,
    activeStudents,
    totalScholarships,
    totalSchemes,
    verifiedOpportunities,
    pendingVerificationOpportunities,
    trackedApplications: params.trackedApplicationsCount,
    pendingNotifications,
    failedNotifications: failedJobIds.size,
  };
}

export interface AnalyticsBucket {
  label: string;
  count: number;
  tone: 'blue' | 'emerald' | 'amber' | 'red' | 'slate';
}

export interface AdminAnalyticsSummary {
  profileCompletionBuckets: AnalyticsBucket[];
  opportunityStatusBreakdown: AnalyticsBucket[];
  trackedPipelineBreakdown: AnalyticsBucket[];
  notificationHealthBreakdown: AnalyticsBucket[];
}

export function buildAdminAnalyticsSummary(params: {
  students: StudentProfileDoc[];
  opportunities: Opportunity[];
  tracked: TrackedOpportunity[];
  notificationJobs: NotificationJob[];
}): AdminAnalyticsSummary {
  const complete = params.students.filter((s) => s.completionPercentage === 100).length;
  const partial = params.students.filter(
    (s) => s.completionPercentage >= 50 && s.completionPercentage < 100
  ).length;
  const early = params.students.filter((s) => s.completionPercentage < 50).length;

  const publishedCount = params.opportunities.filter(
    (o) => o.publicationStatus === 'published' && o.verificationStatus === 'Verified'
  ).length;
  const pendingCount = params.opportunities.filter(
    (o) => o.verificationStatus === 'Pending Verification' || o.verificationStatus === 'Draft'
  ).length;
  const suspendedOrExpiredCount = params.opportunities.filter(
    (o) =>
      o.publicationStatus === 'suspended' ||
      o.verificationStatus === 'Expired' ||
      o.verificationStatus === 'Rejected'
  ).length;
  const demoCount = params.opportunities.filter(
    (o) => o.verificationStatus === 'Demonstration Record'
  ).length;

  const activeTracked = params.tracked.filter((t) => t.trackingState === 'active');
  const preparingCount = activeTracked.filter((t) =>
    ['Interested', 'Preparing Documents', 'Ready to Apply'].includes(t.applicationStatus)
  ).length;
  const submittedCount = activeTracked.filter((t) =>
    ['Applied', 'Under Review'].includes(t.applicationStatus)
  ).length;
  const approvedCount = activeTracked.filter((t) => t.applicationStatus === 'Approved').length;

  const deliveredOrAccepted = params.notificationJobs.filter(
    (j) => j.status === 'delivered' || j.status === 'sent_to_provider'
  ).length;
  const scheduledOrRetrying = params.notificationJobs.filter(
    (j) => j.status === 'scheduled' || j.status === 'queued' || j.status === 'retrying'
  ).length;
  const failedOrBounced = params.notificationJobs.filter(
    (j) => j.status === 'failed' || j.status === 'bounced'
  ).length;
  const skippedOrBlocked = params.notificationJobs.filter(
    (j) => j.status === 'skipped_unconfigured' || j.status === 'blocked_by_preference'
  ).length;

  return {
    profileCompletionBuckets: [
      { label: 'Complete (100%)', count: complete, tone: 'emerald' },
      { label: 'In Progress (50–99%)', count: partial, tone: 'blue' },
      { label: 'Early Stage (<50%)', count: early, tone: 'amber' },
    ],
    opportunityStatusBreakdown: [
      { label: 'Verified & Published', count: publishedCount, tone: 'emerald' },
      { label: 'Pending / Draft', count: pendingCount, tone: 'amber' },
      { label: 'Suspended / Expired / Rejected', count: suspendedOrExpiredCount, tone: 'red' },
      { label: 'Demonstration Records', count: demoCount, tone: 'blue' },
    ],
    trackedPipelineBreakdown: [
      { label: 'Preparing & Ready', count: preparingCount, tone: 'blue' },
      { label: 'Applied / Under Review', count: submittedCount, tone: 'amber' },
      { label: 'Approved Outcomes', count: approvedCount, tone: 'emerald' },
    ],
    notificationHealthBreakdown: [
      { label: 'Accepted / Delivered', count: deliveredOrAccepted, tone: 'emerald' },
      { label: 'Pending / Retrying', count: scheduledOrRetrying, tone: 'blue' },
      { label: 'Failed / Bounced', count: failedOrBounced, tone: 'red' },
      { label: 'Skipped / Opted Out', count: skippedOrBlocked, tone: 'slate' },
    ],
  };
}

export function isNotificationJobRetryEligible(job: NotificationJob): boolean {
  if (job.status === 'delivered' || job.status === 'cancelled' || job.status === 'blocked_by_preference') {
    return false;
  }
  if (job.attemptCount >= Math.max(job.maxAttempts || 3, 1) + 2) {
    return false;
  }
  return (
    job.status === 'failed' ||
    job.status === 'bounced' ||
    job.status === 'retrying' ||
    job.status === 'skipped_unconfigured'
  );
}

export function buildSafeAuditId(prefix = 'audit'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'audit';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${Date.now()}_${rand}`.slice(0, 124);
}

export function buildAdminAuditLogRecord(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: AdminAuditAction;
  targetType: AdminAuditLogRecord['targetType'];
  targetId: string;
  targetLabel: string;
  summary: string;
}): AdminAuditLogRecord {
  return {
    logId: buildSafeAuditId(params.action),
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId.slice(0, 128),
    targetLabel: params.targetLabel.slice(0, 180),
    summary: params.summary.slice(0, 400),
    timestampIst: formatIstDateTime(),
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvReport(
  headers: string[],
  rows: Array<Array<string | number | boolean>>
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}
