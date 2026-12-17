import { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
} from 'lucide-react';
import type {
  AppRoute,
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationJob,
  NotificationLog,
  NotificationProviderConfigStatus,
  StudentProfileDoc,
  UserNotificationPreferences,
} from '../types';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { StatusText } from '../components/ui/StatusText';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PhaseNotice,
} from '../components/ui/StateDisplay';

interface NotificationCentrePageProps {
  profile: StudentProfileDoc;
  preferences: UserNotificationPreferences;
  jobs: NotificationJob[];
  logs: NotificationLog[];
  providerStatus: NotificationProviderConfigStatus;
  loading: boolean;
  loadError: string;
  syncing: boolean;
  onSavePreferences: (next: UserNotificationPreferences) => Promise<void>;
  onSyncSchedule: () => Promise<void>;
  onSendTestNotification: (channel: NotificationChannel) => Promise<NotificationLog | null>;
  onRetryLoad: () => void;
  onNavigate: (route: AppRoute) => void;
}

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  welcome: 'Welcome Email',
  new_matching_scholarship: 'Matching Scholarship',
  new_matching_scheme: 'Matching Government Scheme',
  deadline_reminder: 'Application Deadline Reminder',
  document_expiry: 'Document Expiry Alert',
};

function getDeliveryStatusTone(
  status: NotificationDeliveryStatus
): 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'delivered':
    case 'sent_to_provider':
      return 'success';
    case 'failed':
    case 'bounced':
      return 'danger';
    case 'retrying':
    case 'skipped_unconfigured':
    case 'blocked_by_preference':
      return 'warning';
    case 'scheduled':
    case 'queued':
    case 'cancelled':
    default:
      return 'info';
  }
}

function getDeliveryStatusLabel(status: NotificationDeliveryStatus): string {
  switch (status) {
    case 'scheduled':
      return 'Scheduled';
    case 'queued':
      return 'Queued';
    case 'retrying':
      return 'Retrying with Backoff';
    case 'sent_to_provider':
      return 'Accepted by Provider';
    case 'delivered':
      return 'Delivered (Webhook Verified)';
    case 'bounced':
      return 'Bounced';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled (Obsolete)';
    case 'skipped_unconfigured':
      return 'Skipped (Provider Unconfigured)';
    case 'blocked_by_preference':
      return 'Blocked by Preference';
  }
}

export function NotificationCentrePage({
  profile,
  preferences,
  jobs,
  logs,
  providerStatus,
  loading,
  loadError,
  syncing,
  onSavePreferences,
  onSyncSchedule,
  onSendTestNotification,
  onRetryLoad,
  onNavigate,
}: NotificationCentrePageProps) {
  const [draftPrefs, setDraftPrefs] = useState<UserNotificationPreferences>(preferences);
  const [prefsDirty, setPrefsDirty] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsFeedback, setPrefsFeedback] = useState('');
  const [prefsError, setPrefsError] = useState('');

  const [testingChannel, setTestingChannel] = useState<NotificationChannel | null>(null);
  const [testNotice, setTestNotice] = useState('');

  const [jobSegment, setJobSegment] = useState<
    'all' | 'deadline' | 'expiry' | 'matches' | 'inactive'
  >('all');
  const [logCategoryFilter, setLogCategoryFilter] = useState<string>('all');
  const [logChannelFilter, setLogChannelFilter] = useState<string>('all');
  const [logStatusFilter, setLogStatusFilter] = useState<string>('all');

  const activePrefs = prefsDirty ? draftPrefs : preferences;

  const updatePrefField = <K extends keyof UserNotificationPreferences>(
    key: K,
    value: UserNotificationPreferences[K]
  ) => {
    setDraftPrefs({ ...activePrefs, [key]: value });
    setPrefsDirty(true);
    setPrefsFeedback('');
    setPrefsError('');
  };

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    setPrefsFeedback('');
    setPrefsError('');
    try {
      await onSavePreferences(activePrefs);
      setPrefsDirty(false);
      setPrefsFeedback('Notification preferences saved to Firestore and synced with reminder scheduler.');
    } catch (err) {
      setPrefsError(
        err instanceof Error ? err.message : 'Unable to save notification preferences.'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTestSend = async (channel: NotificationChannel) => {
    setTestingChannel(channel);
    setTestNotice('');
    setPrefsError('');
    try {
      const resultLog = await onSendTestNotification(channel);
      if (resultLog) {
        setTestNotice(
          `${channel.toUpperCase()} dispatch result: ${getDeliveryStatusLabel(resultLog.deliveryStatus)} — ${resultLog.providerResponseSummary}`
        );
      }
    } catch (err) {
      setPrefsError(
        err instanceof Error ? err.message : 'Notification dispatch request failed.'
      );
    } finally {
      setTestingChannel(null);
    }
  };

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (jobSegment === 'deadline') return job.category === 'deadline_reminder';
      if (jobSegment === 'expiry') return job.category === 'document_expiry';
      if (jobSegment === 'matches') {
        return (
          job.category === 'new_matching_scholarship' ||
          job.category === 'new_matching_scheme' ||
          job.category === 'welcome'
        );
      }
      if (jobSegment === 'inactive') {
        return (
          job.status === 'cancelled' ||
          job.status === 'blocked_by_preference' ||
          job.status === 'skipped_unconfigured' ||
          job.status === 'failed'
        );
      }
      return true;
    });
  }, [jobs, jobSegment]);

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      if (logCategoryFilter !== 'all' && entry.category !== logCategoryFilter) return false;
      if (logChannelFilter !== 'all' && entry.channel !== logChannelFilter) return false;
      if (logStatusFilter !== 'all' && entry.deliveryStatus !== logStatusFilter) return false;
      return true;
    });
  }, [logs, logCategoryFilter, logChannelFilter, logStatusFilter]);

  const scheduledDeadlineCount = jobs.filter(
    (j) =>
      j.category === 'deadline_reminder' &&
      (j.status === 'scheduled' || j.status === 'retrying')
  ).length;
  const scheduledExpiryCount = jobs.filter(
    (j) =>
      j.category === 'document_expiry' &&
      (j.status === 'scheduled' || j.status === 'retrying')
  ).length;
  const deliveredOrAcceptedCount = logs.filter(
    (l) => l.deliveryStatus === 'delivered' || l.deliveryStatus === 'sent_to_provider'
  ).length;

  return (
    <PortalLayout
      currentRoute="/notifications"
      pageTitle="Notification Centre"
      pageSubtitle="Control email (Resend) and SMS (MSG91) alert preferences, monitor automated 15/5/1-day deadline and 30/15/7-day document expiry reminders, and audit every delivery status."
      onNavigate={onNavigate}
      headerAction={
        <Button
          size="sm"
          variant="secondary"
          loading={syncing}
          onClick={() => void onSyncSchedule()}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Sync Reminder Schedule
        </Button>
      }
    >
      <div className="space-y-8">
        {/* Summary strip */}
        <section
          aria-label="Notification summary"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Email Channel (Resend)</p>
            <p className="mt-2 font-display text-lg font-bold text-slate-900">
              {activePrefs.emailEnabled ? 'Enabled' : 'Paused'}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {providerStatus.resendConfigured
                ? 'Provider secret active'
                : 'Backend key not configured'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">SMS Channel (MSG91)</p>
            <p className="mt-2 font-display text-lg font-bold text-slate-900">
              {activePrefs.smsEnabled ? 'Enabled' : 'Paused'}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {providerStatus.msg91Configured
                ? 'Provider key active'
                : 'Backend key not configured'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Scheduled Reminders</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {scheduledDeadlineCount + scheduledExpiryCount}
            </p>
            <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
              {scheduledDeadlineCount} deadline · {scheduledExpiryCount} vault expiry
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Delivery History</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {logs.length}
            </p>
            <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
              {deliveredOrAcceptedCount} confirmed by provider
            </p>
          </div>
        </section>

        {/* Honest provider readiness disclosure */}
        {(!providerStatus.resendConfigured || !providerStatus.msg91Configured) && (
          <PhaseNotice
            tone="warning"
            title="Provider credentials required for live delivery"
            body={providerStatus.setupNotes.join(' ')}
          />
        )}

        {/* Preferences Section */}
        <section
          aria-labelledby="prefs-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-6"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
            <div>
              <h2
                id="prefs-heading"
                className="font-display text-lg font-bold text-slate-900"
              >
                Notification Preferences &amp; Consent
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Alerts are sent only when student consent is granted and the corresponding
                channel and alert type are enabled.
              </p>
            </div>
            <Button
              size="sm"
              loading={savingPrefs}
              onClick={() => void handleSavePrefs()}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save Preferences
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-500">Delivery Channels</p>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.emailEnabled}
                  onChange={(e) => updatePrefField('emailEnabled', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Mail className="h-4 w-4 text-blue-700" aria-hidden="true" />
                    Email Notifications (Resend)
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Target: {activePrefs.email || profile.personal.email || 'Add email in Profile'}
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.smsEnabled}
                  onChange={(e) => updatePrefField('smsEnabled', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <MessageSquare className="h-4 w-4 text-blue-700" aria-hidden="true" />
                    SMS Notifications (MSG91)
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Target: {activePrefs.mobile || profile.personal.mobile || 'Add 10-digit mobile in Profile'}
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.consentAccepted}
                  onChange={(e) => updatePrefField('consentAccepted', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">
                    Notification &amp; Privacy Consent Accepted
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Authorizes CommunityConnect to dispatch automated alerts on your selected channels.
                  </span>
                </div>
              </label>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-500">Alert Categories</p>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.scholarshipAlerts}
                  onChange={(e) => updatePrefField('scholarshipAlerts', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Scholarship Alerts
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Immediate alert when your profile qualifies for a newly matched scholarship.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.schemeAlerts}
                  onChange={(e) => updatePrefField('schemeAlerts', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Government Scheme Alerts
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Immediate alert when a central or state government scheme matches your eligibility.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.deadlineReminders}
                  onChange={(e) => updatePrefField('deadlineReminders', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Application Deadline Reminders (15 / 5 / 1 days before)
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Automated IST countdown alerts for actively tracked scholarships and schemes.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
                <input
                  type="checkbox"
                  checked={activePrefs.documentExpiryAlerts}
                  onChange={(e) => updatePrefField('documentExpiryAlerts', e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Document Expiry Alerts (30 / 15 / 7 days before)
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Renewal reminders for expiring certificates stored in your Document Vault.
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Live dispatch verification actions */}
          <div className="flex flex-col justify-between gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center">
            <p className="text-xs text-slate-600">
              Run a real backend dispatch test using configured secrets. Unconfigured providers
              record <span className="font-mono text-slate-800">skipped_unconfigured</span> honestly.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={testingChannel === 'email'}
                onClick={() => void handleTestSend('email')}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Test Email Dispatch
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={testingChannel === 'sms'}
                onClick={() => void handleTestSend('sms')}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Test SMS Dispatch
              </Button>
            </div>
          </div>

          {prefsFeedback && (
            <p className="text-xs font-medium text-emerald-700" role="status">
              {prefsFeedback}
            </p>
          )}
          {testNotice && (
            <p className="text-xs font-medium text-blue-800" role="status">
              {testNotice}
            </p>
          )}
          {prefsError && (
            <p className="text-xs font-medium text-red-700" role="alert">
              {prefsError}
            </p>
          )}
        </section>

        {/* Loading / Error wrapper for Scheduled Jobs & Logs */}
        {loading ? (
          <LoadingRows rows={3} />
        ) : loadError ? (
          <ErrorState
            title="Unable to load notification records"
            description={loadError}
            onRetry={onRetryLoad}
          />
        ) : (
          <>
            {/* Scheduled Jobs Queue */}
            <section
              aria-labelledby="jobs-heading"
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2
                    id="jobs-heading"
                    className="font-display text-lg font-bold text-slate-900"
                  >
                    Scheduled Notification Jobs
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Deduplicated reminder jobs generated for active tracked deadlines (15/5/1d)
                    and Document Vault expiry windows (30/15/7d).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      ['all', 'All'],
                      ['deadline', 'Deadlines'],
                      ['expiry', 'Doc Expiry'],
                      ['matches', 'Matches & Welcome'],
                      ['inactive', 'Cancelled / Skipped'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setJobSegment(key)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        jobSegment === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredJobs.length === 0 ? (
                <EmptyState
                  title="No notification jobs in this view"
                  description="Track a scholarship or scheme deadline, or upload a certificate with an expiry date to generate automated reminder schedules."
                  actionLabel="Open Tracked Opportunities"
                  onAction={() => onNavigate('/tracked')}
                />
              ) : (
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {filteredJobs.map((job) => (
                    <div
                      key={job.jobId}
                      className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-slate-900">{job.subject}</p>
                        <p className="text-xs text-slate-600">{job.bodyPreview}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{CATEGORY_LABELS[job.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="uppercase">{job.channel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{job.scheduledForIst}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Attempt {job.attemptCount}/{job.maxAttempts}
                          </span>
                        </div>
                        {(job.cancelReason || job.lastError) && (
                          <p className="text-xs text-slate-500">
                            {job.cancelReason || job.lastError}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0">
                        <StatusText
                          tone={getDeliveryStatusTone(job.status)}
                          label={getDeliveryStatusLabel(job.status)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Delivery History Log */}
            <section
              aria-labelledby="logs-heading"
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div>
                  <h2
                    id="logs-heading"
                    className="font-display text-lg font-bold text-slate-900"
                  >
                    Notification Delivery History
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Audit log of every notification attempt, provider response, and verified webhook status.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter logs by category"
                    value={logCategoryFilter}
                    onChange={(e) => setLogCategoryFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                  >
                    <option value="all">All Categories</option>
                    <option value="welcome">Welcome Email</option>
                    <option value="new_matching_scholarship">Matching Scholarship</option>
                    <option value="new_matching_scheme">Matching Scheme</option>
                    <option value="deadline_reminder">Deadline Reminder</option>
                    <option value="document_expiry">Document Expiry</option>
                  </select>

                  <select
                    aria-label="Filter logs by channel"
                    value={logChannelFilter}
                    onChange={(e) => setLogChannelFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                  >
                    <option value="all">All Channels</option>
                    <option value="email">Email (Resend)</option>
                    <option value="sms">SMS (MSG91)</option>
                  </select>

                  <select
                    aria-label="Filter logs by status"
                    value={logStatusFilter}
                    onChange={(e) => setLogStatusFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                  >
                    <option value="all">All Statuses</option>
                    <option value="delivered">Delivered</option>
                    <option value="sent_to_provider">Accepted by Provider</option>
                    <option value="retrying">Retrying</option>
                    <option value="failed">Failed</option>
                    <option value="skipped_unconfigured">Skipped (Unconfigured)</option>
                    <option value="blocked_by_preference">Blocked by Preference</option>
                  </select>
                </div>
              </div>

              {filteredLogs.length === 0 ? (
                <EmptyState
                  title="No notification delivery logs yet"
                  description="Sync your reminder schedule or dispatch a verification check to see honest provider delivery status logs here."
                  actionLabel="Check Matching Opportunities"
                  onAction={() => onNavigate('/eligibility')}
                />
              ) : (
                <div className="overflow-x-auto border-t border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-3 pr-4 font-semibold">Timestamp (IST)</th>
                        <th className="py-3 pr-4 font-semibold">Notification</th>
                        <th className="py-3 pr-4 font-semibold">Channel &amp; Provider</th>
                        <th className="py-3 pr-4 font-semibold">Delivery Status</th>
                        <th className="py-3 font-semibold">Provider Response</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredLogs.map((entry) => (
                        <tr key={entry.logId} className="align-top hover:bg-slate-50/70">
                          <td className="py-3.5 pr-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                            {entry.timestampIst}
                          </td>
                          <td className="py-3.5 pr-4 min-w-[220px]">
                            <p className="font-semibold text-slate-900">{entry.title}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {CATEGORY_LABELS[entry.category]} · {entry.recipientMasked}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-700 whitespace-nowrap">
                            <span className="uppercase font-medium">{entry.channel}</span>
                            <span className="text-slate-400"> · </span>
                            <span className="capitalize">
                              {entry.provider === 'none' ? 'No provider key' : entry.provider}
                            </span>
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <StatusText
                              tone={getDeliveryStatusTone(entry.deliveryStatus)}
                              label={getDeliveryStatusLabel(entry.deliveryStatus)}
                            />
                          </td>
                          <td className="py-3.5 text-xs text-slate-600 max-w-xs">
                            <p>{entry.providerResponseSummary}</p>
                            {entry.providerMessageId && (
                              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                ID: {entry.providerMessageId}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Bell className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
          <span>
            Cloud Scheduler runs hourly in Asia/Kolkata (IST). Deadlines trigger 15, 5, and 1
            day prior; Vault document expiries alert 30, 15, and 7 days prior.
          </span>
        </div>
      </div>
    </PortalLayout>
  );
}
