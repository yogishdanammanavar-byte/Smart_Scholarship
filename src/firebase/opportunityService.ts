import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  DeadlineHistoryEntry,
  Opportunity,
  OpportunityVerificationStatus,
  PublicationStatus,
} from '../types';
import { DEMONSTRATION_OPPORTUNITIES } from '../data/previewData';
import { formatIstDateTime } from '../utils/dateIst';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

const OPPORTUNITIES_COLLECTION = 'opportunities';

function formatIso(value: unknown): string {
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

function buildSanitizedOpportunityPayload(
  opportunity: Omit<Opportunity, 'createdAt' | 'updatedAt'>,
  existing?: Opportunity | null,
  changedBy = 'Admin Console'
): Record<string, unknown> {
  const prevClosing = existing?.closingDate ?? '';
  const prevVersion = existing?.deadlineVersion ?? 1;
  const isDeadlineChanged =
    Boolean(existing) && prevClosing !== opportunity.closingDate.trim();
  const nextDeadlineVersion = isDeadlineChanged
    ? prevVersion + 1
    : opportunity.deadlineVersion ?? prevVersion;

  const deadlineHistory: DeadlineHistoryEntry[] = [
    ...(isDeadlineChanged
      ? [
          {
            previousClosingDate: prevClosing,
            newClosingDate: opportunity.closingDate.trim().slice(0, 20),
            changedAtIst: formatIstDateTime(),
            changedBy: changedBy.slice(0, 80),
            deadlineVersion: nextDeadlineVersion,
            note: `Deadline updated from ${prevClosing} to ${opportunity.closingDate.trim()}`,
          },
        ]
      : []),
    ...(opportunity.deadlineHistory ?? existing?.deadlineHistory ?? []),
  ].slice(0, 25);

  const payload: Record<string, unknown> = {
    opportunityId: opportunity.opportunityId,
    opportunityType: opportunity.opportunityType,
    title: opportunity.title.trim().slice(0, 200),
    description: opportunity.description.trim().slice(0, 2000),
    provider: opportunity.provider.trim().slice(0, 180),
    schemeCategory: opportunity.schemeCategory.trim().slice(0, 100),
    educationRequirements: opportunity.educationRequirements.slice(0, 10),
    courseRequirements: opportunity.courseRequirements.slice(0, 10),
    annualIncomeMax: Number(opportunity.annualIncomeMax) || 0,
    categoryRequirements: opportunity.categoryRequirements.slice(0, 10),
    stateRestrictions: opportunity.stateRestrictions.slice(0, 20),
    districtRestrictions: opportunity.districtRestrictions.slice(0, 20),
    minAcademicPercentage: Number(opportunity.minAcademicPercentage) || 0,
    requiredDocuments: opportunity.requiredDocuments.slice(0, 15),
    benefits: opportunity.benefits.trim().slice(0, 500),
    openingDate: opportunity.openingDate.trim().slice(0, 20),
    closingDate: opportunity.closingDate.trim().slice(0, 20),
    officialApplicationUrl: opportunity.officialApplicationUrl.trim().slice(0, 300),
    officialSourceUrl: opportunity.officialSourceUrl.trim().slice(0, 300),
    lastVerifiedDate: opportunity.lastVerifiedDate.trim().slice(0, 20),
    verificationStatus: opportunity.verificationStatus,
    publicationStatus: opportunity.publicationStatus,
    verificationHistory: opportunity.verificationHistory.slice(0, 20),
    deadlineVersion: nextDeadlineVersion,
    deadlineHistory,
  };

  if (opportunity.verifiedBy?.trim()) {
    payload.verifiedBy = opportunity.verifiedBy.trim().slice(0, 180);
  }
  if (opportunity.rejectionReason?.trim()) {
    payload.rejectionReason = opportunity.rejectionReason.trim().slice(0, 400);
  }
  if (typeof opportunity.minAge === 'number' && opportunity.minAge > 0) {
    payload.minAge = opportunity.minAge;
  }
  if (typeof opportunity.maxAge === 'number' && opportunity.maxAge > 0) {
    payload.maxAge = opportunity.maxAge;
  }
  if (
    opportunity.academicYearRequirements &&
    opportunity.academicYearRequirements.length > 0
  ) {
    payload.academicYearRequirements = opportunity.academicYearRequirements.slice(0, 10);
  }
  if (
    opportunity.institutionRestrictions &&
    opportunity.institutionRestrictions.length > 0
  ) {
    payload.institutionRestrictions = opportunity.institutionRestrictions.slice(0, 20);
  }
  if (opportunity.mandatoryConditions && opportunity.mandatoryConditions.length > 0) {
    payload.mandatoryConditions = opportunity.mandatoryConditions.slice(0, 15);
  }
  if (opportunity.optionalConditions && opportunity.optionalConditions.length > 0) {
    payload.optionalConditions = opportunity.optionalConditions.slice(0, 15);
  }
  if (opportunity.alternativeConditions && opportunity.alternativeConditions.length > 0) {
    payload.alternativeConditions = opportunity.alternativeConditions.slice(0, 15);
  }
  if (
    opportunity.issuingAuthorityRequirements &&
    Object.keys(opportunity.issuingAuthorityRequirements).length > 0
  ) {
    payload.issuingAuthorityRequirements = opportunity.issuingAuthorityRequirements;
  }

  return payload;
}

export async function fetchPublishedOpportunities(): Promise<{
  items: Opportunity[];
  source: 'firestore' | 'demonstration-fallback';
}> {
  if (!db) {
    return { items: DEMONSTRATION_OPPORTUNITIES, source: 'demonstration-fallback' };
  }

  try {
    const q = query(
      collection(db, OPPORTUNITIES_COLLECTION),
      where('publicationStatus', '==', 'published'),
      orderBy('closingDate', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return { items: DEMONSTRATION_OPPORTUNITIES, source: 'demonstration-fallback' };
    }
    const items = snap.docs.map((d) => {
      const data = d.data() as Opportunity;
      return {
        ...data,
        deadlineVersion: data.deadlineVersion ?? 1,
        deadlineHistory: data.deadlineHistory ?? [],
        createdAt: formatIso(data.createdAt),
        updatedAt: formatIso(data.updatedAt),
      };
    });
    return { items, source: 'firestore' };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('index')) {
      const fallbackQuery = query(
        collection(db, OPPORTUNITIES_COLLECTION),
        where('publicationStatus', '==', 'published'),
        limit(100)
      );
      const snap = await getDocs(fallbackQuery);
      if (snap.empty) {
        return { items: DEMONSTRATION_OPPORTUNITIES, source: 'demonstration-fallback' };
      }
      return {
        items: snap.docs.map((d) => d.data() as Opportunity),
        source: 'firestore',
      };
    }
    handleFirestoreError(error, OperationType.LIST, OPPORTUNITIES_COLLECTION);
  }
}

export async function fetchAllOpportunitiesForAdmin(): Promise<Opportunity[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, OPPORTUNITIES_COLLECTION), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Opportunity;
      return {
        ...data,
        deadlineVersion: data.deadlineVersion ?? 1,
        deadlineHistory: data.deadlineHistory ?? [],
        createdAt: formatIso(data.createdAt),
        updatedAt: formatIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, OPPORTUNITIES_COLLECTION);
  }
}

export async function fetchOpportunityById(
  opportunityId: string
): Promise<Opportunity | null> {
  const demoMatch =
    DEMONSTRATION_OPPORTUNITIES.find((d) => d.opportunityId === opportunityId) ?? null;

  if (!db) return demoMatch;
  const path = `${OPPORTUNITIES_COLLECTION}/${opportunityId}`;
  try {
    const snap = await getDoc(doc(db, OPPORTUNITIES_COLLECTION, opportunityId));
    if (!snap.exists()) return demoMatch;
    const data = snap.data() as Opportunity;
    return {
      ...data,
      deadlineVersion: data.deadlineVersion ?? 1,
      deadlineHistory: data.deadlineHistory ?? [],
      createdAt: formatIso(data.createdAt),
      updatedAt: formatIso(data.updatedAt),
    };
  } catch (error) {
    if (demoMatch) return demoMatch;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveOpportunityAsAdmin(
  opportunity: Omit<Opportunity, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  changedBy = 'Admin Console'
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const path = `${OPPORTUNITIES_COLLECTION}/${opportunity.opportunityId}`;
  const docRef = doc(db, OPPORTUNITIES_COLLECTION, opportunity.opportunityId);

  try {
    const existingSnap = !isNew ? await getDoc(docRef) : null;
    const existing = existingSnap?.exists()
      ? (existingSnap.data() as Opportunity)
      : null;

    const payload = buildSanitizedOpportunityPayload(
      opportunity,
      existing,
      changedBy
    );

    if (isNew) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function updateOpportunityStatusAsAdmin(
  opportunity: Opportunity,
  nextPublication: PublicationStatus,
  nextVerification: OpportunityVerificationStatus,
  historyNote: string,
  verifiedBy?: string,
  rejectionReason?: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const path = `${OPPORTUNITIES_COLLECTION}/${opportunity.opportunityId}`;
  const patch: Record<string, unknown> = {
    publicationStatus: nextPublication,
    verificationStatus: nextVerification,
    lastVerifiedDate: new Date().toISOString().slice(0, 10),
    verificationHistory: [
      historyNote,
      ...opportunity.verificationHistory,
    ].slice(0, 20),
    updatedAt: serverTimestamp(),
  };
  if (verifiedBy?.trim()) {
    patch.verifiedBy = verifiedBy.trim().slice(0, 180);
  }
  if (rejectionReason?.trim()) {
    patch.rejectionReason = rejectionReason.trim().slice(0, 400);
  }
  try {
    await updateDoc(doc(db, OPPORTUNITIES_COLLECTION, opportunity.opportunityId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedDemonstrationRecordsAsAdmin(): Promise<number> {
  if (!db) throw new Error('Firestore is not configured.');
  let count = 0;
  for (const item of DEMONSTRATION_OPPORTUNITIES) {
    const path = `${OPPORTUNITIES_COLLECTION}/${item.opportunityId}`;
    const docRef = doc(db, OPPORTUNITIES_COLLECTION, item.opportunityId);
    try {
      const existing = await getDoc(docRef);
      if (!existing.exists()) {
        const cleanPayload = buildSanitizedOpportunityPayload(item, null);
        await setDoc(docRef, {
          ...cleanPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return count;
}
