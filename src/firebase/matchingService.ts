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
  DocumentRequirementConfig,
  EligibilityEvaluationResult,
  Opportunity,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { getIstTodayIso } from '../utils/dateIst';
import { evaluateEligibility } from '../utils/eligibilityEngine';
import { generateRecommendationsForStudent } from '../utils/recommendationEngine';
import { buildPreparationChecklist } from '../utils/calendarBuilder';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

const PROFILES_COLLECTION = 'studentProfiles';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  ) as T;
}

export async function listEligibilityResults(
  uid: string
): Promise<EligibilityEvaluationResult[]> {
  if (!db) return [];
  const path = `${PROFILES_COLLECTION}/${uid}/eligibilityResults`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as EligibilityEvaluationResult;
      return {
        ...data,
        optionalMatches: data.optionalMatches ?? [],
        additionalConditions: data.additionalConditions ?? [],
        documentMatches: data.documentMatches ?? [],
        expiredOrRejectedDocs: data.expiredOrRejectedDocs ?? [],
        needsVerificationDocs: data.needsVerificationDocs ?? [],
        disclaimer:
          data.disclaimer ||
          'Preliminary rule-based check only. Does not guarantee scholarship or scheme approval by the provider.',
        profileUpdatedRef: data.profileUpdatedRef ?? '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveEligibilityResult(
  uid: string,
  result: EligibilityEvaluationResult
): Promise<void> {
  if (!db) return;
  const path = `${PROFILES_COLLECTION}/${uid}/eligibilityResults/${result.opportunityId}`;
  const docRef = doc(db, path);

  const updatable = stripUndefined({
    status: result.status,
    matchedRequirements: result.matchedRequirements.slice(0, 30),
    failedRequirements: result.failedRequirements.slice(0, 30),
    missingInformation: result.missingInformation.slice(0, 30),
    optionalMatches: result.optionalMatches.slice(0, 20),
    additionalConditions: result.additionalConditions.slice(0, 20),
    availableDocsCount: result.availableDocsCount,
    totalRequiredDocsCount: result.totalRequiredDocsCount,
    missingDocs: result.missingDocs.slice(0, 30),
    expiredOrRejectedDocs: result.expiredOrRejectedDocs.slice(0, 20),
    needsVerificationDocs: result.needsVerificationDocs.slice(0, 20),
    nextRecommendedAction: result.nextRecommendedAction.slice(0, 400),
    evaluatedAtIst: result.evaluatedAtIst.slice(0, 60),
    profileUpdatedRef: result.profileUpdatedRef.slice(0, 60),
    updatedAt: serverTimestamp(),
  });

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        opportunityId: result.opportunityId,
        ownerUid: uid,
        ...updatable,
      });
    } else {
      await updateDoc(docRef, updatable);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listRecommendations(
  uid: string
): Promise<RecommendationRecord[]> {
  if (!db) return [];
  const path = `${PROFILES_COLLECTION}/${uid}/recommendations`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as RecommendationRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRecommendationRecord(
  uid: string,
  rec: RecommendationRecord
): Promise<void> {
  if (!db) return;
  const path = `${PROFILES_COLLECTION}/${uid}/recommendations/${rec.opportunityId}`;
  const docRef = doc(db, path);

  const updatable = stripUndefined({
    opportunityTitle: rec.opportunityTitle.slice(0, 200),
    provider: rec.provider.slice(0, 180),
    description: rec.description.slice(0, 2000),
    benefits: rec.benefits.slice(0, 500),
    openingDate: rec.openingDate.slice(0, 20),
    closingDate: rec.closingDate.slice(0, 20),
    officialSourceUrl: rec.officialSourceUrl.slice(0, 300),
    lastVerifiedDate: rec.lastVerifiedDate.slice(0, 20),
    recommendationCategory: rec.recommendationCategory,
    eligibilityStatus: rec.eligibilityStatus,
    matchedRequirements: rec.matchedRequirements.slice(0, 30),
    missingRequirements: rec.missingRequirements.slice(0, 30),
    failedRequirements: rec.failedRequirements.slice(0, 30),
    availableDocuments: rec.availableDocuments.slice(0, 20),
    missingDocuments: rec.missingDocuments.slice(0, 20),
    dismissed: Boolean(rec.dismissed),
    savedTracked: Boolean(rec.savedTracked),
    notificationEventType: rec.notificationEventType,
    notificationReady: Boolean(rec.notificationReady),
    dedupeKey: rec.dedupeKey.slice(0, 200),
    generatedBy: rec.generatedBy,
    generatedAtIst: rec.generatedAtIst.slice(0, 60),
    updatedAt: serverTimestamp(),
  });

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        recommendationId: rec.opportunityId,
        ownerUid: uid,
        opportunityId: rec.opportunityId,
        opportunityType: rec.opportunityType,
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

export async function setRecommendationDismissed(
  uid: string,
  rec: RecommendationRecord,
  dismissed: boolean
): Promise<void> {
  await saveRecommendationRecord(uid, {
    ...rec,
    dismissed,
    notificationReady:
      rec.recommendationCategory !== 'NOT MATCHING CURRENT PROFILE' && !dismissed,
  });
}

export interface RecalculationBundle {
  eligibilityMap: Record<string, EligibilityEvaluationResult>;
  recommendations: RecommendationRecord[];
  engineSource: 'backend-matcher' | 'client-sync';
}

/**
 * Computes deterministic Phase 5 eligibility + Phase 6 recommendations via backend
 * Express `/api/matching/evaluate` (with automatic local deterministic fallback if offline),
 * then persists updates cleanly to Firestore when email is verified & Firestore is active.
 */
export async function recalculateStudentMatchingAndSync(params: {
  uid?: string;
  emailVerified?: boolean;
  profile: StudentProfileDoc;
  opportunities: Opportunity[];
  documents: VaultDocument[];
  documentRequirements?: DocumentRequirementConfig[];
  existingRecommendations: RecommendationRecord[];
  tracked: TrackedOpportunity[];
  persistToFirestore?: boolean;
  onTrackedChecklistSync?: (
    opportunityId: string,
    nextFields: Pick<
      TrackedOpportunity,
      'eligibilityStatus' | 'availableDocsCount' | 'requiredDocsCount' | 'preparationChecklist'
    >
  ) => Promise<void>;
}): Promise<RecalculationBundle> {
  const {
    uid,
    emailVerified = false,
    profile,
    opportunities,
    documents,
    documentRequirements = [],
    existingRecommendations,
    tracked,
    persistToFirestore = true,
    onTrackedChecklistSync,
  } = params;

  const todayIst = getIstTodayIso();
  const published = opportunities.filter((o) => o.publicationStatus === 'published');

  let eligibilityResults: EligibilityEvaluationResult[] = [];
  let recommendations: RecommendationRecord[] = [];
  let engineSource: 'backend-matcher' | 'client-sync' = 'client-sync';

  try {
    const response = await fetch('/api/matching/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile,
        opportunities: published,
        documents,
        documentRequirements,
        existingRecommendations: existingRecommendations.map((r) => ({
          opportunityId: r.opportunityId,
          dismissed: r.dismissed,
        })),
        tracked,
      }),
    });

    if (response.ok) {
      const data = (await response.json()) as {
        eligibilityResults: EligibilityEvaluationResult[];
        recommendations: RecommendationRecord[];
      };
      eligibilityResults = data.eligibilityResults;
      recommendations = data.recommendations;
      engineSource = 'backend-matcher';
    } else {
      throw new Error('Backend matching returned non-OK status');
    }
  } catch {
    eligibilityResults = published.map((opp) =>
      evaluateEligibility(profile, opp, documents, todayIst, documentRequirements)
    );
    recommendations = generateRecommendationsForStudent(
      profile,
      published,
      documents,
      existingRecommendations,
      tracked,
      'client-sync',
      todayIst,
      documentRequirements
    );
  }

  const eligibilityMap: Record<string, EligibilityEvaluationResult> = {};
  for (const res of eligibilityResults) {
    eligibilityMap[res.opportunityId] = res;
  }

  // Persist snapshots if signed in + email verified + Firestore active
  if (persistToFirestore && uid && emailVerified && db) {
    await Promise.allSettled([
      ...eligibilityResults.map((res) => saveEligibilityResult(uid, res)),
      ...recommendations.map((rec) => saveRecommendationRecord(uid, rec)),
    ]);

    if (onTrackedChecklistSync) {
      const activeTracked = tracked.filter((t) => t.trackingState === 'active');
      await Promise.allSettled(
        activeTracked.map(async (item) => {
          const opp = published.find((o) => o.opportunityId === item.opportunityId);
          const evalRes = eligibilityMap[item.opportunityId];
          if (!opp || !evalRes) return;

          const updatedChecklist = buildPreparationChecklist(
            profile,
            evalRes,
            opp,
            item.preparationChecklist
          );
          await onTrackedChecklistSync(item.opportunityId, {
            eligibilityStatus: evalRes.status,
            availableDocsCount: evalRes.availableDocsCount,
            requiredDocsCount: evalRes.totalRequiredDocsCount,
            preparationChecklist: updatedChecklist,
          });
        })
      );
    }
  }

  return {
    eligibilityMap,
    recommendations,
    engineSource,
  };
}
