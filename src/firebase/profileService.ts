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
  ApplicationProgressStatus,
  EligibilityEvaluationResult,
  Opportunity,
  PreparationChecklistItem,
  ReminderScheduleStatus,
  StudentProfileDoc,
  TrackedImportantDate,
  TrackedOpportunity,
} from '../types';
import { formatIstDateTime } from '../utils/dateIst';
import { buildPreparationChecklist } from '../utils/calendarBuilder';
import { calculateOnboardingCompleteness } from '../utils/profileCompleteness';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

const PROFILES_COLLECTION = 'studentProfiles';

function formatTimestampField(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  if (typeof value === 'string') return value.slice(0, 10);
  return '';
}

function normalizeTrackedRecord(raw: Partial<TrackedOpportunity>): TrackedOpportunity {
  return {
    opportunityId: raw.opportunityId ?? '',
    ownerUid: raw.ownerUid ?? '',
    title: raw.title ?? '',
    opportunityType: raw.opportunityType === 'scheme' ? 'scheme' : 'scholarship',
    provider: raw.provider ?? '',
    openingDate: raw.openingDate ?? '',
    closingDate: raw.closingDate ?? '',
    originalClosingDate: raw.originalClosingDate ?? raw.closingDate ?? '',
    deadlineVersion: typeof raw.deadlineVersion === 'number' ? raw.deadlineVersion : 1,
    deadlineChangedNote: raw.deadlineChangedNote ?? '',
    officialApplicationUrl: raw.officialApplicationUrl ?? '',
    eligibilityStatus: raw.eligibilityStatus ?? 'MORE INFORMATION REQUIRED',
    availableDocsCount: typeof raw.availableDocsCount === 'number' ? raw.availableDocsCount : 0,
    requiredDocsCount: typeof raw.requiredDocsCount === 'number' ? raw.requiredDocsCount : 0,
    applicationStatus: raw.applicationStatus ?? 'Interested',
    trackingState: raw.trackingState ?? 'active',
    reminderStatus: raw.reminderStatus ?? 'scheduled',
    reminderJobKey: raw.reminderJobKey ?? `rem:${raw.ownerUid ?? ''}:${raw.opportunityId ?? ''}:v1`,
    notes: raw.notes ?? '',
    importantDates: Array.isArray(raw.importantDates) ? raw.importantDates : [],
    statusHistory: Array.isArray(raw.statusHistory) ? raw.statusHistory : [],
    preparationChecklist: Array.isArray(raw.preparationChecklist)
      ? raw.preparationChecklist
      : [],
    savedAtIst: raw.savedAtIst ?? formatIstDateTime(),
    createdAt: formatTimestampField(raw.createdAt),
    updatedAt: formatTimestampField(raw.updatedAt),
  };
}

export async function getStudentProfile(uid: string): Promise<StudentProfileDoc | null> {
  if (!db) return null;
  const path = `${PROFILES_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, PROFILES_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data() as StudentProfileDoc;
    return {
      ...data,
      lastUpdatedDisplay: formatTimestampField(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudentProfile(
  uid: string,
  profile: StudentProfileDoc
): Promise<StudentProfileDoc> {
  if (!db) {
    throw new Error('Firestore is not configured.');
  }

  const completeness = calculateOnboardingCompleteness(profile);
  const completionStatus: 'In Progress' | 'Complete' =
    completeness.percentage === 100 ? 'Complete' : 'In Progress';

  const path = `${PROFILES_COLLECTION}/${uid}`;
  const docRef = doc(db, PROFILES_COLLECTION, uid);

  const sanitizedPayload = {
    uid,
    personal: {
      fullName: profile.personal.fullName.trim().slice(0, 140),
      dateOfBirth: profile.personal.dateOfBirth.trim().slice(0, 20),
      gender: profile.personal.gender.trim().slice(0, 40),
      email: profile.personal.email.trim().slice(0, 180),
      mobile: profile.personal.mobile.trim().slice(0, 20),
      state: profile.personal.state.trim().slice(0, 80),
      district: profile.personal.district.trim().slice(0, 80),
      address: profile.personal.address.trim().slice(0, 300),
      preferredLanguage: profile.personal.preferredLanguage.trim().slice(0, 50),
    },
    education: {
      highestQualification: profile.education.highestQualification.trim().slice(0, 120),
      currentLevel: profile.education.currentLevel,
      course: profile.education.course.trim().slice(0, 140),
      currentYearOrSemester: profile.education.currentYearOrSemester.trim().slice(0, 60),
      academicYear: profile.education.academicYear.trim().slice(0, 30),
      institution: profile.education.institution.trim().slice(0, 180),
      universityOrBoard: profile.education.universityOrBoard.trim().slice(0, 180),
      previousMarks: profile.education.previousMarks.trim().slice(0, 20),
      records: profile.education.records.slice(0, 10),
    },
    eligibility: {
      category: profile.eligibility.category.trim().slice(0, 60),
      subcategory: profile.eligibility.subcategory.trim().slice(0, 80),
      minorityStatus: profile.eligibility.minorityStatus.trim().slice(0, 80),
      disabilityStatus: profile.eligibility.disabilityStatus.trim().slice(0, 80),
      annualFamilyIncome: profile.eligibility.annualFamilyIncome.trim().slice(0, 30),
      guardianOccupation: profile.eligibility.guardianOccupation.trim().slice(0, 100),
      firstGenerationLearner: Boolean(profile.eligibility.firstGenerationLearner),
      otherInfo: profile.eligibility.otherInfo.trim().slice(0, 300),
    },
    documentChecklist: profile.documentChecklist.slice(0, 30),
    family: {
      householdSize: profile.family.householdSize.trim().slice(0, 10),
      earningMembers: profile.family.earningMembers.trim().slice(0, 10),
      bankAccountSeeded: Boolean(profile.family.bankAccountSeeded),
      notes: profile.family.notes.trim().slice(0, 300),
    },
    consent: {
      termsAccepted: Boolean(profile.consent.termsAccepted),
      privacyAccepted: Boolean(profile.consent.privacyAccepted),
      consentTimestamp: profile.consent.consentTimestamp || new Date().toISOString(),
    },
    completionPercentage: completeness.percentage,
    completionStatus,
  };

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...sanitizedPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        personal: sanitizedPayload.personal,
        education: sanitizedPayload.education,
        eligibility: sanitizedPayload.eligibility,
        documentChecklist: sanitizedPayload.documentChecklist,
        family: sanitizedPayload.family,
        consent: sanitizedPayload.consent,
        completionPercentage: sanitizedPayload.completionPercentage,
        completionStatus: sanitizedPayload.completionStatus,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      ...sanitizedPayload,
      lastUpdatedDisplay: new Date().toISOString().slice(0, 10),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listTrackedOpportunities(
  uid: string
): Promise<TrackedOpportunity[]> {
  if (!db) return [];
  const path = `${PROFILES_COLLECTION}/${uid}/trackedOpportunities`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      normalizeTrackedRecord(d.data() as Partial<TrackedOpportunity>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function buildNewTrackedOpportunityRecord(params: {
  uid: string;
  opportunity: Opportunity;
  eligibility: EligibilityEvaluationResult;
  profile: StudentProfileDoc;
  existing?: TrackedOpportunity;
}): TrackedOpportunity {
  const { uid, opportunity, eligibility, profile, existing } = params;
  const nowIst = formatIstDateTime();
  const version = opportunity.deadlineVersion ?? 1;
  const checklist = buildPreparationChecklist(
    profile,
    eligibility,
    opportunity,
    existing?.preparationChecklist ?? []
  );

  return {
    opportunityId: opportunity.opportunityId,
    ownerUid: uid,
    title: opportunity.title.slice(0, 200),
    opportunityType: opportunity.opportunityType,
    provider: opportunity.provider.slice(0, 180),
    openingDate: opportunity.openingDate.slice(0, 20),
    closingDate: opportunity.closingDate.slice(0, 20),
    originalClosingDate:
      existing?.originalClosingDate || opportunity.closingDate.slice(0, 20),
    deadlineVersion: version,
    deadlineChangedNote: existing?.deadlineChangedNote ?? '',
    officialApplicationUrl: opportunity.officialApplicationUrl.slice(0, 300),
    eligibilityStatus: eligibility.status,
    availableDocsCount: eligibility.availableDocsCount,
    requiredDocsCount: eligibility.totalRequiredDocsCount,
    applicationStatus: existing?.applicationStatus ?? 'Interested',
    trackingState: 'active',
    reminderStatus: 'scheduled',
    reminderJobKey: `rem:${uid}:${opportunity.opportunityId}:v${version}`,
    notes: existing?.notes ?? '',
    importantDates: existing?.importantDates ?? [],
    statusHistory: [
      {
        status: existing?.applicationStatus ?? 'Interested',
        timestampIst: nowIst,
        note: existing
          ? 'Re-activated tracking on student workspace.'
          : 'Saved & tracked opportunity.',
      },
      ...(existing?.statusHistory ?? []),
    ].slice(0, 40),
    preparationChecklist: checklist.slice(0, 25),
    savedAtIst: nowIst,
  };
}

export async function saveTrackedOpportunity(
  uid: string,
  record: TrackedOpportunity
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const path = `${PROFILES_COLLECTION}/${uid}/trackedOpportunities/${record.opportunityId}`;
  const docRef = doc(db, path);

  const updatable = {
    title: record.title.slice(0, 200),
    provider: record.provider.slice(0, 180),
    openingDate: record.openingDate.slice(0, 20),
    closingDate: record.closingDate.slice(0, 20),
    originalClosingDate: record.originalClosingDate.slice(0, 20),
    deadlineVersion: record.deadlineVersion || 1,
    deadlineChangedNote: record.deadlineChangedNote.slice(0, 300),
    officialApplicationUrl: record.officialApplicationUrl.slice(0, 300),
    eligibilityStatus: record.eligibilityStatus,
    availableDocsCount: record.availableDocsCount,
    requiredDocsCount: record.requiredDocsCount,
    applicationStatus: record.applicationStatus,
    trackingState: record.trackingState,
    reminderStatus: record.reminderStatus,
    reminderJobKey: record.reminderJobKey.slice(0, 180),
    notes: record.notes.slice(0, 1500),
    importantDates: record.importantDates.slice(0, 15),
    statusHistory: record.statusHistory.slice(0, 40),
    preparationChecklist: record.preparationChecklist.slice(0, 25),
    savedAtIst: record.savedAtIst.slice(0, 60),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        opportunityId: record.opportunityId,
        ownerUid: uid,
        opportunityType: record.opportunityType,
        ...updatable,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, updatable);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateTrackedApplicationProgress(
  uid: string,
  item: TrackedOpportunity,
  nextStatus: ApplicationProgressStatus,
  note: string
): Promise<TrackedOpportunity> {
  const nowIst = formatIstDateTime();
  const nextHistory = [
    {
      status: nextStatus,
      timestampIst: nowIst,
      note: note.trim() || `Status updated to ${nextStatus}`,
    },
    ...item.statusHistory,
  ].slice(0, 40);

  const nextReminder: ReminderScheduleStatus =
    nextStatus === 'Applied' ||
    nextStatus === 'Approved' ||
    nextStatus === 'Rejected' ||
    nextStatus === 'Withdrawn'
      ? 'paused'
      : item.reminderStatus;

  const updated: TrackedOpportunity = {
    ...item,
    applicationStatus: nextStatus,
    reminderStatus: nextReminder,
    statusHistory: nextHistory,
  };

  if (db) {
    const path = `${PROFILES_COLLECTION}/${uid}/trackedOpportunities/${item.opportunityId}`;
    try {
      await updateDoc(doc(db, path), {
        applicationStatus: nextStatus,
        reminderStatus: nextReminder,
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return updated;
}

export async function updateTrackedDetailsAndChecklist(
  uid: string,
  item: TrackedOpportunity,
  updates: {
    notes?: string;
    importantDates?: TrackedImportantDate[];
    preparationChecklist?: PreparationChecklistItem[];
    eligibilityStatus?: TrackedOpportunity['eligibilityStatus'];
    availableDocsCount?: number;
    requiredDocsCount?: number;
  }
): Promise<TrackedOpportunity> {
  const updated: TrackedOpportunity = {
    ...item,
    notes: updates.notes !== undefined ? updates.notes : item.notes,
    importantDates:
      updates.importantDates !== undefined ? updates.importantDates : item.importantDates,
    preparationChecklist:
      updates.preparationChecklist !== undefined
        ? updates.preparationChecklist
        : item.preparationChecklist,
    eligibilityStatus:
      updates.eligibilityStatus !== undefined
        ? updates.eligibilityStatus
        : item.eligibilityStatus,
    availableDocsCount:
      updates.availableDocsCount !== undefined
        ? updates.availableDocsCount
        : item.availableDocsCount,
    requiredDocsCount:
      updates.requiredDocsCount !== undefined
        ? updates.requiredDocsCount
        : item.requiredDocsCount,
  };

  if (db) {
    const path = `${PROFILES_COLLECTION}/${uid}/trackedOpportunities/${item.opportunityId}`;
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 1500);
    if (updates.importantDates !== undefined) {
      payload.importantDates = updates.importantDates.slice(0, 15);
    }
    if (updates.preparationChecklist !== undefined) {
      payload.preparationChecklist = updates.preparationChecklist.slice(0, 25);
    }
    if (updates.eligibilityStatus !== undefined) {
      payload.eligibilityStatus = updates.eligibilityStatus;
    }
    if (updates.availableDocsCount !== undefined) {
      payload.availableDocsCount = updates.availableDocsCount;
    }
    if (updates.requiredDocsCount !== undefined) {
      payload.requiredDocsCount = updates.requiredDocsCount;
    }

    try {
      await updateDoc(doc(db, path), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return updated;
}

/**
 * Audit-preserving soft removal from tracking.
 * Sets trackingState = 'removed' and cancels pending reminder jobs while
 * preserving application status history and notification audit records.
 */
export async function softRemoveTrackedOpportunity(
  uid: string,
  item: TrackedOpportunity
): Promise<TrackedOpportunity> {
  const nowIst = formatIstDateTime();
  const nextHistory = [
    {
      status: item.applicationStatus,
      timestampIst: nowIst,
      note: 'Removed from active tracking list; reminder cancelled & audit history preserved.',
    },
    ...item.statusHistory,
  ].slice(0, 40);

  const updated: TrackedOpportunity = {
    ...item,
    trackingState: 'removed',
    reminderStatus: 'cancelled',
    statusHistory: nextHistory,
  };

  if (db) {
    const path = `${PROFILES_COLLECTION}/${uid}/trackedOpportunities/${item.opportunityId}`;
    try {
      await updateDoc(doc(db, path), {
        trackingState: 'removed',
        reminderStatus: 'cancelled',
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return updated;
}

/**
 * Synchronizes tracked records whenever an Admin updates an opportunity's deadline.
 * Pure helper usable both in unit tests and Firestore synchronization.
 */
export function applyDeadlineSyncToTrackedList(
  trackedList: TrackedOpportunity[],
  opportunities: Opportunity[]
): { updatedList: TrackedOpportunity[]; changedIds: string[] } {
  const oppMap = new Map(opportunities.map((o) => [o.opportunityId, o]));
  const changedIds: string[] = [];

  const updatedList = trackedList.map((item) => {
    const opp = oppMap.get(item.opportunityId);
    if (!opp) return item;
    const oppVersion = opp.deadlineVersion ?? 1;
    const deadlineChanged =
      opp.closingDate !== item.closingDate || oppVersion > item.deadlineVersion;
    if (!deadlineChanged) return item;

    changedIds.push(item.opportunityId);
    const note = `Official deadline updated from ${item.closingDate} to ${opp.closingDate} (v${oppVersion}).`;
    return {
      ...item,
      openingDate: opp.openingDate,
      closingDate: opp.closingDate,
      deadlineVersion: oppVersion,
      deadlineChangedNote: note,
      reminderStatus:
        item.trackingState === 'active' && item.reminderStatus !== 'cancelled'
          ? ('needs-reschedule' as const)
          : item.reminderStatus,
      reminderJobKey: `rem:${item.ownerUid}:${item.opportunityId}:v${oppVersion}`,
    };
  });

  return { updatedList, changedIds };
}

export async function syncTrackedDeadlinesInFirestore(
  uid: string,
  trackedList: TrackedOpportunity[],
  opportunities: Opportunity[]
): Promise<TrackedOpportunity[]> {
  const { updatedList, changedIds } = applyDeadlineSyncToTrackedList(
    trackedList,
    opportunities
  );
  const firestoreDb = db;
  if (firestoreDb && changedIds.length > 0) {
    await Promise.allSettled(
      changedIds.map(async (oppId) => {
        const nextItem = updatedList.find((t) => t.opportunityId === oppId);
        if (!nextItem) return;
        const path = `${PROFILES_COLLECTION}/${uid}/trackedOpportunities/${oppId}`;
        await updateDoc(doc(firestoreDb, path), {
          openingDate: nextItem.openingDate.slice(0, 20),
          closingDate: nextItem.closingDate.slice(0, 20),
          deadlineVersion: nextItem.deadlineVersion,
          deadlineChangedNote: nextItem.deadlineChangedNote.slice(0, 300),
          reminderStatus: nextItem.reminderStatus,
          reminderJobKey: nextItem.reminderJobKey.slice(0, 180),
          updatedAt: serverTimestamp(),
        });
      })
    );
  }
  return updatedList;
}
