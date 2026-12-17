import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  AdminAuditAction,
  AdminAuditLogRecord,
  NotificationChannel,
  NotificationJob,
  NotificationLog,
} from '../../types';
import { isNotificationJobRetryEligible } from '../../utils/adminEngine';
import { Button } from '../ui/Button';
import { SelectField, TextField } from '../ui/FormField';
import { EmptyState, PhaseNotice } from '../ui/StateDisplay';
import { StatusText } from '../ui/StatusText';
import { DetailModal } from '../ui/DetailModal';

interface AdminNotificationsMonitorProps {
  jobs: NotificationJob[];
  logs: NotificationLog[];
  onRetryJob: (job: NotificationJob) => Promise<void>;
}

function getDeliveryTone(
  status: NotificationJob['status']
): 'success' | 'info' | 'warning' | 'danger' {
  switch (status) {
    case 'delivered':
      return 'success';
    case 'sent_to_provider':
    case 'scheduled':
    case 'queued':
      return 'info';
    case 'retrying':
    case 'skipped_unconfigured':
      return 'warning';
    case 'failed':
    case 'bounced':
      return 'danger';
    default:
      return 'info';
  }
}

export function AdminNotificationsMonitor({
  jobs,
  logs,
  onRetryJob,
}: AdminNotificationsMonitorProps) {
  const [groupFilter, setGroupFilter] = useState<
    'all' | 'pending' | 'accepted' | 'delivered' | 'failed'
  >('all');
  const [channelFilter, setChannelFilter] = useState<'all' | NotificationChannel>('all');
  const [confirmRetryJob, setConfirmRetryJob] = useState<NotificationJob | null>(null);
  const [retrying, setRetrying] = useState(false);

  const filteredJobs = jobs.filter((job) => {
    const matchChan = channelFilter === 'all' || job.channel === channelFilter;
    if (!matchChan) return false;
    switch (groupFilter) {
      case 'pending':
        return (
          job.status === 'scheduled' ||
          job.status === 'queued' ||
          job.status === 'retrying'
        );
      case 'accepted':
        return job.status === 'sent_to_provider';
      case 'delivered':
        return job.status === 'delivered';
      case 'failed':
        return (
          job.status === 'failed' ||
          job.status === 'bounced' ||
          job.status === 'skipped_unconfigured'
        );
      default:
        return true;
    }
  });

  const handleConfirmRetry = async () => {
    if (!confirmRetryJob) return;
    setRetrying(true);
    try {
      await onRetryJob(confirmRetryJob);
      setConfirmRetryJob(null);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Pending / Retrying</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-blue-700 tabular-nums">
            {
              jobs.filter(
                (j) =>
                  j.status === 'scheduled' ||
                  j.status === 'queued' ||
                  j.status === 'retrying'
              ).length
            }
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Accepted by Provider</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {jobs.filter((j) => j.status === 'sent_to_provider').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Webhook Delivered</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {jobs.filter((j) => j.status === 'delivered').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">Failed / Skipped</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-red-700 tabular-nums">
            {
              jobs.filter(
                (j) =>
                  j.status === 'failed' ||
                  j.status === 'bounced' ||
                  j.status === 'skipped_unconfigured'
              ).length
            }
          </p>
        </div>
      </div>

      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <SelectField
          id="notif-group-filter"
          label="Delivery Status Group"
          value={groupFilter}
          onChange={(e) =>
            setGroupFilter(
              e.target.value as 'all' | 'pending' | 'accepted' | 'delivered' | 'failed'
            )
          }
          options={[
            { value: 'all', label: 'All Scheduled & Dispatched Jobs' },
            { value: 'pending', label: 'Pending / Queued / Retrying' },
            { value: 'accepted', label: 'Accepted by Provider' },
            { value: 'delivered', label: 'Delivered (Webhook Verified)' },
            { value: 'failed', label: 'Failed / Bounced / Unconfigured' },
          ]}
        />
        <SelectField
          id="notif-chan-filter"
          label="Channel"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as 'all' | NotificationChannel)}
          options={[
            { value: 'all', label: 'All Channels (Email & SMS)' },
            { value: 'email', label: 'Email (Resend)' },
            { value: 'sms', label: 'SMS (MSG91)' },
          ]}
        />
      </div>

      {filteredJobs.length === 0 ? (
        <EmptyState
          title="No notification jobs match this filter"
          description="Notification jobs appear as students trigger welcome alerts, match alerts, 15/5/1d deadlines, and 30/15/7d document expiry reminders."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="px-4 py-3">Notification &amp; Category</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Schedule (IST)</th>
                <th className="px-4 py-3">Attempts</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Admin Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredJobs.map((job) => {
                const retryAllowed = isNotificationJobRetryEligible(job);
                return (
                  <tr key={job.jobId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 max-w-xs">
                      <p className="font-semibold text-slate-900">{job.subject}</p>
                      <p className="text-slate-500">
                        {job.category} · UID: {job.ownerUid.slice(0, 10)}…
                      </p>
                      {job.lastError && (
                        <p className="text-red-700 mt-0.5 line-clamp-2">{job.lastError}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 uppercase font-mono text-slate-700">
                      {job.channel}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                      {job.scheduledForIst}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {job.attemptCount} / {job.maxAttempts}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText
                        tone={getDeliveryTone(job.status)}
                        label={job.status}
                      />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {retryAllowed && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setConfirmRetryJob(job)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Retry Dispatch
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Delivery Logs Summary */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Recent Provider Delivery Audit Records ({logs.length})
          </h3>
        </div>
        {logs.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">No delivery log entries recorded yet.</p>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="px-4 py-2.5">Timestamp (IST)</th>
                <th className="px-4 py-2.5">Channel / Provider</th>
                <th className="px-4 py-2.5">Recipient (Masked)</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Provider Response</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.slice(0, 40).map((log) => (
                <tr key={log.logId}>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">
                    {log.timestampIst}
                  </td>
                  <td className="px-4 py-2.5 uppercase font-mono text-slate-700">
                    {log.channel} · {log.provider}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {log.recipientMasked}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusText
                      tone={getDeliveryTone(log.deliveryStatus)}
                      label={
                        log.webhookVerified
                          ? `${log.deliveryStatus} (verified)`
                          : log.deliveryStatus
                      }
                    />
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 max-w-md">
                    {log.providerResponseSummary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Retry Confirmation Modal */}
      <DetailModal
        open={Boolean(confirmRetryJob)}
        title="Confirm Notification Dispatch Retry"
        subtitle={confirmRetryJob?.subject}
        onClose={() => setConfirmRetryJob(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Retrying invokes the authenticated backend notification dispatcher via Resend
            or MSG91. If backend provider secrets are unconfigured, delivery will remain
            honestly marked <code className="font-mono text-xs">skipped_unconfigured</code>.
            This action is logged in <code className="font-mono text-xs">/adminAuditLogs</code>.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmRetryJob(null)}>
              Cancel
            </Button>
            <Button loading={retrying} onClick={handleConfirmRetry}>
              Retry Now
            </Button>
          </div>
        </div>
      </DetailModal>
    </div>
  );
}

interface AdminAuditLogsPanelProps {
  logs: AdminAuditLogRecord[];
}

export function AdminAuditLogsPanel({ logs }: AdminAuditLogsPanelProps) {
  const [actionFilter, setActionFilter] = useState<'all' | AdminAuditAction>('all');
  const [queryText, setQueryText] = useState('');

  const filtered = logs.filter((entry) => {
    const matchAction = actionFilter === 'all' || entry.action === actionFilter;
    const q = queryText.trim().toLowerCase();
    const matchQuery =
      !q ||
      entry.actorEmail.toLowerCase().includes(q) ||
      entry.targetLabel.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q);
    return matchAction && matchQuery;
  });

  return (
    <div className="space-y-5">
      <PhaseNotice
        title="Immutable Governance Audit Trail (/adminAuditLogs)"
        body="Security rules enforce actorUid == request.auth.uid on creation and block all updates or deletes on audit logs so governance history cannot be altered."
      />

      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <TextField
          id="audit-search"
          label="Search Audit Logs"
          placeholder="Administrator email, opportunity, or summary..."
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
        />
        <SelectField
          id="audit-action-filter"
          label="Action Type"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'all' | AdminAuditAction)}
          options={[
            { value: 'all', label: 'All Governance Actions' },
            { value: 'opportunity_created', label: 'Opportunity Created' },
            { value: 'opportunity_updated', label: 'Opportunity Updated' },
            { value: 'opportunity_verified', label: 'Opportunity Verified' },
            { value: 'opportunity_published', label: 'Opportunity Published' },
            { value: 'opportunity_suspended', label: 'Opportunity Suspended' },
            { value: 'opportunity_rejected', label: 'Opportunity Rejected' },
            { value: 'deadline_updated', label: 'Deadline Updated' },
            { value: 'discovery_verified', label: 'Discovery Verified' },
            { value: 'discovery_rejected', label: 'Discovery Rejected' },
            { value: 'student_status_updated', label: 'Student Status Updated' },
            { value: 'admin_role_updated', label: 'Admin Role Updated' },
            { value: 'notification_retried', label: 'Notification Retried' },
            { value: 'document_requirement_saved', label: 'Document Rule Saved' },
            { value: 'document_requirement_deleted', label: 'Document Rule Deleted' },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No audit log entries recorded yet"
          description="Admin mutations such as opportunity edits, verifications, deadline updates, student status changes, and retries appear here automatically."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="px-4 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">Administrator</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Change Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((entry) => (
                <tr key={entry.logId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {entry.timestampIst}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{entry.actorEmail}</p>
                    <p className="text-slate-500">{entry.actorRole}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-blue-700 whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{entry.targetLabel}</p>
                    <p className="text-slate-500">{entry.targetType}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700 max-w-md">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
