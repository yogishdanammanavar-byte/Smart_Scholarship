import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  AdminAuditLogRecord,
  AdminMemberRecord,
  AdminRole,
  DocumentRequirementConfig,
  NotificationJob,
  NotificationLog,
  StudentAccountStatus,
  StudentAccountStatusRecord,
  StudentProfileDoc,
  TrackedOpportunity,
} from '../types';
import { buildAdminAuditLogRecord } from '../utils/adminEngine';
import { formatIstDateTime } from '../utils/dateIst';
import { auth, db } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

const DOC_REQUIREMENTS_COLLECTION = 'documentRequirements';
const STUDENT_STATUS_COLLECTION = 'studentAccountStatuses';
const AUDIT_LOGS_COLLECTION = 'adminAuditLogs';
const ADMINS_COLLECTION = 'admins';
const PROFILES_COLLECTION = 'studentProfiles';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  ) as T;
}

// ── Immutable Admin Audit Logs ─────────────────────────────────────────────

export async function recordAdminAuditLog(
  log: AdminAuditLogRecord
): Promise<AdminAuditLogRecord> {
  if (!db) return log;
  const path = `${AUDIT_LOGS_COLLECTION}/${log.logId}`;
  try {
    await setDoc(doc(db, AUDIT_LOGS_COLLECTION, log.logId), {
      logId: log.logId,
      actorUid: log.actorUid,
      actorEmail: log.actorEmail.slice(0, 180),
      actorRole: log.actorRole === 'super_admin' ? 'super_admin' : 'content_admin',
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId.slice(0, 128),
      targetLabel: log.targetLabel.slice(0, 180),
      summary: log.summary.slice(0, 400),
      timestampIst: log.timestampIst.slice(0, 60),
      createdAt: serverTimestamp(),
    });
    return log;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAdminAuditLogs(
  maxRows = 120
): Promise<AdminAuditLogRecord[]> {
  if (!db) return [];
  try {
    const q = query(
      collection(db, AUDIT_LOGS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminAuditLogRecord);
  } catch {
    try {
      const fallbackSnap = await getDocs(
        query(collection(db, AUDIT_LOGS_COLLECTION), limit(maxRows))
      );
      return fallbackSnap.docs
        .map((d) => d.data() as AdminAuditLogRecord)
        .sort((a, b) => (b.timestampIst || '').localeCompare(a.timestampIst || ''));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, AUDIT_LOGS_COLLECTION);
    }
  }
}

// ── Document Requirements Management ───────────────────────────────────────

export async function fetchDocumentRequirements(): Promise<
  DocumentRequirementConfig[]
> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, DOC_REQUIREMENTS_COLLECTION), limit(80))
    );
    return snap.docs
      .map((d) => d.data() as DocumentRequirementConfig)
      .sort((a, b) => a.documentType.localeCompare(b.documentType));
  } catch {
    return [];
  }
}

export async function saveDocumentRequirementAsAdmin(params: {
  config: Omit<DocumentRequirementConfig, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
  actor: { uid: string; email: string; role: AdminRole };
}): Promise<DocumentRequirementConfig> {
  if (!db) throw new Error('Firestore is not configured.');
  const { config, isNew, actor } = params;
  const path = `${DOC_REQUIREMENTS_COLLECTION}/${config.requirementId}`;
  const docRef = doc(db, DOC_REQUIREMENTS_COLLECTION, config.requirementId);
  const nowIst = formatIstDateTime();

  const payload = stripUndefined({
    requirementId: config.requirementId,
    documentType: config.documentType.trim().slice(0, 120),
    vaultCategory: config.vaultCategory,
    acceptedDocumentTypes: config.acceptedDocumentTypes
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15),
    defaultIssuingAuthority: config.defaultIssuingAuthority.trim().slice(0, 140),
    expiryRequired: Boolean(config.expiryRequired),
    maxValidityMonths: Math.max(0, Math.min(120, Number(config.maxValidityMonths) || 0)),
    validityNote: (config.validityNote || '').trim().slice(0, 300),
    active: Boolean(config.active),
    updatedBy: (actor.email || actor.uid).slice(0, 180),
    updatedAtIst: nowIst,
    updatedAt: serverTimestamp(),
  });

  try {
    if (isNew) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, payload);
    }

    await recordAdminAuditLog(
      buildAdminAuditLogRecord({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'document_requirement_saved',
        targetType: 'document_requirement',
        targetId: config.requirementId,
        targetLabel: config.documentType,
        summary: `${isNew ? 'Created' : 'Updated'} document requirement (${config.vaultCategory}, expiryRequired: ${config.expiryRequired ? 'Yes' : 'No'}, validity: ${config.maxValidityMonths || 'No limit'}m).`,
      })
    );

    return {
      ...config,
      updatedBy: actor.email || actor.uid,
      updatedAtIst: nowIst,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteDocumentRequirementAsAdmin(params: {
  config: DocumentRequirementConfig;
  actor: { uid: string; email: string; role: AdminRole };
}): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const { config, actor } = params;
  const path = `${DOC_REQUIREMENTS_COLLECTION}/${config.requirementId}`;
  try {
    await deleteDoc(doc(db, DOC_REQUIREMENTS_COLLECTION, config.requirementId));
    await recordAdminAuditLog(
      buildAdminAuditLogRecord({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'document_requirement_deleted',
        targetType: 'document_requirement',
        targetId: config.requirementId,
        targetLabel: config.documentType,
        summary: `Removed document requirement configuration "${config.documentType}".`,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ── Student Governance (Zero Access to Private Vault Certificates) ─────────

export async function listStudentProfilesForAdmin(): Promise<StudentProfileDoc[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, PROFILES_COLLECTION), limit(250))
    );
    return snap.docs.map((d) => d.data() as StudentProfileDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, PROFILES_COLLECTION);
  }
}

export async function listStudentAccountStatusesForAdmin(): Promise<
  StudentAccountStatusRecord[]
> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, STUDENT_STATUS_COLLECTION), limit(250))
    );
    return snap.docs.map((d) => d.data() as StudentAccountStatusRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, STUDENT_STATUS_COLLECTION);
  }
}

export async function setStudentAccountStatusAsAdmin(params: {
  uid: string;
  email: string;
  accountStatus: StudentAccountStatus;
  reason: string;
  actor: { uid: string; email: string; role: AdminRole };
}): Promise<StudentAccountStatusRecord> {
  if (!db) throw new Error('Firestore is not configured.');
  const { uid, email, accountStatus, reason, actor } = params;
  const path = `${STUDENT_STATUS_COLLECTION}/${uid}`;
  const docRef = doc(db, STUDENT_STATUS_COLLECTION, uid);
  const nowIst = formatIstDateTime();

  const record: StudentAccountStatusRecord = {
    uid,
    email: email.slice(0, 180),
    accountStatus,
    reason: reason.trim().slice(0, 300),
    updatedBy: (actor.email || actor.uid).slice(0, 180),
    updatedAtIst: nowIst,
  };

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        email: record.email,
        accountStatus: record.accountStatus,
        reason: record.reason,
        updatedBy: record.updatedBy,
        updatedAtIst: record.updatedAtIst,
        updatedAt: serverTimestamp(),
      });
    }

    await recordAdminAuditLog(
      buildAdminAuditLogRecord({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'student_status_updated',
        targetType: 'student',
        targetId: uid,
        targetLabel: email || uid,
        summary: `Updated student account status to "${accountStatus}".${reason.trim() ? ` Note: ${reason.trim()}` : ''}`,
      })
    );

    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ── Tracked Application Aggregate Statistics ───────────────────────────────

export async function listTrackedApplicationsForAdmin(): Promise<
  TrackedOpportunity[]
> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collectionGroup(db, 'trackedOpportunities'), limit(400))
    );
    return snap.docs.map((d) => d.data() as TrackedOpportunity);
  } catch {
    return [];
  }
}

// ── Role Management (Backend Custom Claims Endpoint Only) ──────────────────

export async function listAdminMembersForAdmin(): Promise<AdminMemberRecord[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, ADMINS_COLLECTION), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Partial<AdminMemberRecord>;
      return {
        uid: data.uid || d.id,
        email: data.email || '',
        role: data.role || 'content_admin',
        status: data.status || 'active',
        assignedBy: data.assignedBy || '',
        updatedAtIst: data.updatedAtIst || '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ADMINS_COLLECTION);
  }
}

export async function assignRoleViaBackend(params: {
  targetEmail?: string;
  targetUid?: string;
  role: AdminRole;
}): Promise<{ ok: boolean; email?: string; uid?: string; role?: AdminRole }> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Sign in as a Super Administrator first.');
  }
  const idToken = await currentUser.getIdToken(true);
  const resp = await fetch('/api/admin/roles/assign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    email?: string;
    uid?: string;
    role?: AdminRole;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Role assignment request rejected by backend.');
  }
  return {
    ok: true,
    email: data.email,
    uid: data.uid,
    role: data.role,
  };
}

// ── Admin Notification Monitor & Retry ─────────────────────────────────────

export async function listAllNotificationJobsForAdmin(): Promise<NotificationJob[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'notificationJobs'), limit(250))
    );
    return snap.docs
      .map((d) => d.data() as NotificationJob)
      .sort((a, b) => (b.updatedAtIst || '').localeCompare(a.updatedAtIst || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notificationJobs');
  }
}

export async function listAllNotificationLogsForAdmin(): Promise<NotificationLog[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'notificationLogs'), limit(250))
    );
    return snap.docs
      .map((d) => d.data() as NotificationLog)
      .sort((a, b) => (b.timestampIst || '').localeCompare(a.timestampIst || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notificationLogs');
  }
}

export async function retryNotificationJobAsAdmin(job: NotificationJob): Promise<{
  job: NotificationJob;
  log?: NotificationLog;
  auditLog?: AdminAuditLogRecord;
}> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Sign in as a verified administrator to retry notifications.');
  }

  const idToken = await currentUser.getIdToken();
  const resp = await fetch('/api/admin/notifications/retry', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ job }),
  });

  const payload = (await resp.json().catch(() => ({}))) as {
    error?: string;
    job?: NotificationJob;
    log?: NotificationLog;
    auditLog?: AdminAuditLogRecord;
  };

  if (!resp.ok || !payload.job) {
    throw new Error(payload.error || 'Unable to retry notification job.');
  }

  // Persist returned retry state, log, and immutable audit log if Firestore is active
  if (db) {
    const jobRef = doc(db, 'notificationJobs', payload.job.jobId);
    await updateDoc(jobRef, {
      status: payload.job.status,
      attemptCount: payload.job.attemptCount,
      nextRetryAtIso: payload.job.nextRetryAtIso || '',
      lastError: (payload.job.lastError || '').slice(0, 300),
      providerMessageId: (payload.job.providerMessageId || '').slice(0, 140),
      updatedAtIst: payload.job.updatedAtIst,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);

    if (payload.log) {
      await setDoc(doc(db, 'notificationLogs', payload.log.logId), {
        logId: payload.log.logId,
        jobId: payload.log.jobId,
        ownerUid: payload.log.ownerUid,
        dedupeKey: payload.log.dedupeKey,
        category: payload.log.category,
        channel: payload.log.channel,
        provider: payload.log.provider,
        recipientMasked: payload.log.recipientMasked,
        title: payload.log.title.slice(0, 180),
        messageSummary: payload.log.messageSummary.slice(0, 480),
        deliveryStatus: payload.log.deliveryStatus,
        providerMessageId: (payload.log.providerMessageId || '').slice(0, 140),
        providerResponseSummary: payload.log.providerResponseSummary.slice(0, 320),
        webhookVerified: Boolean(payload.log.webhookVerified),
        timestampIst: payload.log.timestampIst,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    if (payload.auditLog) {
      await recordAdminAuditLog(payload.auditLog).catch(() => undefined);
    }
  }

  return {
    job: payload.job,
    log: payload.log,
    auditLog: payload.auditLog,
  };
}
