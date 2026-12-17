import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  NotificationJob,
  NotificationLog,
  NotificationProviderConfigStatus,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  UserNotificationPreferences,
  VaultDocument,
} from '../types';
import { formatIstDateTime, getIstTodayIso } from '../utils/dateIst';
import {
  buildStudentNotificationPlan,
  buildWelcomeNotificationJob,
  createDefaultNotificationPreferences,
  getDefaultProviderConfigStatus,
} from '../utils/notificationEngine';
import { auth, db } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

const PREFS_COLLECTION = 'userNotificationPreferences';
const JOBS_COLLECTION = 'notificationJobs';
const LOGS_COLLECTION = 'notificationLogs';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  ) as T;
}

export async function fetchProviderHealthStatus(): Promise<NotificationProviderConfigStatus> {
  try {
    const res = await fetch('/api/notifications/provider-status');
    if (!res.ok) throw new Error('Provider status check failed.');
    return (await res.json()) as NotificationProviderConfigStatus;
  } catch {
    return {
      ...getDefaultProviderConfigStatus(),
      setupNotes: [
        'Unable to reach backend provider status endpoint. Real delivery requires backend Resend/MSG91 secrets.',
      ],
    };
  }
}

export async function getUserNotificationPreferences(
  uid: string,
  fallbackEmail = '',
  fallbackMobile = '',
  fallbackConsent = false
): Promise<UserNotificationPreferences> {
  const defaults = createDefaultNotificationPreferences(
    uid,
    fallbackEmail,
    fallbackMobile,
    fallbackConsent
  );
  if (!db) return defaults;

  const path = `${PREFS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, PREFS_COLLECTION, uid));
    if (!snap.exists()) return defaults;
    const raw = snap.data() as Partial<UserNotificationPreferences>;
    return {
      ...defaults,
      ...raw,
      uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserNotificationPreferences(
  uid: string,
  prefs: UserNotificationPreferences
): Promise<UserNotificationPreferences> {
  const nowIst = formatIstDateTime();
  const normalized: UserNotificationPreferences = {
    uid,
    emailEnabled: Boolean(prefs.emailEnabled),
    smsEnabled: Boolean(prefs.smsEnabled),
    scholarshipAlerts: Boolean(prefs.scholarshipAlerts),
    schemeAlerts: Boolean(prefs.schemeAlerts),
    deadlineReminders: Boolean(prefs.deadlineReminders),
    documentExpiryAlerts: Boolean(prefs.documentExpiryAlerts),
    consentAccepted: Boolean(prefs.consentAccepted),
    email: (prefs.email || '').trim().slice(0, 180),
    mobile: (prefs.mobile || '').trim().slice(0, 20),
    updatedAtIst: nowIst,
  };

  if (!db) {
    return normalized;
  }

  const path = `${PREFS_COLLECTION}/${uid}`;
  const docRef = doc(db, PREFS_COLLECTION, uid);

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...normalized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        emailEnabled: normalized.emailEnabled,
        smsEnabled: normalized.smsEnabled,
        scholarshipAlerts: normalized.scholarshipAlerts,
        schemeAlerts: normalized.schemeAlerts,
        deadlineReminders: normalized.deadlineReminders,
        documentExpiryAlerts: normalized.documentExpiryAlerts,
        consentAccepted: normalized.consentAccepted,
        email: normalized.email,
        mobile: normalized.mobile,
        updatedAtIst: normalized.updatedAtIst,
        updatedAt: serverTimestamp(),
      });
    }
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listNotificationJobs(
  uid: string
): Promise<NotificationJob[]> {
  if (!db) return [];
  const path = JOBS_COLLECTION;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as NotificationJob)
      .sort((a, b) => a.scheduledForIso.localeCompare(b.scheduledForIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listNotificationLogs(
  uid: string
): Promise<NotificationLog[]> {
  if (!db) return [];
  const path = LOGS_COLLECTION;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as NotificationLog)
      .sort((a, b) => b.timestampIst.localeCompare(a.timestampIst));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function persistNotificationJob(job: NotificationJob): Promise<void> {
  if (!db) return;
  const path = `${JOBS_COLLECTION}/${job.jobId}`;
  const docRef = doc(db, JOBS_COLLECTION, job.jobId);

  const clientSafeStatus =
    job.status === 'delivered' ? 'sent_to_provider' : job.status;

  const updatable = stripUndefined({
    recipient: job.recipient.slice(0, 180),
    subject: job.subject.slice(0, 180),
    bodyPreview: job.bodyPreview.slice(0, 480),
    templateParams: job.templateParams ?? {},
    scheduledForIso: job.scheduledForIso.slice(0, 20),
    scheduledForIst: job.scheduledForIst.slice(0, 60),
    status: clientSafeStatus,
    attemptCount: job.attemptCount,
    nextRetryAtIso: job.nextRetryAtIso.slice(0, 40),
    lastError: job.lastError.slice(0, 300),
    providerMessageId: job.providerMessageId.slice(0, 140),
    cancelReason: job.cancelReason.slice(0, 300),
    updatedAtIst: job.updatedAtIst.slice(0, 60),
    updatedAt: serverTimestamp(),
  });

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        jobId: job.jobId,
        ownerUid: job.ownerUid,
        dedupeKey: job.dedupeKey.slice(0, 200),
        category: job.category,
        channel: job.channel,
        opportunityId: (job.opportunityId || '').slice(0, 128),
        documentId: (job.documentId || '').slice(0, 128),
        offsetDays: job.offsetDays || 0,
        maxAttempts: job.maxAttempts || 3,
        createdAtIst: job.createdAtIst.slice(0, 60),
        ...updatable,
        createdAt: serverTimestamp(),
      });
    } else if (existing.data()?.status !== 'delivered') {
      await updateDoc(docRef, updatable);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function persistNotificationLog(logEntry: NotificationLog): Promise<void> {
  if (!db) return;
  const path = `${LOGS_COLLECTION}/${logEntry.logId}`;
  const safeStatus =
    logEntry.deliveryStatus === 'delivered'
      ? 'sent_to_provider'
      : logEntry.deliveryStatus;

  try {
    await setDoc(doc(db, LOGS_COLLECTION, logEntry.logId), {
      logId: logEntry.logId,
      jobId: logEntry.jobId,
      ownerUid: logEntry.ownerUid,
      dedupeKey: logEntry.dedupeKey.slice(0, 200),
      category: logEntry.category,
      channel: logEntry.channel,
      provider: logEntry.provider,
      recipientMasked: logEntry.recipientMasked.slice(0, 180),
      title: logEntry.title.slice(0, 180),
      messageSummary: logEntry.messageSummary.slice(0, 480),
      deliveryStatus: safeStatus,
      providerMessageId: logEntry.providerMessageId.slice(0, 140),
      providerResponseSummary: logEntry.providerResponseSummary.slice(0, 320),
      webhookVerified: false,
      timestampIst: logEntry.timestampIst.slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function getCurrentIdToken(): Promise<string> {
  if (!auth?.currentUser) return '';
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return '';
  }
}

export async function dispatchNotificationJobViaBackend(params: {
  job: NotificationJob;
  preferences: UserNotificationPreferences;
  profile: StudentProfileDoc;
}): Promise<{ job: NotificationJob; log: NotificationLog }> {
  const idToken = await getCurrentIdToken();
  if (!idToken) {
    throw new Error('Authentication session required to dispatch notification.');
  }

  const response = await fetch('/api/notifications/dispatch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });

  const payload = (await response.json()) as {
    job?: NotificationJob;
    log?: NotificationLog;
    error?: string;
  };

  if (!response.ok || !payload.job || !payload.log) {
    throw new Error(payload.error || 'Backend notification dispatch failed.');
  }

  if (db) {
    await Promise.allSettled([
      persistNotificationJob(payload.job),
      persistNotificationLog(payload.log),
    ]);
  }

  return { job: payload.job, log: payload.log };
}

export async function syncStudentNotificationJobsAndAlerts(params: {
  uid: string;
  emailVerified: boolean;
  profile: StudentProfileDoc;
  preferences: UserNotificationPreferences;
  tracked: TrackedOpportunity[];
  documents: VaultDocument[];
  recommendations: RecommendationRecord[];
  existingJobs: NotificationJob[];
  dispatchDueImmediateAlerts?: boolean;
}): Promise<{
  jobs: NotificationJob[];
  newLogs: NotificationLog[];
}> {
  const {
    uid,
    emailVerified,
    profile,
    preferences,
    tracked,
    documents,
    recommendations,
    existingJobs,
    dispatchDueImmediateAlerts = false,
  } = params;

  const idToken = emailVerified ? await getCurrentIdToken() : '';
  let plan = buildStudentNotificationPlan({
    uid,
    profile,
    preferences,
    tracked,
    documents,
    recommendations,
    existingJobs,
  });

  if (idToken) {
    try {
      const res = await fetch('/api/notifications/sync-plan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          profile,
          preferences,
          tracked,
          documents,
          recommendations,
          existingJobs,
        }),
      });
      if (res.ok) {
        plan = (await res.json()) as typeof plan;
      }
    } catch {
      // Fall back cleanly to local deterministic plan
    }
  }

  const jobsById = new Map(existingJobs.map((j) => [j.jobId, j]));
  for (const job of plan.jobsToUpsert) {
    jobsById.set(job.jobId, job);
  }

  const newLogs: NotificationLog[] = [];
  if (emailVerified && db) {
    await Promise.allSettled(
      plan.jobsToUpsert.map((job) => persistNotificationJob(job))
    );

    if (dispatchDueImmediateAlerts && idToken) {
      const todayIst = getIstTodayIso();
      const dueImmediate = plan.jobsToUpsert.filter(
        (j) =>
          (j.category === 'new_matching_scholarship' ||
            j.category === 'new_matching_scheme') &&
          j.status === 'scheduled' &&
          j.attemptCount === 0 &&
          j.scheduledForIso <= todayIst
      );

      for (const job of dueImmediate.slice(0, 3)) {
        try {
          const outcome = await dispatchNotificationJobViaBackend({
            job,
            preferences,
            profile,
          });
          jobsById.set(outcome.job.jobId, outcome.job);
          newLogs.push(outcome.log);
        } catch {
          // Leave scheduled for Cloud Scheduler retry
        }
      }
    }
  }

  const mergedJobs = Array.from(jobsById.values()).sort((a, b) =>
    a.scheduledForIso.localeCompare(b.scheduledForIso)
  );
  return { jobs: mergedJobs, newLogs };
}

export async function triggerWelcomeNotificationIfEligible(params: {
  uid: string;
  emailVerified: boolean;
  profile: StudentProfileDoc;
  preferences: UserNotificationPreferences;
  existingJobs: NotificationJob[];
}): Promise<{ job?: NotificationJob; log?: NotificationLog }> {
  const { uid, emailVerified, profile, preferences, existingJobs } = params;
  if (!emailVerified || !db) return {};

  const candidate = buildWelcomeNotificationJob({ uid, profile, preferences });
  if (!candidate) return {};

  if (existingJobs.some((j) => j.dedupeKey === candidate.dedupeKey)) {
    return {};
  }

  const existingSnap = await getDoc(doc(db, JOBS_COLLECTION, candidate.jobId));
  if (existingSnap.exists()) {
    return {};
  }

  await persistNotificationJob(candidate);
  try {
    return await dispatchNotificationJobViaBackend({
      job: candidate,
      preferences,
      profile,
    });
  } catch {
    return { job: candidate };
  }
}
