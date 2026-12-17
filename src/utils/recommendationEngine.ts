import type {
  DocumentRequirementConfig,
  Opportunity,
  RecommendationCategory,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { formatIstDateTime, getIstTodayIso } from './dateIst';
import { evaluateEligibility } from './eligibilityEngine';

export function mapEligibilityToRecommendationCategory(
  status: 'LIKELY ELIGIBLE' | 'NOT ELIGIBLE' | 'MORE INFORMATION REQUIRED'
): RecommendationCategory {
  if (status === 'LIKELY ELIGIBLE') return 'STRONG POTENTIAL MATCH';
  if (status === 'MORE INFORMATION REQUIRED') {
    return 'POSSIBLE MATCH – MORE INFORMATION REQUIRED';
  }
  return 'NOT MATCHING CURRENT PROFILE';
}

/**
 * Generates personalized, deduplicated recommendation records for a student.
 * Preserves dismissal history and current tracked state.
 * Never classifies confirmed ineligible students as positive matches.
 */
export function generateRecommendationsForStudent(
  profile: StudentProfileDoc,
  opportunities: Opportunity[],
  studentDocs: VaultDocument[],
  existingRecommendations: RecommendationRecord[] = [],
  trackedOpportunities: TrackedOpportunity[] = [],
  generatedBy: 'backend-matcher' | 'client-sync' = 'client-sync',
  referenceIstIso: string = getIstTodayIso(),
  documentRequirements: DocumentRequirementConfig[] = []
): RecommendationRecord[] {
  const existingMap = new Map(
    existingRecommendations.map((r) => [r.opportunityId, r])
  );
  const activeTrackedIds = new Set(
    trackedOpportunities
      .filter((t) => t.trackingState === 'active')
      .map((t) => t.opportunityId)
  );

  const published = opportunities.filter(
    (opp) => opp.publicationStatus === 'published'
  );

  const nowIst = formatIstDateTime();

  return published.map((opp) => {
    const evalResult = evaluateEligibility(
      profile,
      opp,
      studentDocs,
      referenceIstIso,
      documentRequirements
    );
    const recommendationCategory = mapEligibilityToRecommendationCategory(
      evalResult.status
    );
    const previous = existingMap.get(opp.opportunityId);

    const availableDocuments = evalResult.documentMatches
      .filter((d) => d.available)
      .map((d) => d.requiredType);
    const missingDocuments = [
      ...evalResult.missingDocs,
      ...evalResult.expiredOrRejectedDocs,
    ];

    const notificationEventType =
      opp.opportunityType === 'scholarship'
        ? ('new_matching_scholarship' as const)
        : ('new_matching_scheme' as const);

    const dedupeKey = `${profile.uid || 'guest'}:${opp.opportunityId}:${opp.deadlineVersion ?? 1}`;

    return {
      recommendationId: opp.opportunityId,
      ownerUid: profile.uid,
      opportunityId: opp.opportunityId,
      opportunityTitle: opp.title,
      opportunityType: opp.opportunityType,
      provider: opp.provider,
      description: opp.description.slice(0, 900),
      benefits: opp.benefits.slice(0, 480),
      openingDate: opp.openingDate,
      closingDate: opp.closingDate,
      officialSourceUrl: opp.officialSourceUrl,
      lastVerifiedDate: opp.lastVerifiedDate,
      recommendationCategory,
      eligibilityStatus: evalResult.status,
      matchedRequirements: evalResult.matchedRequirements,
      missingRequirements: evalResult.missingInformation,
      failedRequirements: evalResult.failedRequirements,
      availableDocuments,
      missingDocuments,
      dismissed: Boolean(previous?.dismissed),
      savedTracked: activeTrackedIds.has(opp.opportunityId),
      notificationEventType,
      notificationReady:
        recommendationCategory !== 'NOT MATCHING CURRENT PROFILE' &&
        !previous?.dismissed,
      dedupeKey,
      generatedBy,
      generatedAtIst: nowIst,
    };
  });
}
