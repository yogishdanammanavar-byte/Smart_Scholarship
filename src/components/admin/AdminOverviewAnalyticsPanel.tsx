import { Download, BarChart3 } from 'lucide-react';
import type {
  AdminAuditLogRecord,
  NotificationJob,
  NotificationLog,
  Opportunity,
  StudentAccountStatusRecord,
  StudentProfileDoc,
  TrackedOpportunity,
} from '../../types';
import {
  buildAdminAnalyticsSummary,
  buildAdminDashboardKpis,
  buildCsvReport,
  resolveOpportunityLifecycleDisplay,
  type AnalyticsBucket,
} from '../../utils/adminEngine';
import { Button } from '../ui/Button';

interface AdminOverviewAnalyticsPanelProps {
  students: StudentProfileDoc[];
  accountStatuses: StudentAccountStatusRecord[];
  opportunities: Opportunity[];
  trackedApplications: TrackedOpportunity[];
  notificationJobs: NotificationJob[];
  notificationLogs: NotificationLog[];
  auditLogs: AdminAuditLogRecord[];
}

function downloadCsvFile(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const TONE_BAR_COLORS: Record<AnalyticsBucket['tone'], string> = {
  blue: 'bg-blue-700',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-600',
  red: 'bg-red-600',
  slate: 'bg-slate-500',
};

function DistributionChartCard({
  title,
  subtitle,
  buckets,
}: {
  title: string;
  subtitle: string;
  buckets: AnalyticsBucket[];
}) {
  const max = Math.max(...buckets.map((b) => b.count), 1);
  const total = buckets.reduce((sum, b) => sum + b.count, 0);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
          Total: {total}
        </span>
      </div>

      <div className="space-y-3">
        {buckets.map((bucket) => {
          const pct = total === 0 ? 0 : Math.round((bucket.count / max) * 100);
          return (
            <div key={bucket.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">{bucket.label}</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {bucket.count}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-slate-100">
                <div
                  className={`h-full rounded ${TONE_BAR_COLORS[bucket.tone]}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function AdminOverviewAnalyticsPanel({
  students,
  accountStatuses,
  opportunities,
  trackedApplications,
  notificationJobs,
  notificationLogs,
  auditLogs,
}: AdminOverviewAnalyticsPanelProps) {
  const kpis = buildAdminDashboardKpis({
    students,
    accountStatuses,
    opportunities,
    trackedApplicationsCount: trackedApplications.filter(
      (t) => t.trackingState === 'active'
    ).length,
    notificationJobs,
    notificationLogs,
  });

  const analytics = buildAdminAnalyticsSummary({
    students,
    opportunities,
    tracked: trackedApplications,
    notificationJobs,
  });

  const handleExportCatalog = () => {
    const csv = buildCsvReport(
      [
        'ID',
        'Title',
        'Type',
        'Provider',
        'Lifecycle Status',
        'Verification Status',
        'Publication Status',
        'Closing Date',
        'Official Source URL',
        'Last Verified Date',
      ],
      opportunities.map((o) => [
        o.opportunityId,
        o.title,
        o.opportunityType,
        o.provider,
        resolveOpportunityLifecycleDisplay(o),
        o.verificationStatus,
        o.publicationStatus,
        o.closingDate,
        o.officialSourceUrl,
        o.lastVerifiedDate,
      ])
    );
    downloadCsvFile('communityconnect-opportunities-report.csv', csv);
  };

  const handleExportStudents = () => {
    const statusMap = new Map(
      accountStatuses.map((s) => [s.uid, s.accountStatus])
    );
    const csv = buildCsvReport(
      [
        'UID',
        'Full Name',
        'Email',
        'State',
        'Education Level',
        'Completion %',
        'Completion Status',
        'Account Status',
      ],
      students.map((s) => [
        s.uid,
        s.personal.fullName,
        s.personal.email,
        s.personal.state,
        s.education.currentLevel,
        s.completionPercentage,
        s.completionStatus,
        statusMap.get(s.uid) ?? 'active',
      ])
    );
    downloadCsvFile('communityconnect-students-summary.csv', csv);
  };

  const handleExportNotifications = () => {
    const csv = buildCsvReport(
      [
        'Log ID',
        'Timestamp IST',
        'Channel',
        'Category',
        'Provider',
        'Status',
        'Webhook Verified',
        'Recipient Masked',
        'Summary',
      ],
      notificationLogs.map((l) => [
        l.logId,
        l.timestampIst,
        l.channel,
        l.category,
        l.provider,
        l.deliveryStatus,
        l.webhookVerified,
        l.recipientMasked,
        l.providerResponseSummary,
      ])
    );
    downloadCsvFile('communityconnect-notifications-report.csv', csv);
  };

  const handleExportAuditLogs = () => {
    const csv = buildCsvReport(
      ['Log ID', 'Timestamp IST', 'Actor', 'Role', 'Action', 'Target', 'Summary'],
      auditLogs.map((a) => [
        a.logId,
        a.timestampIst,
        a.actorEmail,
        a.actorRole,
        a.action,
        `${a.targetType}:${a.targetLabel}`,
        a.summary,
      ])
    );
    downloadCsvFile('communityconnect-admin-audit-logs.csv', csv);
  };

  const kpiCards = [
    { label: 'Total Registered Students', value: kpis.totalStudents, color: 'text-slate-900' },
    { label: 'Active Student Accounts', value: kpis.activeStudents, color: 'text-emerald-700' },
    { label: 'Total Scholarships', value: kpis.totalScholarships, color: 'text-blue-700' },
    { label: 'Total Government Schemes', value: kpis.totalSchemes, color: 'text-blue-700' },
    { label: 'Verified Opportunities', value: kpis.verifiedOpportunities, color: 'text-emerald-700' },
    { label: 'Pending Verification', value: kpis.pendingVerificationOpportunities, color: 'text-amber-700' },
    { label: 'Tracked Applications', value: kpis.trackedApplications, color: 'text-slate-900' },
    { label: 'Pending Notifications', value: kpis.pendingNotifications, color: 'text-blue-700' },
    { label: 'Failed Notifications', value: kpis.failedNotifications, color: 'text-red-700' },
  ];

  return (
    <div className="space-y-6">
      {/* 9 Live Operational KPIs */}
      <section aria-label="Platform Key Metrics" className="grid gap-4 sm:grid-cols-3 lg:grid-cols-3">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-xs font-semibold text-slate-500">{card.label}</p>
            <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${card.color}`}>
              {card.value}
            </p>
          </div>
        ))}
      </section>

      {/* Visual Breakdown Charts */}
      <section className="grid gap-5 lg:grid-cols-2">
        <DistributionChartCard
          title="Student Profile Completion"
          subtitle="Onboarding progress across registered student profiles"
          buckets={analytics.profileCompletionBuckets}
        />
        <DistributionChartCard
          title="Catalog Verification & Publication"
          subtitle="Breakdown of scholarships and government schemes by governance status"
          buckets={analytics.opportunityStatusBreakdown}
        />
        <DistributionChartCard
          title="Tracked Application Pipeline"
          subtitle="Active student opportunities grouped by stage"
          buckets={analytics.trackedPipelineBreakdown}
        />
        <DistributionChartCard
          title="Notification Delivery Health"
          subtitle="Email (Resend) & SMS (MSG91) job outcomes across schedules"
          buckets={analytics.notificationHealthBreakdown}
        />
      </section>

      {/* CSV Reports & Governance Exports */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <BarChart3 className="mt-0.5 h-5 w-5 text-blue-700 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Reports &amp; Governance CSV Exports
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Download sanitized summary spreadsheets for catalog audits, student profile
              readiness, notification delivery outcomes, and administrator actions. Student CSVs
              never include private certificate files.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button size="sm" variant="secondary" onClick={handleExportCatalog}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Opportunities CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportStudents}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Student Stats CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportNotifications}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Notification Logs CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportAuditLogs}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Audit Trail CSV
          </Button>
        </div>
      </section>
    </div>
  );
}
