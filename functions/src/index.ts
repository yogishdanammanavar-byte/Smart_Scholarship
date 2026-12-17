import { createHmac, timingSafeEqual } from 'node:crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { sendEmailViaResend } from './providers/resendClient.js';
import { sendSmsViaMsg91 } from './providers/msg91Client.js';

const FIRESTORE_DATABASE_ID =
  'ai-studio-communityconnect-4747e013-bb52-41d0-904f-c46c31bcec70';
const IST_TZ = 'Asia/Kolkata';

const RESEND_API_KEY = defineSecret('RESEND_API_KEY');
const RESEND_FROM_EMAIL = defineSecret('RESEND_FROM_EMAIL');
const RESEND_WEBHOOK_SECRET = defineSecret('RESEND_WEBHOOK_SECRET');
const MSG91_AUTH_KEY = defineSecret('MSG91_AUTH_KEY');
const MSG91_SENDER_ID = defineSecret('MSG91_SENDER_ID');
const MSG91_TEMPLATE_ID = defineSecret('MSG91_TEMPLATE_ID');
const MSG91_WEBHOOK_SECRET = defineSecret('MSG91_WEBHOOK_SECRET');

const app = getApps().length > 0 ? getApps()[0] : initializeApp();
const db = getFirestore(app, FIRESTORE_DATABASE_ID);

const DEADLINE_OFFSETS = [15, 5, 1];
const DOC_EXPIRY_OFFSETS = [30, 15, 7];
const RETRY_MINUTES = [5, 30, 120];
const TERMINAL_STATUSES = new Set([
  'Applied',
  'Under Review',
  'Approved',
  'Rejected',
  'Withdrawn',
]);

function getIstTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function formatIstNow(now = new Date()): string {
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now)} IST`;
}

function subtractDaysIso(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const target = new Date(`${isoDate}T00:00:00+05:30`);
  if (Number.isNaN(target.getTime())) return '';
  return getIstTodayIso(new Date(target.getTime() - days * 86400000));
}

function safeDocId(dedupeKey: string): string {
  const cleaned = dedupeKey.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  let hash = 2166136261;
  for (let i = 0; i < dedupeKey.length; i += 1) {
    hash ^= dedupeKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(16).padStart(8, '0');
  return `${(cleaned || 'job').slice(0, 108)}_${suffix}`.slice(0, 124);
}

function maskRecipient(channel: 'email' | 'sms', recipient: string): string {
  if (!recipient) return 'Not provided';
  if (channel === 'email') {
    const [local, domain] = recipient.split('@');
    return domain ? `${local.slice(0, 2)}***@${domain}` : '***';
  }
  const digits = recipient.replace(/\D/g, '');
  return digits.length <= 4 ? '****' : `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

interface PreferenceSnapshot {
  emailEnabled: boolean;
  smsEnabled: boolean;
  scholarshipAlerts: boolean;
  schemeAlerts: boolean;
  deadlineReminders: boolean;
  documentExpiryAlerts: boolean;
  consentAccepted: boolean;
  email: string;
  mobile: string;
}

async function getStudentPrefsAndProfile(uid: string): Promise<{
  prefs: PreferenceSnapshot;
  studentName: string;
}> {
  const [prefSnap, profileSnap] = await Promise.all([
    db.doc(`userNotificationPreferences/${uid}`).get(),
    db.doc(`studentProfiles/${uid}`).get(),
  ]);

  const profileData = profileSnap.exists ? (profileSnap.data() as Record<string, unknown>) : {};
  const personal = (profileData.personal as Record<string, string> | undefined) ?? {};
  const consent = (profileData.consent as Record<string, boolean> | undefined) ?? {};
  const prefData = prefSnap.exists ? (prefSnap.data() as Record<string, unknown>) : {};

  return {
    studentName: personal.fullName || 'Student',
    prefs: {
      emailEnabled: prefData.emailEnabled !== false,
      smsEnabled: prefData.smsEnabled === true,
      scholarshipAlerts: prefData.scholarshipAlerts !== false,
      schemeAlerts: prefData.schemeAlerts !== false,
      deadlineReminders: prefData.deadlineReminders !== false,
      documentExpiryAlerts: prefData.documentExpiryAlerts !== false,
      consentAccepted:
        prefData.consentAccepted !== undefined
          ? Boolean(prefData.consentAccepted)
          : Boolean(consent.termsAccepted && consent.privacyAccepted),
      email: String(prefData.email || personal.email || ''),
      mobile: String(prefData.mobile || personal.mobile || ''),
    },
  };
}

function isJobAllowed(
  category: string,
  channel: 'email' | 'sms',
  prefs: PreferenceSnapshot,
  recipient: string
): { allowed: boolean; reason: string } {
  if (!prefs.consentAccepted) {
    return { allowed: false, reason: 'Student consent not accepted.' };
  }
  if (category === 'new_matching_scholarship' && !prefs.scholarshipAlerts) {
    return { allowed: false, reason: 'Scholarship alerts disabled.' };
  }
  if (category === 'new_matching_scheme' && !prefs.schemeAlerts) {
    return { allowed: false, reason: 'Scheme alerts disabled.' };
  }
  if (category === 'deadline_reminder' && !prefs.deadlineReminders) {
    return { allowed: false, reason: 'Deadline reminders disabled.' };
  }
  if (category === 'document_expiry' && !prefs.documentExpiryAlerts) {
    return { allowed: false, reason: 'Document expiry alerts disabled.' };
  }
  if (channel === 'email') {
    if (!prefs.emailEnabled || !recipient.includes('@')) {
      return { allowed: false, reason: 'Email channel disabled or address missing.' };
    }
    return { allowed: true, reason: '' };
  }
  if (!prefs.smsEnabled || recipient.replace(/\D/g, '').length < 10) {
    return { allowed: false, reason: 'SMS channel disabled or mobile missing.' };
  }
  return { allowed: true, reason: '' };
}

async function dispatchJob(jobRef: FirebaseFirestore.DocumentReference, jobData: Record<string, unknown>) {
  const uid = String(jobData.ownerUid || '');
  const category = String(jobData.category || 'deadline_reminder');
  const channel = jobData.channel === 'sms' ? 'sms' : 'email';
  const recipient = String(jobData.recipient || '');
  const subject = String(jobData.subject || 'CommunityConnect Notification');
  const bodyPreview = String(jobData.bodyPreview || '');
  const dedupeKey = String(jobData.dedupeKey || jobRef.id);
  const templateParams = (jobData.templateParams as Record<string, string> | undefined) ?? {};

  const { prefs, studentName } = await getStudentPrefsAndProfile(uid);
  const gate = isJobAllowed(category, channel, prefs, recipient);
  const nowIst = formatIstNow();

  if (!gate.allowed) {
    await jobRef.update({
      status: 'blocked_by_preference',
      cancelReason: gate.reason,
      updatedAtIst: nowIst,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return;
  }

  const outcome =
    channel === 'email'
      ? await sendEmailViaResend({
          apiKey: RESEND_API_KEY.value(),
          fromEmail: RESEND_FROM_EMAIL.value(),
          toEmail: recipient,
          subject,
          text: `Hello ${studentName},\n\n${bodyPreview}`,
          html: `<p>Hello ${studentName},</p><p>${bodyPreview}</p>`,
          category,
        })
      : await sendSmsViaMsg91({
          authKey: MSG91_AUTH_KEY.value(),
          templateId: MSG91_TEMPLATE_ID.value(),
          senderId: MSG91_SENDER_ID.value(),
          mobile: recipient,
          studentName,
          category,
          title: templateParams.title || subject,
          dueDate: templateParams.dueDate || '',
          summary: bodyPreview,
        });

  const currentAttempts = Number(jobData.attemptCount || 0);
  const maxAttempts = Number(jobData.maxAttempts || 3);

  let nextStatus = outcome.status;
  let nextRetryAtIso = '';
  let nextAttempts = currentAttempts;

  if (outcome.status === 'failed') {
    nextAttempts = currentAttempts + 1;
    if (nextAttempts < maxAttempts) {
      nextStatus = 'retrying' as never;
      const delayMins = RETRY_MINUTES[Math.min(nextAttempts - 1, RETRY_MINUTES.length - 1)];
      nextRetryAtIso = new Date(Date.now() + delayMins * 60000).toISOString();
    }
  }

  await jobRef.update({
    status: nextStatus,
    attemptCount: nextAttempts,
    nextRetryAtIso,
    lastError: outcome.status === 'failed' ? outcome.summary.slice(0, 300) : '',
    providerMessageId: outcome.providerMessageId,
    updatedAtIst: nowIst,
    updatedAt: FieldValue.serverTimestamp(),
  });

  const logId = safeDocId(`log:${jobRef.id}:${Date.now()}`);
  await db.doc(`notificationLogs/${logId}`).set({
    logId,
    jobId: jobRef.id,
    ownerUid: uid,
    dedupeKey,
    category,
    channel,
    provider: outcome.provider,
    recipientMasked: maskRecipient(channel, recipient),
    title: subject.slice(0, 180),
    messageSummary: bodyPreview.slice(0, 480),
    deliveryStatus: nextStatus,
    providerMessageId: outcome.providerMessageId,
    providerResponseSummary: outcome.summary.slice(0, 320),
    webhookVerified: false,
    timestampIst: nowIst,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export const scheduledReminderDispatcher = onSchedule(
  {
    schedule: 'every 60 minutes',
    timeZone: IST_TZ,
    region: 'asia-south1',
    secrets: [
      RESEND_API_KEY,
      RESEND_FROM_EMAIL,
      MSG91_AUTH_KEY,
      MSG91_SENDER_ID,
      MSG91_TEMPLATE_ID,
    ],
  },
  async () => {
    const todayIst = getIstTodayIso();
    const nowIst = formatIstNow();

    // 1. Scan active student profiles to keep 15/5/1d deadline & 30/15/7d doc expiry jobs synced
    const profilesSnap = await db.collection('studentProfiles').limit(500).get();
    for (const profDoc of profilesSnap.docs) {
      const uid = profDoc.id;
      const { prefs, studentName } = await getStudentPrefsAndProfile(uid);
      const [trackedSnap, docsSnap, existingJobsSnap] = await Promise.all([
        db.collection(`studentProfiles/${uid}/trackedOpportunities`).get(),
        db.collection(`studentProfiles/${uid}/documents`).where('isLatestVersion', '==', true).get(),
        db.collection('notificationJobs').where('ownerUid', '==', uid).get(),
      ]);

      const activeDesiredKeys = new Set<string>();

      for (const tr of trackedSnap.docs) {
        const t = tr.data() as Record<string, unknown>;
        const closingDate = String(t.closingDate || '');
        const isActive =
          t.trackingState === 'active' &&
          !TERMINAL_STATUSES.has(String(t.applicationStatus || '')) &&
          t.reminderStatus !== 'cancelled' &&
          t.reminderStatus !== 'paused' &&
          closingDate >= todayIst;
        if (!isActive) continue;

        const ver = Number(t.deadlineVersion || 1);
        for (const offset of DEADLINE_OFFSETS) {
          const triggerIso = subtractDaysIso(closingDate, offset);
          if (!triggerIso || triggerIso < todayIst) continue;

          for (const channel of ['email', 'sms'] as const) {
            const recipient = channel === 'email' ? prefs.email : prefs.mobile;
            if (!isJobAllowed('deadline_reminder', channel, prefs, recipient).allowed) continue;

            const dedupeKey = `deadline:${uid}:${tr.id}:v${ver}:${offset}d:${channel}`;
            const jobId = safeDocId(dedupeKey);
            activeDesiredKeys.add(jobId);

            const jobRef = db.doc(`notificationJobs/${jobId}`);
            const existing = await jobRef.get();
            if (!existing.exists) {
              await jobRef.set({
                jobId,
                ownerUid: uid,
                dedupeKey,
                category: 'deadline_reminder',
                channel,
                recipient,
                subject: `Reminder (${offset}d left): ${String(t.title || 'Opportunity')}`.slice(0, 180),
                bodyPreview: `${String(t.title || 'Opportunity')} closes on ${closingDate} (${offset}d remaining).`.slice(0, 480),
                templateParams: { studentName, title: String(t.title || ''), dueDate: closingDate },
                opportunityId: tr.id,
                documentId: '',
                offsetDays: offset,
                scheduledForIso: triggerIso,
                scheduledForIst: `${triggerIso} · 09:00 AM IST`,
                status: 'scheduled',
                attemptCount: 0,
                maxAttempts: 3,
                nextRetryAtIso: '',
                lastError: '',
                providerMessageId: '',
                cancelReason: '',
                createdAtIst: nowIst,
                updatedAtIst: nowIst,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }
        }
      }

      for (const d of docsSnap.docs) {
        const docData = d.data() as Record<string, unknown>;
        const expiryDate = String(docData.expiryDate || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || expiryDate < todayIst) continue;

        for (const offset of DOC_EXPIRY_OFFSETS) {
          const triggerIso = subtractDaysIso(expiryDate, offset);
          if (!triggerIso || triggerIso < todayIst) continue;

          for (const channel of ['email', 'sms'] as const) {
            const recipient = channel === 'email' ? prefs.email : prefs.mobile;
            if (!isJobAllowed('document_expiry', channel, prefs, recipient).allowed) continue;

            const dedupeKey = `docexp:${uid}:${d.id}:${expiryDate}:${offset}d:${channel}`;
            const jobId = safeDocId(dedupeKey);
            activeDesiredKeys.add(jobId);

            const jobRef = db.doc(`notificationJobs/${jobId}`);
            const existing = await jobRef.get();
            if (!existing.exists) {
              await jobRef.set({
                jobId,
                ownerUid: uid,
                dedupeKey,
                category: 'document_expiry',
                channel,
                recipient,
                subject: `Document expiring in ${offset} days: ${String(docData.documentName || 'Certificate')}`.slice(0, 180),
                bodyPreview: `Your ${String(docData.documentType || 'document')} expires on ${expiryDate}. Upload a renewed certificate to Document Vault.`.slice(0, 480),
                templateParams: { studentName, title: String(docData.documentName || ''), dueDate: expiryDate },
                opportunityId: '',
                documentId: d.id,
                offsetDays: offset,
                scheduledForIso: triggerIso,
                scheduledForIst: `${triggerIso} · 09:00 AM IST`,
                status: 'scheduled',
                attemptCount: 0,
                maxAttempts: 3,
                nextRetryAtIso: '',
                lastError: '',
                providerMessageId: '',
                cancelReason: '',
                createdAtIst: nowIst,
                updatedAtIst: nowIst,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }
        }
      }

      // Cancel obsolete scheduled reminder/expiry jobs
      for (const existingJob of existingJobsSnap.docs) {
        const jData = existingJob.data() as Record<string, unknown>;
        const cat = String(jData.category || '');
        const status = String(jData.status || '');
        if (
          (cat === 'deadline_reminder' || cat === 'document_expiry') &&
          (status === 'scheduled' || status === 'retrying') &&
          !activeDesiredKeys.has(existingJob.id)
        ) {
          await existingJob.ref.update({
            status: 'cancelled',
            cancelReason: 'Obsolete reminder cancelled by automated scheduler.',
            updatedAtIst: nowIst,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }

    // 2. Dispatch due scheduled & retrying jobs
    const [dueScheduled, retryingJobs] = await Promise.all([
      db
        .collection('notificationJobs')
        .where('status', '==', 'scheduled')
        .where('scheduledForIso', '<=', todayIst)
        .limit(100)
        .get(),
      db.collection('notificationJobs').where('status', '==', 'retrying').limit(50).get(),
    ]);

    const nowIso = new Date().toISOString();
    for (const jobDoc of dueScheduled.docs) {
      await dispatchJob(jobDoc.ref, jobDoc.data() as Record<string, unknown>);
    }
    for (const jobDoc of retryingJobs.docs) {
      const data = jobDoc.data() as Record<string, unknown>;
      const nextRetry = String(data.nextRetryAtIso || '');
      if (!nextRetry || nextRetry <= nowIso) {
        await dispatchJob(jobDoc.ref, data);
      }
    }
  }
);

export const onStudentProfileCreated = onDocumentCreated(
  {
    document: 'studentProfiles/{userId}',
    database: FIRESTORE_DATABASE_ID,
    region: 'asia-south1',
    secrets: [RESEND_API_KEY, RESEND_FROM_EMAIL],
  },
  async (event) => {
    const uid = event.params.userId;
    const { prefs, studentName } = await getStudentPrefsAndProfile(uid);
    if (!isJobAllowed('welcome', 'email', prefs, prefs.email).allowed) return;

    const dedupeKey = `welcome:${uid}:email`;
    const jobId = safeDocId(dedupeKey);
    const jobRef = db.doc(`notificationJobs/${jobId}`);
    const existing = await jobRef.get();
    if (existing.exists) return;

    const todayIst = getIstTodayIso();
    const nowIst = formatIstNow();

    await jobRef.set({
      jobId,
      ownerUid: uid,
      dedupeKey,
      category: 'welcome',
      channel: 'email',
      recipient: prefs.email,
      subject: 'Welcome to CommunityConnect — Your Profile & Vault Are Ready',
      bodyPreview: `Hello ${studentName}, your CommunityConnect student profile has been created. Complete your Document Vault to receive automated matching scholarship and scheme alerts.`,
      templateParams: { studentName, title: 'Welcome to CommunityConnect', dueDate: todayIst },
      opportunityId: '',
      documentId: '',
      offsetDays: 0,
      scheduledForIso: todayIst,
      scheduledForIst: nowIst,
      status: 'scheduled',
      attemptCount: 0,
      maxAttempts: 3,
      nextRetryAtIso: '',
      lastError: '',
      providerMessageId: '',
      cancelReason: '',
      createdAtIst: nowIst,
      updatedAtIst: nowIst,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const createdSnap = await jobRef.get();
    if (createdSnap.exists) {
      await dispatchJob(jobRef, createdSnap.data() as Record<string, unknown>);
    }
  }
);

export const onRecommendationWritten = onDocumentWritten(
  {
    document: 'studentProfiles/{userId}/recommendations/{opportunityId}',
    database: FIRESTORE_DATABASE_ID,
    region: 'asia-south1',
    secrets: [
      RESEND_API_KEY,
      RESEND_FROM_EMAIL,
      MSG91_AUTH_KEY,
      MSG91_SENDER_ID,
      MSG91_TEMPLATE_ID,
    ],
  },
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    const rec = after.data() as Record<string, unknown>;
    if (
      rec.recommendationCategory !== 'STRONG POTENTIAL MATCH' ||
      rec.dismissed === true ||
      rec.notificationReady !== true
    ) {
      return;
    }

    const uid = event.params.userId;
    const category =
      rec.opportunityType === 'scheme'
        ? 'new_matching_scheme'
        : 'new_matching_scholarship';
    const { prefs, studentName } = await getStudentPrefsAndProfile(uid);
    const todayIst = getIstTodayIso();
    const nowIst = formatIstNow();

    for (const channel of ['email', 'sms'] as const) {
      const recipient = channel === 'email' ? prefs.email : prefs.mobile;
      if (!isJobAllowed(category, channel, prefs, recipient).allowed) continue;

      const dedupeKey = `match:${String(rec.dedupeKey || `${uid}:${event.params.opportunityId}`)}:${channel}`;
      const jobId = safeDocId(dedupeKey);
      const jobRef = db.doc(`notificationJobs/${jobId}`);
      const existing = await jobRef.get();
      if (existing.exists) continue;

      await jobRef.set({
        jobId,
        ownerUid: uid,
        dedupeKey,
        category,
        channel,
        recipient,
        subject: `New matching ${rec.opportunityType === 'scheme' ? 'government scheme' : 'scholarship'}: ${String(rec.opportunityTitle || '')}`.slice(0, 180),
        bodyPreview: `You match key criteria for ${String(rec.opportunityTitle || '')} (${String(rec.provider || '')}). Closing date: ${String(rec.closingDate || 'Rolling')}.`.slice(0, 480),
        templateParams: {
          studentName,
          title: String(rec.opportunityTitle || ''),
          dueDate: String(rec.closingDate || 'Rolling'),
        },
        opportunityId: event.params.opportunityId,
        documentId: '',
        offsetDays: 0,
        scheduledForIso: todayIst,
        scheduledForIst: nowIst,
        status: 'scheduled',
        attemptCount: 0,
        maxAttempts: 3,
        nextRetryAtIso: '',
        lastError: '',
        providerMessageId: '',
        cancelReason: '',
        createdAtIst: nowIst,
        updatedAtIst: nowIst,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const createdSnap = await jobRef.get();
      if (createdSnap.exists) {
        await dispatchJob(jobRef, createdSnap.data() as Record<string, unknown>);
      }
    }
  }
);

export const resendWebhook = onRequest(
  {
    region: 'asia-south1',
    secrets: [RESEND_WEBHOOK_SECRET],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const secret = RESEND_WEBHOOK_SECRET.value();
    const svixId = String(req.headers['svix-id'] || '');
    const svixTimestamp = String(req.headers['svix-timestamp'] || '');
    const svixSignature = String(req.headers['svix-signature'] || '');
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});

    if (!secret || !svixId || !svixTimestamp || !svixSignature) {
      res.status(401).json({ error: 'Missing webhook secret or Svix signature headers.' });
      return;
    }

    const ts = Number(svixTimestamp);
    if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
      res.status(401).json({ error: 'Webhook timestamp expired.' });
      return;
    }

    const key = secret.startsWith('whsec_')
      ? Buffer.from(secret.slice('whsec_'.length), 'base64')
      : Buffer.from(secret, 'utf8');
    const expected = createHmac('sha256', key)
      .update(`${svixId}.${svixTimestamp}.${rawBody}`, 'utf8')
      .digest('base64');

    const verified = svixSignature
      .split(/\s+/)
      .some((part) => {
        const [v, sig] = part.split(',', 2);
        return v === 'v1' && Boolean(sig) && safeCompare(sig, expected);
      });

    if (!verified) {
      res.status(401).json({ error: 'Invalid Resend Svix signature.' });
      return;
    }

    const event = (req.body || {}) as {
      type?: string;
      data?: { email_id?: string };
    };
    const emailId = event.data?.email_id || '';
    const nextStatus =
      event.type === 'email.delivered'
        ? 'delivered'
        : event.type === 'email.bounced' || event.type === 'email.complained'
          ? 'bounced'
          : event.type === 'email.delivery_delayed'
            ? 'retrying'
            : null;

    if (emailId && nextStatus) {
      const nowIst = formatIstNow();
      const [jobsSnap, logsSnap] = await Promise.all([
        db.collection('notificationJobs').where('providerMessageId', '==', emailId).limit(5).get(),
        db.collection('notificationLogs').where('providerMessageId', '==', emailId).limit(5).get(),
      ]);

      await Promise.all([
        ...jobsSnap.docs.map((d) =>
          d.ref.update({
            status: nextStatus,
            updatedAtIst: nowIst,
            updatedAt: FieldValue.serverTimestamp(),
          })
        ),
        ...logsSnap.docs.map((d) =>
          d.ref.update({
            deliveryStatus: nextStatus,
            webhookVerified: true,
            providerResponseSummary: `Resend webhook event verified (${event.type}).`,
            updatedAt: FieldValue.serverTimestamp(),
          })
        ),
      ]);
    }

    res.status(200).json({ ok: true, verified: true });
  }
);

export const msg91Webhook = onRequest(
  {
    region: 'asia-south1',
    secrets: [MSG91_WEBHOOK_SECRET],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const secret = MSG91_WEBHOOK_SECRET.value();
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
    const sigHeader = String(req.headers['x-msg91-signature'] || '').replace(/^sha256=/i, '');
    const tokenHeader = String(req.headers['x-msg91-token'] || '');

    let verified = false;
    if (secret && sigHeader) {
      const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
      verified = safeCompare(sigHeader.toLowerCase(), expected.toLowerCase());
    } else if (secret && tokenHeader) {
      verified = safeCompare(tokenHeader, secret);
    }

    if (!verified) {
      res.status(401).json({ error: 'Invalid MSG91 webhook verification.' });
      return;
    }

    const payload = (req.body || {}) as {
      request_id?: string;
      status?: string;
      description?: string;
    };
    const requestId = payload.request_id || '';
    const rawStatus = (payload.status || '').toUpperCase();
    const nextStatus =
      rawStatus === 'DELIVERED' || rawStatus === 'DELIVRD'
        ? 'delivered'
        : rawStatus === 'FAILED' || rawStatus === 'UNDELIV'
          ? 'failed'
          : null;

    if (requestId && nextStatus) {
      const nowIst = formatIstNow();
      const [jobsSnap, logsSnap] = await Promise.all([
        db.collection('notificationJobs').where('providerMessageId', '==', requestId).limit(5).get(),
        db.collection('notificationLogs').where('providerMessageId', '==', requestId).limit(5).get(),
      ]);

      await Promise.all([
        ...jobsSnap.docs.map((d) =>
          d.ref.update({
            status: nextStatus,
            updatedAtIst: nowIst,
            updatedAt: FieldValue.serverTimestamp(),
          })
        ),
        ...logsSnap.docs.map((d) =>
          d.ref.update({
            deliveryStatus: nextStatus,
            webhookVerified: true,
            providerResponseSummary: `MSG91 delivery report verified (${rawStatus}: ${payload.description || 'OK'}).`.slice(0, 320),
            updatedAt: FieldValue.serverTimestamp(),
          })
        ),
      ]);
    }

    res.status(200).json({ ok: true, verified: true });
  }
);

// ── Phase 9: Backend-Authorized RBAC Custom Claims & Admin Retries ──────────

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'yogishdanammanavar@gmail.com';
type AdminRole = 'student' | 'content_admin' | 'super_admin';

async function resolveCallerAdminRole(decoded: DecodedIdToken): Promise<AdminRole> {
  if (
    decoded.email_verified === true &&
    decoded.email?.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL
  ) {
    return 'super_admin';
  }
  const claimRole = decoded.role;
  if (claimRole === 'super_admin') return 'super_admin';
  if (claimRole === 'content_admin' || decoded.admin === true) return 'content_admin';

  const adminSnap = await db.doc(`admins/${decoded.uid}`).get();
  if (!adminSnap.exists) return 'student';
  const data = adminSnap.data() as { role?: AdminRole; status?: string };
  if (data.status === 'suspended') return 'student';
  return data.role === 'super_admin' ? 'super_admin' : 'content_admin';
}

export const assignAdminRole = onRequest(
  {
    region: 'asia-south1',
    cors: true,
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Firebase Bearer ID token is required.' });
      return;
    }

    let caller: DecodedIdToken;
    try {
      caller = await getAuth(app).verifyIdToken(authHeader.slice('Bearer '.length).trim(), true);
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
      return;
    }

    const callerRole = await resolveCallerAdminRole(caller);
    if (callerRole !== 'super_admin' || !caller.email_verified) {
      res.status(403).json({
        error: 'Only verified Super Administrators can assign or revoke administrator roles.',
      });
      return;
    }

    const body = (req.body || {}) as {
      targetEmail?: string;
      targetUid?: string;
      role?: AdminRole;
    };

    const nextRole = body.role;
    if (nextRole !== 'student' && nextRole !== 'content_admin' && nextRole !== 'super_admin') {
      res.status(400).json({ error: 'Role must be student, content_admin, or super_admin.' });
      return;
    }

    const targetEmailInput = (body.targetEmail || '').trim().toLowerCase();
    const targetUidInput = (body.targetUid || '').trim();
    if (!targetEmailInput && !targetUidInput) {
      res.status(400).json({ error: 'Provide either targetEmail or targetUid.' });
      return;
    }

    let targetUser;
    try {
      targetUser = targetUidInput
        ? await getAuth(app).getUser(targetUidInput)
        : await getAuth(app).getUserByEmail(targetEmailInput);
    } catch {
      res.status(404).json({ error: 'Target Firebase Authentication user not found.' });
      return;
    }

    if (
      targetUser.email?.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL &&
      nextRole !== 'super_admin'
    ) {
      res.status(400).json({
        error: 'The primary bootstrap Super Administrator role cannot be downgraded.',
      });
      return;
    }

    const claims =
      nextRole === 'student'
        ? { role: 'student', admin: false }
        : { role: nextRole, admin: true };

    await getAuth(app).setCustomUserClaims(targetUser.uid, claims);

    const nowIst = formatIstNow();
    const adminRef = db.doc(`admins/${targetUser.uid}`);
    if (nextRole === 'student') {
      await adminRef.delete().catch(() => undefined);
    } else {
      await adminRef.set({
        uid: targetUser.uid,
        email: targetUser.email || targetEmailInput,
        role: nextRole,
        status: 'active',
        assignedBy: caller.email || caller.uid,
        updatedAtIst: nowIst,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const auditId = safeDocId(`admin_role_${targetUser.uid}_${Date.now()}`);
    await db.doc(`adminAuditLogs/${auditId}`).set({
      logId: auditId,
      actorUid: caller.uid,
      actorEmail: caller.email || '',
      actorRole: callerRole,
      action: 'admin_role_updated',
      targetType: 'admin_role',
      targetId: targetUser.uid,
      targetLabel: targetUser.email || targetUser.uid,
      summary: `Assigned role "${nextRole}" via Firebase Custom Claims & /admins allowlist.`,
      timestampIst: nowIst,
      createdAt: FieldValue.serverTimestamp(),
    });

    res.status(200).json({
      ok: true,
      uid: targetUser.uid,
      email: targetUser.email || targetEmailInput,
      role: nextRole,
      claimsUpdated: true,
      updatedAtIst: nowIst,
    });
  }
);

export const retryFailedNotification = onRequest(
  {
    region: 'asia-south1',
    cors: true,
    secrets: [
      RESEND_API_KEY,
      RESEND_FROM_EMAIL,
      MSG91_AUTH_KEY,
      MSG91_SENDER_ID,
      MSG91_TEMPLATE_ID,
    ],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Firebase Bearer ID token is required.' });
      return;
    }

    let caller: DecodedIdToken;
    try {
      caller = await getAuth(app).verifyIdToken(authHeader.slice('Bearer '.length).trim(), true);
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
      return;
    }

    const callerRole = await resolveCallerAdminRole(caller);
    if (callerRole === 'student' || !caller.email_verified) {
      res.status(403).json({ error: 'Verified administrator access required to retry notifications.' });
      return;
    }

    const body = (req.body || {}) as { jobId?: string };
    const jobId = (body.jobId || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(jobId)) {
      res.status(400).json({ error: 'Valid jobId is required.' });
      return;
    }

    const jobRef = db.doc(`notificationJobs/${jobId}`);
    const snap = await jobRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Notification job not found.' });
      return;
    }

    const jobData = snap.data() as Record<string, unknown>;
    const status = String(jobData.status || '');
    if (status === 'delivered' || status === 'cancelled' || status === 'blocked_by_preference') {
      res.status(400).json({ error: `Notification job in status "${status}" is not retryable.` });
      return;
    }

    await dispatchJob(jobRef, jobData);
    const updatedSnap = await jobRef.get();
    const nowIst = formatIstNow();
    const auditId = safeDocId(`notif_retry_${jobId}_${Date.now()}`);
    await db.doc(`adminAuditLogs/${auditId}`).set({
      logId: auditId,
      actorUid: caller.uid,
      actorEmail: caller.email || '',
      actorRole: callerRole,
      action: 'notification_retried',
      targetType: 'notification',
      targetId: jobId,
      targetLabel: String(jobData.subject || jobId).slice(0, 180),
      summary: `Manual administrator retry triggered for ${String(jobData.channel || 'email')} job (${status}).`,
      timestampIst: nowIst,
      createdAt: FieldValue.serverTimestamp(),
    });

    res.status(200).json({
      ok: true,
      job: updatedSnap.data() ?? jobData,
    });
  }
);

