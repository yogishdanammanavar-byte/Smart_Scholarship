import {
  formatIndianDate,
  formatIstDateTime,
  getIstTodayIso,
} from './dateIst';
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationJob,
  NotificationLog,
  NotificationProviderConfigStatus,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  UserNotificationPreferences,
  VaultDocument,
} from '../types';

export const DEADLINE_REMINDER_OFFSETS_DAYS = [15, 5, 1] as const;
export const DOCUMENT_EXPIRY_OFFSETS_DAYS = [30, 15, 7] as const;
export const RETRY_BACKOFF_MINUTES = [5, 30, 120] as const;
export const DEFAULT_MAX_ATTEMPTS = 3;

const TERMINAL_APPLICATION_STATUSES = new Set([
  'Applied',
  'Under Review',
  'Approved',
  'Rejected',
  'Withdrawn',
]);

export function createDefaultNotificationPreferences(
  uid = '',
  email = '',
  mobile = '',
  consentAccepted = false
): UserNotificationPreferences {
  return {
    uid,
    emailEnabled: true,
    smsEnabled: false,
    scholarshipAlerts: true,
    schemeAlerts: true,
    deadlineReminders: true,
    documentExpiryAlerts: true,
    consentAccepted,
    email: email.trim().slice(0, 180),
    mobile: mobile.trim().slice(0, 20),
    updatedAtIst: formatIstDateTime(),
  };
}

/**
 * Produces a Firestore-safe document ID matching ^[a-zA-Z0-9_-]{1,128}$ from a deterministic dedupeKey.
 */
export function buildSafeJobIdFromDedupeKey(dedupeKey: string): string {
  const cleaned = dedupeKey
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  let hash = 2166136261;
  for (let i = 0; i < dedupeKey.length; i += 1) {
    hash ^= dedupeKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(16).padStart(8, '0');
  const prefix = cleaned.slice(0, 108) || 'job';
  return `${prefix}_${suffix}`.slice(0, 124);
}

export function subtractDaysFromIsoDate(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const target = new Date(`${isoDate}T00:00:00+05:30`);
  if (Number.isNaN(target.getTime())) return '';
  const shifted = new Date(target.getTime() - days * 86400000);
  return getIstTodayIso(shifted);
}

export function addMinutesToIsoTimestamp(
  baseIso: string,
  minutes: number
): string {
  const parsed = new Date(baseIso);
  const startMs = Number.isNaN(parsed.getTime()) ? Date.now() : parsed.getTime();
  return new Date(startMs + minutes * 60000).toISOString();
}

export function computeNextRetryDelayMinutes(attemptCount: number): number {
  const idx = Math.max(0, Math.min(attemptCount - 1, RETRY_BACKOFF_MINUTES.length - 1));
  return RETRY_BACKOFF_MINUTES[idx];
}

export function maskRecipientForLog(
  channel: NotificationChannel,
  recipient: string
): string {
  const clean = recipient.trim();
  if (!clean) return 'Not provided';
  if (channel === 'email') {
    const [local, domain] = clean.split('@');
    if (!domain) return '***';
    const prefix = local.slice(0, 2);
    return `${prefix}***@${domain}`;
  }
  const digits = clean.replace(/\s+/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function isCategoryEnabledByPreferences(
  category: NotificationCategory,
  prefs: UserNotificationPreferences
): boolean {
  if (!prefs.consentAccepted) return false;
  switch (category) {
    case 'welcome':
      return prefs.emailEnabled;
    case 'new_matching_scholarship':
      return prefs.scholarshipAlerts;
    case 'new_matching_scheme':
      return prefs.schemeAlerts;
    case 'deadline_reminder':
      return prefs.deadlineReminders;
    case 'document_expiry':
      return prefs.documentExpiryAlerts;
    default:
      return false;
  }
}

export function isChannelAllowedForStudent(
  channel: NotificationChannel,
  category: NotificationCategory,
  prefs: UserNotificationPreferences,
  recipient: string
): { allowed: boolean; reason: string } {
  if (!prefs.consentAccepted) {
    return {
      allowed: false,
      reason: 'Student terms & privacy consent is not accepted.',
    };
  }
  if (!isCategoryEnabledByPreferences(category, prefs)) {
    return {
      allowed: false,
      reason: `Category "${category}" is disabled in student notification preferences.`,
    };
  }
  if (channel === 'email') {
    if (!prefs.emailEnabled) {
      return {
        allowed: false,
        reason: 'Email notifications are disabled by student preference.',
      };
    }
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) {
      return {
        allowed: false,
        reason: 'Valid student email address is unavailable.',
      };
    }
    return { allowed: true, reason: '' };
  }

  if (!prefs.smsEnabled) {
    return {
      allowed: false,
      reason: 'SMS notifications are disabled by student preference.',
    };
  }
  const digits = recipient.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return {
      allowed: false,
      reason: 'Valid mobile number (10–15 digits) is unavailable for SMS.',
    };
  }
  return { allowed: true, reason: '' };
}

export function normalizeIndianE164Mobile(rawMobile: string): string {
  const digits = rawMobile.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits;
}

export interface EmailMessagePayload {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  tags: Array<{ name: string; value: string }>;
}

export function buildResendEmailPayload(params: {
  fromEmail: string;
  toEmail: string;
  subject: string;
  studentName: string;
  category: NotificationCategory;
  headline: string;
  bodyLines: string[];
  actionLabel?: string;
  actionUrl?: string;
}): EmailMessagePayload {
  const greetingName = params.studentName.trim() || 'Student';
  const safeHtmlLines = params.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 10px;color:#334155;font-size:14px;line-height:1.55;">${escapeHtml(line)}</p>`
    )
    .join('');

  const ctaHtml =
    params.actionUrl && params.actionLabel
      ? `<p style="margin:18px 0 0;"><a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px;">${escapeHtml(params.actionLabel)}</a></p>`
      : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#1d4ed8;letter-spacing:0.04em;">COMMUNITYCONNECT</p>
      <h1 style="margin:0 0 14px;font-size:20px;color:#0f172a;">${escapeHtml(params.headline)}</h1>
      <p style="margin:0 0 12px;color:#334155;font-size:14px;">Hello ${escapeHtml(greetingName)},</p>
      ${safeHtmlLines}
      ${ctaHtml}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
      <p style="margin:0;color:#64748b;font-size:12px;">Preliminary eligibility &amp; deadline reminder service. Manage alerts anytime inside your CommunityConnect Notification Centre.</p>
    </div>
  </body>
</html>`;

  const text = [
    `CommunityConnect — ${params.headline}`,
    '',
    `Hello ${greetingName},`,
    '',
    ...params.bodyLines,
    params.actionUrl ? `\n${params.actionLabel || 'Open'}: ${params.actionUrl}` : '',
    '\nManage notification preferences inside CommunityConnect.',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    from: params.fromEmail,
    to: [params.toEmail.trim()],
    subject: params.subject.slice(0, 180),
    text,
    html,
    tags: [{ name: 'category', value: params.category }],
  };
}

export interface Msg91FlowPayload {
  template_id: string;
  sender?: string;
  short_url: '0' | '1';
  recipients: Array<{
    mobiles: string;
    student_name: string;
    category: string;
    title: string;
    due_date: string;
    message: string;
  }>;
}

export function buildMsg91SmsPayload(params: {
  templateId: string;
  senderId?: string;
  mobile: string;
  studentName: string;
  category: NotificationCategory;
  title: string;
  dueDate: string;
  summary: string;
}): Msg91FlowPayload {
  return {
    template_id: params.templateId,
    ...(params.senderId ? { sender: params.senderId } : {}),
    short_url: '0',
    recipients: [
      {
        mobiles: normalizeIndianE164Mobile(params.mobile),
        student_name: (params.studentName || 'Student').slice(0, 40),
        category: params.category,
        title: params.title.slice(0, 60),
        due_date: params.dueDate.slice(0, 24),
        message: params.summary.slice(0, 140),
      },
    ],
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SyncNotificationPlanResult {
  jobsToUpsert: NotificationJob[];
  obsoleteJobIds: string[];
  summary: {
    activeScheduledCount: number;
    cancelledCount: number;
    skippedPreferenceCount: number;
    deadlineJobCount: number;
    documentExpiryJobCount: number;
    recommendationJobCount: number;
  };
}

/**
 * Deterministically plans Phase 8 notification jobs (15/5/1 deadline reminders,
 * 30/15/7 document expiry alerts, and strong recommendation alerts),
 * prevents duplicates via dedupeKey, respects student consent & preferences,
 * and marks obsolete reminders cancelled when items are removed/submitted/version-bumped.
 */
export function buildStudentNotificationPlan(params: {
  uid: string;
  profile: StudentProfileDoc;
  preferences: UserNotificationPreferences;
  tracked: TrackedOpportunity[];
  documents: VaultDocument[];
  recommendations: RecommendationRecord[];
  existingJobs: NotificationJob[];
  referenceIstIso?: string;
}): SyncNotificationPlanResult {
  const {
    uid,
    profile,
    preferences,
    tracked,
    documents,
    recommendations,
    existingJobs,
    referenceIstIso = getIstTodayIso(),
  } = params;

  const existingById = new Map(existingJobs.map((j) => [j.jobId, j]));
  const existingByDedupe = new Map(existingJobs.map((j) => [j.dedupeKey, j]));
  const desiredJobsMap = new Map<string, NotificationJob>();

  const targetEmail = (preferences.email || profile.personal.email || '').trim();
  const targetMobile = (preferences.mobile || profile.personal.mobile || '').trim();
  const studentName = profile.personal.fullName.trim() || 'Student';

  const channels: NotificationChannel[] = ['email', 'sms'];
  const nowIst = formatIstDateTime();

  let deadlineJobCount = 0;
  let documentExpiryJobCount = 0;
  let recommendationJobCount = 0;
  let skippedPreferenceCount = 0;

  const addCandidateJob = (input: {
    dedupeKey: string;
    category: NotificationCategory;
    channel: NotificationChannel;
    subject: string;
    bodyPreview: string;
    templateParams: Record<string, string>;
    scheduledForIso: string;
    opportunityId?: string;
    documentId?: string;
    offsetDays?: number;
  }) => {
    const jobId = buildSafeJobIdFromDedupeKey(input.dedupeKey);
    const existing = existingByDedupe.get(input.dedupeKey) ?? existingById.get(jobId);

    // Do not resurrect jobs that already delivered, sent, failed permanently, or were manually cancelled
    if (
      existing &&
      (existing.status === 'delivered' ||
        existing.status === 'sent_to_provider' ||
        existing.status === 'queued' ||
        existing.status === 'retrying')
    ) {
      desiredJobsMap.set(existing.jobId, existing);
      return;
    }

    const recipient = input.channel === 'email' ? targetEmail : targetMobile;
    const gate = isChannelAllowedForStudent(
      input.channel,
      input.category,
      preferences,
      recipient
    );

    if (!gate.allowed) {
      skippedPreferenceCount += 1;
      // Only materialize explicit blocked job if an earlier active scheduled job existed and now must be paused/blocked
      if (existing && existing.status === 'scheduled') {
        desiredJobsMap.set(existing.jobId, {
          ...existing,
          status: 'blocked_by_preference',
          cancelReason: gate.reason,
          updatedAtIst: nowIst,
        });
      }
      return;
    }

    if (input.category === 'deadline_reminder') deadlineJobCount += 1;
    if (input.category === 'document_expiry') documentExpiryJobCount += 1;
    if (
      input.category === 'new_matching_scholarship' ||
      input.category === 'new_matching_scheme'
    ) {
      recommendationJobCount += 1;
    }

    desiredJobsMap.set(jobId, {
      jobId,
      ownerUid: uid,
      dedupeKey: input.dedupeKey,
      category: input.category,
      channel: input.channel,
      recipient: recipient.slice(0, 180),
      subject: input.subject.slice(0, 180),
      bodyPreview: input.bodyPreview.slice(0, 480),
      templateParams: input.templateParams,
      opportunityId: input.opportunityId ?? '',
      documentId: input.documentId ?? '',
      offsetDays: input.offsetDays ?? 0,
      scheduledForIso: input.scheduledForIso,
      scheduledForIst: `${formatIndianDate(input.scheduledForIso)} · 09:00 AM IST`,
      status: existing?.status === 'failed' ? 'retrying' : 'scheduled',
      attemptCount: existing?.attemptCount ?? 0,
      maxAttempts: existing?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      nextRetryAtIso: existing?.nextRetryAtIso ?? '',
      lastError: existing?.lastError ?? '',
      providerMessageId: existing?.providerMessageId ?? '',
      cancelReason: '',
      createdAtIst: existing?.createdAtIst ?? nowIst,
      updatedAtIst: nowIst,
    });
  };

  // 1. Tracked Opportunity Deadline Reminders (15, 5, 1 days before closingDate)
  for (const item of tracked) {
    const isActive =
      item.trackingState === 'active' &&
      !TERMINAL_APPLICATION_STATUSES.has(item.applicationStatus) &&
      item.reminderStatus !== 'cancelled' &&
      item.reminderStatus !== 'paused' &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.closingDate);

    if (!isActive || item.closingDate < referenceIstIso) continue;

    const version = item.deadlineVersion || 1;
    for (const offset of DEADLINE_REMINDER_OFFSETS_DAYS) {
      const triggerIso = subtractDaysFromIsoDate(item.closingDate, offset);
      if (!triggerIso || triggerIso < referenceIstIso) continue;

      for (const channel of channels) {
        const dedupeKey = `deadline:${uid}:${item.opportunityId}:v${version}:${offset}d:${channel}`;
        addCandidateJob({
          dedupeKey,
          category: 'deadline_reminder',
          channel,
          subject: `Reminder (${offset}d left): ${item.title}`,
          bodyPreview: `${item.title} (${item.provider}) closes on ${formatIndianDate(item.closingDate)} (${offset} day${offset === 1 ? '' : 's'} remaining).`,
          templateParams: {
            studentName,
            title: item.title,
            dueDate: item.closingDate,
            offsetDays: String(offset),
          },
          scheduledForIso: triggerIso,
          opportunityId: item.opportunityId,
          offsetDays: offset,
        });
      }
    }
  }

  // 2. Document Vault Expiry Alerts (30, 15, 7 days before expiryDate)
  const latestDocs = documents.filter(
    (doc) =>
      doc.isLatestVersion &&
      /^\d{4}-\d{2}-\d{2}$/.test(doc.expiryDate) &&
      doc.expiryDate >= referenceIstIso
  );
  for (const docItem of latestDocs) {
    for (const offset of DOCUMENT_EXPIRY_OFFSETS_DAYS) {
      const triggerIso = subtractDaysFromIsoDate(docItem.expiryDate, offset);
      if (!triggerIso || triggerIso < referenceIstIso) continue;

      for (const channel of channels) {
        const dedupeKey = `docexp:${uid}:${docItem.documentId}:${docItem.expiryDate}:${offset}d:${channel}`;
        addCandidateJob({
          dedupeKey,
          category: 'document_expiry',
          channel,
          subject: `Document expiring in ${offset} days: ${docItem.documentName}`,
          bodyPreview: `Your ${docItem.documentType} ("${docItem.documentName}") expires on ${formatIndianDate(docItem.expiryDate)}. Renew and upload the updated file to your Document Vault.`,
          templateParams: {
            studentName,
            title: docItem.documentName,
            dueDate: docItem.expiryDate,
            offsetDays: String(offset),
          },
          scheduledForIso: triggerIso,
          documentId: docItem.documentId,
          offsetDays: offset,
        });
      }
    }
  }

  // 3. New Matching Scholarship / Government Scheme Alerts
  const readyMatches = recommendations.filter(
    (rec) =>
      !rec.dismissed &&
      rec.recommendationCategory === 'STRONG POTENTIAL MATCH' &&
      rec.notificationReady
  );
  for (const rec of readyMatches) {
    const category: NotificationCategory =
      rec.opportunityType === 'scheme'
        ? 'new_matching_scheme'
        : 'new_matching_scholarship';

    for (const channel of channels) {
      const dedupeKey = `match:${rec.dedupeKey}:${channel}`;
      addCandidateJob({
        dedupeKey,
        category,
        channel,
        subject: `New matching ${rec.opportunityType === 'scheme' ? 'government scheme' : 'scholarship'}: ${rec.opportunityTitle}`,
        bodyPreview: `You match key requirements for ${rec.opportunityTitle} (${rec.provider}). Closing date: ${formatIndianDate(rec.closingDate)}.`,
        templateParams: {
          studentName,
          title: rec.opportunityTitle,
          dueDate: rec.closingDate || 'Rolling',
        },
        scheduledForIso: referenceIstIso,
        opportunityId: rec.opportunityId,
      });
    }
  }

  // 4. Cancel obsolete scheduled jobs no longer present in active tracked / vault / recommendation plans
  const obsoleteJobIds: string[] = [];
  const jobsToUpsert: NotificationJob[] = [...desiredJobsMap.values()];

  for (const existing of existingJobs) {
    const isManagedScheduleCategory =
      existing.category === 'deadline_reminder' ||
      existing.category === 'document_expiry';
    if (!isManagedScheduleCategory) continue;

    const stillDesired = desiredJobsMap.has(existing.jobId);
    const isStillPending =
      existing.status === 'scheduled' || existing.status === 'retrying';

    if (!stillDesired && isStillPending) {
      obsoleteJobIds.push(existing.jobId);
      jobsToUpsert.push({
        ...existing,
        status: 'cancelled',
        cancelReason:
          existing.category === 'deadline_reminder'
            ? 'Tracked opportunity was removed, submitted, paused, or deadline version changed.'
            : 'Document version replaced or expiry date removed.',
        updatedAtIst: nowIst,
      });
    }
  }

  return {
    jobsToUpsert,
    obsoleteJobIds,
    summary: {
      activeScheduledCount: jobsToUpsert.filter(
        (j) => j.status === 'scheduled' || j.status === 'retrying'
      ).length,
      cancelledCount: obsoleteJobIds.length,
      skippedPreferenceCount,
      deadlineJobCount,
      documentExpiryJobCount,
      recommendationJobCount,
    },
  };
}

export function buildWelcomeNotificationJob(params: {
  uid: string;
  profile: StudentProfileDoc;
  preferences: UserNotificationPreferences;
  referenceIstIso?: string;
}): NotificationJob | null {
  const { uid, profile, preferences, referenceIstIso = getIstTodayIso() } = params;
  const recipient = (preferences.email || profile.personal.email || '').trim();
  const gate = isChannelAllowedForStudent('email', 'welcome', preferences, recipient);
  if (!gate.allowed) return null;

  const dedupeKey = `welcome:${uid}:email`;
  const jobId = buildSafeJobIdFromDedupeKey(dedupeKey);
  const nowIst = formatIstDateTime();

  return {
    jobId,
    ownerUid: uid,
    dedupeKey,
    category: 'welcome',
    channel: 'email',
    recipient,
    subject: 'Welcome to CommunityConnect — Your Profile & Vault Are Ready',
    bodyPreview: `Welcome ${profile.personal.fullName || 'Student'}. Complete your onboarding profile and Document Vault so eligible scholarships and government schemes match automatically.`,
    templateParams: {
      studentName: profile.personal.fullName || 'Student',
      title: 'CommunityConnect Account Verified',
      dueDate: referenceIstIso,
    },
    opportunityId: '',
    documentId: '',
    offsetDays: 0,
    scheduledForIso: referenceIstIso,
    scheduledForIst: `${formatIndianDate(referenceIstIso)} · Immediate`,
    status: 'scheduled',
    attemptCount: 0,
    maxAttempts: DEFAULT_MAX_ATTEMPTS,
    nextRetryAtIso: '',
    lastError: '',
    providerMessageId: '',
    cancelReason: '',
    createdAtIst: nowIst,
    updatedAtIst: nowIst,
  };
}

export function applyDispatchFailureWithRetry(
  job: NotificationJob,
  errorMessage: string,
  nowIso: string = new Date().toISOString()
): NotificationJob {
  const nextAttempts = (job.attemptCount || 0) + 1;
  const maxAttempts = job.maxAttempts || DEFAULT_MAX_ATTEMPTS;
  const exhausted = nextAttempts >= maxAttempts;
  const retryDelay = computeNextRetryDelayMinutes(nextAttempts);

  return {
    ...job,
    attemptCount: nextAttempts,
    maxAttempts,
    status: exhausted ? 'failed' : 'retrying',
    nextRetryAtIso: exhausted ? '' : addMinutesToIsoTimestamp(nowIso, retryDelay),
    lastError: errorMessage.slice(0, 300),
    updatedAtIst: formatIstDateTime(),
  };
}

export function buildNotificationLogFromOutcome(params: {
  job: NotificationJob;
  deliveryStatus: NotificationDeliveryStatus;
  provider: 'resend' | 'msg91' | 'none';
  providerMessageId?: string;
  providerResponseSummary: string;
  webhookVerified?: boolean;
}): NotificationLog {
  const {
    job,
    deliveryStatus,
    provider,
    providerMessageId = '',
    providerResponseSummary,
    webhookVerified = false,
  } = params;
  const timestampIst = formatIstDateTime();
  const logId = buildSafeJobIdFromDedupeKey(
    `log:${job.jobId}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`
  );

  return {
    logId,
    jobId: job.jobId,
    ownerUid: job.ownerUid,
    dedupeKey: job.dedupeKey,
    category: job.category,
    channel: job.channel,
    provider,
    recipientMasked: maskRecipientForLog(job.channel, job.recipient),
    title: job.subject.slice(0, 180),
    messageSummary: job.bodyPreview.slice(0, 480),
    deliveryStatus,
    providerMessageId: providerMessageId.slice(0, 140),
    providerResponseSummary: providerResponseSummary.slice(0, 320),
    webhookVerified,
    timestampIst,
  };
}

export function getDefaultProviderConfigStatus(): NotificationProviderConfigStatus {
  return {
    resendConfigured: false,
    msg91Configured: false,
    resendWebhookConfigured: false,
    msg91WebhookConfigured: false,
    checkedAtIst: formatIstDateTime(),
    setupNotes: [
      'Checking backend notification provider environment configuration...',
    ],
  };
}
