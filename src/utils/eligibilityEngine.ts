import type {
  DocumentChecklistMatch,
  DocumentRequirementConfig,
  EligibilityEvaluationResult,
  EligibilityStatus,
  Opportunity,
  StudentProfileDoc,
  VaultDocument,
} from '../types';
import {
  computeEffectiveDocumentStatus,
  findMatchingDocumentRequirementConfig,
} from './documentReuse';
import { calculateAgeOnDate, formatIstDateTime, getIstTodayIso } from './dateIst';

function matchesAnyKeyword(value: string, allowedList: string[]): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return false;
  return allowedList.some((allowed) => {
    const a = allowed.trim().toLowerCase();
    if (!a) return false;
    if (
      a === 'all' ||
      a === 'all categories' ||
      a === 'all states & uts' ||
      a === 'all districts' ||
      a.includes('all recognized')
    ) {
      return true;
    }
    return a === v || v.includes(a) || a.includes(v);
  });
}

export function evaluateDocumentsAgainstOpportunity(
  opportunity: Opportunity,
  studentDocs: VaultDocument[],
  referenceIstIso: string = getIstTodayIso(),
  documentRequirements: DocumentRequirementConfig[] = []
): DocumentChecklistMatch[] {
  const required = opportunity.requiredDocuments ?? [];
  const authRules = opportunity.issuingAuthorityRequirements ?? {};

  return required.map((reqType) => {
    const reqConfig = findMatchingDocumentRequirementConfig(reqType, documentRequirements);
    const acceptedNames = new Set<string>([reqType.trim().toLowerCase()]);
    if (reqConfig) {
      acceptedNames.add(reqConfig.documentType.trim().toLowerCase());
      for (const alias of reqConfig.acceptedDocumentTypes) {
        const clean = alias.trim().toLowerCase();
        if (clean) acceptedNames.add(clean);
      }
    }
    const acceptedList = Array.from(acceptedNames).filter(Boolean);

    const candidates = studentDocs
      .filter((doc) => {
        const docType = doc.documentType.trim().toLowerCase();
        const docName = doc.documentName.trim().toLowerCase();
        return acceptedList.some((n) => docType === n || docName.includes(n));
      })
      .sort((a, b) => {
        if (a.isLatestVersion !== b.isLatestVersion) {
          return a.isLatestVersion ? -1 : 1;
        }
        return b.version - a.version;
      });

    const requiredAuthority = (
      authRules[reqType] ??
      reqConfig?.defaultIssuingAuthority ??
      ''
    ).trim();

    if (candidates.length === 0) {
      return {
        requiredType: reqType,
        vaultDocument: null,
        status: 'Not Added',
        available: false,
        needsVerification: false,
        expiredOrRejected: false,
        issuingAuthorityValid: !requiredAuthority,
        requiredIssuingAuthority: requiredAuthority,
        note: 'Missing from your Document Vault. Upload once to reuse across opportunities.',
      };
    }

    const best = candidates[0];
    const effectiveStatus = computeEffectiveDocumentStatus(
      best,
      referenceIstIso,
      reqConfig
    );

    if (effectiveStatus === 'Expired') {
      return {
        requiredType: reqType,
        vaultDocument: best,
        status: effectiveStatus,
        available: false,
        needsVerification: false,
        expiredOrRejected: true,
        issuingAuthorityValid: true,
        requiredIssuingAuthority: requiredAuthority,
        note: `Uploaded record (v${best.version}) expired${best.expiryDate ? ` on ${best.expiryDate}` : ' per document validity policy'}. Upload a renewed certificate.`,
      };
    }

    if (effectiveStatus === 'Rejected' || effectiveStatus === 'Replacement Required') {
      return {
        requiredType: reqType,
        vaultDocument: best,
        status: effectiveStatus,
        available: false,
        needsVerification: false,
        expiredOrRejected: true,
        issuingAuthorityValid: true,
        requiredIssuingAuthority: requiredAuthority,
        note: `Record (v${best.version}) is marked "${effectiveStatus}". Upload a valid replacement.`,
      };
    }

    if (reqConfig?.expiryRequired && !best.expiryDate?.trim()) {
      return {
        requiredType: reqType,
        vaultDocument: best,
        status: 'Needs Verification',
        available: false,
        needsVerification: true,
        expiredOrRejected: false,
        issuingAuthorityValid: true,
        requiredIssuingAuthority: requiredAuthority,
        note: `Document requirement policy requires an expiry date on "${reqType}". Update metadata in Document Vault.`,
      };
    }

    let issuingAuthorityValid = true;
    if (requiredAuthority) {
      const actualAuth = (best.issuingAuthority ?? '').trim().toLowerCase();
      issuingAuthorityValid =
        actualAuth.length > 0 && actualAuth.includes(requiredAuthority.toLowerCase());
    }

    if (!issuingAuthorityValid) {
      return {
        requiredType: reqType,
        vaultDocument: best,
        status: effectiveStatus,
        available: false,
        needsVerification: true,
        expiredOrRejected: false,
        issuingAuthorityValid: false,
        requiredIssuingAuthority: requiredAuthority,
        note: `Requires issuing authority matching "${requiredAuthority}" (current: ${best.issuingAuthority || 'Not entered'}).`,
      };
    }

    const isVerified = effectiveStatus === 'Verified';
    const expNote =
      effectiveStatus === 'Expiring Soon'
        ? ` · Expires soon (${best.expiryDate || 'within 30 days'})`
        : '';

    return {
      requiredType: reqType,
      vaultDocument: best,
      status: effectiveStatus,
      available: true,
      needsVerification: !isVerified,
      expiredOrRejected: false,
      issuingAuthorityValid: true,
      requiredIssuingAuthority: requiredAuthority,
      note: isVerified
        ? `Available & verified (v${best.version})${expNote}`
        : `Available in Vault (v${best.version}, pending official verification)${expNote}`,
    };
  });
}

/**
 * Deterministic Phase 5 Rule-Based Eligibility Engine.
 * Never assumes missing information is satisfied and never guarantees approval.
 */
export function evaluateEligibility(
  profile: StudentProfileDoc,
  opportunity: Opportunity,
  studentDocs: VaultDocument[],
  referenceIstIso: string = getIstTodayIso(),
  documentRequirements: DocumentRequirementConfig[] = []
): EligibilityEvaluationResult {
  const matchedRequirements: string[] = [];
  const failedRequirements: string[] = [];
  const missingInformation: string[] = [];
  const optionalMatches: string[] = [];
  const additionalConditions: string[] = [];

  // 1. Age constraints (if specified by opportunity)
  if (
    (typeof opportunity.minAge === 'number' && opportunity.minAge > 0) ||
    (typeof opportunity.maxAge === 'number' && opportunity.maxAge > 0)
  ) {
    const age = calculateAgeOnDate(profile.personal.dateOfBirth, referenceIstIso);
    if (age === null) {
      missingInformation.push(
        'Date of birth is required to evaluate age eligibility criteria.'
      );
    } else {
      const minOk = !opportunity.minAge || age >= opportunity.minAge;
      const maxOk = !opportunity.maxAge || age <= opportunity.maxAge;
      if (minOk && maxOk) {
        matchedRequirements.push(`Age requirement (${age} years)`);
      } else {
        failedRequirements.push(
          `Age (${age} yrs) falls outside eligible range (${opportunity.minAge ?? 'any'}–${opportunity.maxAge ?? 'any'} yrs).`
        );
      }
    }
  }

  // 2. Education level (mandatory when specified)
  if (opportunity.educationRequirements.length > 0) {
    if (!profile.education.currentLevel) {
      missingInformation.push('Current education level is missing from your profile.');
    } else if (
      opportunity.educationRequirements.includes(profile.education.currentLevel)
    ) {
      matchedRequirements.push(
        `Education level (${profile.education.currentLevel})`
      );
    } else {
      failedRequirements.push(
        `Education level "${profile.education.currentLevel}" is not in eligible levels (${opportunity.educationRequirements.join(', ')}).`
      );
    }
  }

  // 3. Course requirements (mandatory when narrowed beyond "All")
  const hasNarrowCourseRule =
    opportunity.courseRequirements.length > 0 &&
    !opportunity.courseRequirements.some((c) => {
      const l = c.toLowerCase();
      return l === 'all' || l.includes('all recognized') || l === 'general & professional streams';
    });

  if (hasNarrowCourseRule) {
    if (!profile.education.course.trim()) {
      missingInformation.push(
        `Course or stream information is required (eligible: ${opportunity.courseRequirements.join(', ')}).`
      );
    } else if (
      matchesAnyKeyword(profile.education.course, opportunity.courseRequirements)
    ) {
      matchedRequirements.push(`Course stream (${profile.education.course})`);
    } else {
      failedRequirements.push(
        `Course "${profile.education.course}" does not match eligible streams (${opportunity.courseRequirements.join(', ')}).`
      );
    }
  }

  // 4. Eligible academic years
  if (
    opportunity.academicYearRequirements &&
    opportunity.academicYearRequirements.length > 0
  ) {
    if (!profile.education.currentYearOrSemester.trim()) {
      missingInformation.push('Current year or semester is missing from your profile.');
    } else if (
      matchesAnyKeyword(
        profile.education.currentYearOrSemester,
        opportunity.academicYearRequirements
      )
    ) {
      matchedRequirements.push(
        `Academic year/semester (${profile.education.currentYearOrSemester})`
      );
    } else {
      failedRequirements.push(
        `Current year "${profile.education.currentYearOrSemester}" does not match (${opportunity.academicYearRequirements.join(', ')}).`
      );
    }
  }

  // 5. Minimum marks / academic percentage
  if (opportunity.minAcademicPercentage > 0) {
    const rawMarks = profile.education.previousMarks.trim();
    if (!rawMarks) {
      missingInformation.push(
        `Previous examination marks (%) needed to verify ${opportunity.minAcademicPercentage}% cutoff.`
      );
    } else {
      const numericMarks = Number(rawMarks);
      if (Number.isNaN(numericMarks)) {
        missingInformation.push(
          'Previous examination marks must be a valid percentage to evaluate.'
        );
      } else if (numericMarks >= opportunity.minAcademicPercentage) {
        matchedRequirements.push(
          `Academic marks (${numericMarks}% ≥ ${opportunity.minAcademicPercentage}% minimum)`
        );
      } else {
        failedRequirements.push(
          `Previous marks (${numericMarks}%) are below the minimum ${opportunity.minAcademicPercentage}% cutoff.`
        );
      }
    }
  }

  // 6. Maximum annual family income
  if (opportunity.annualIncomeMax > 0) {
    const rawIncome = profile.eligibility.annualFamilyIncome.trim();
    if (!rawIncome) {
      missingInformation.push(
        `Annual family income is needed to verify the ₹${opportunity.annualIncomeMax.toLocaleString('en-IN')} ceiling.`
      );
    } else {
      const numericIncome = Number(rawIncome);
      if (Number.isNaN(numericIncome)) {
        missingInformation.push('Annual family income must be a numeric amount.');
      } else if (numericIncome <= opportunity.annualIncomeMax) {
        matchedRequirements.push(
          `Income requirement (₹${numericIncome.toLocaleString('en-IN')} ≤ ₹${opportunity.annualIncomeMax.toLocaleString('en-IN')})`
        );
      } else {
        failedRequirements.push(
          `Annual family income (₹${numericIncome.toLocaleString('en-IN')}) exceeds ceiling of ₹${opportunity.annualIncomeMax.toLocaleString('en-IN')}.`
        );
      }
    }
  }

  // 7. Category eligibility (supports Minority overlap if Minority listed)
  const hasNarrowCategoryRule =
    opportunity.categoryRequirements.length > 0 &&
    !opportunity.categoryRequirements.some((c) => c.toLowerCase().includes('all'));

  if (hasNarrowCategoryRule) {
    const studentCategory = profile.eligibility.category.trim();
    const minorityDeclared = profile.eligibility.minorityStatus.trim();
    if (!studentCategory && !minorityDeclared) {
      missingInformation.push(
        `Category information is required (eligible: ${opportunity.categoryRequirements.join(', ')}).`
      );
    } else {
      const catMatched =
        (studentCategory &&
          matchesAnyKeyword(studentCategory, opportunity.categoryRequirements)) ||
        (minorityDeclared &&
          minorityDeclared.toLowerCase() !== 'not applicable' &&
          minorityDeclared.toLowerCase() !== 'prefer not to say' &&
          opportunity.categoryRequirements.some((c) =>
            c.toLowerCase().includes('minority')
          ));

      if (catMatched) {
        matchedRequirements.push(
          `Category eligibility (${studentCategory || minorityDeclared})`
        );
      } else {
        failedRequirements.push(
          `Category "${studentCategory || 'Unspecified'}" is outside eligible categories (${opportunity.categoryRequirements.join(', ')}).`
        );
      }
    }
  }

  // 8. State residency restriction
  const hasNarrowStateRule =
    opportunity.stateRestrictions.length > 0 &&
    !opportunity.stateRestrictions.some((s) => s.toLowerCase() === 'all states & uts');

  if (hasNarrowStateRule) {
    if (!profile.personal.state.trim()) {
      missingInformation.push(
        `State of residence is required (eligible states: ${opportunity.stateRestrictions.join(', ')}).`
      );
    } else if (
      matchesAnyKeyword(profile.personal.state, opportunity.stateRestrictions)
    ) {
      matchedRequirements.push(`State requirement (${profile.personal.state})`);
    } else {
      failedRequirements.push(
        `State "${profile.personal.state}" does not match eligible states (${opportunity.stateRestrictions.join(', ')}).`
      );
    }
  }

  // 9. District restriction
  const hasNarrowDistrictRule =
    opportunity.districtRestrictions.length > 0 &&
    !opportunity.districtRestrictions.some((d) => d.toLowerCase() === 'all districts');

  if (hasNarrowDistrictRule) {
    if (!profile.personal.district.trim()) {
      missingInformation.push(
        `District is required (eligible districts: ${opportunity.districtRestrictions.join(', ')}).`
      );
    } else if (
      matchesAnyKeyword(profile.personal.district, opportunity.districtRestrictions)
    ) {
      matchedRequirements.push(`District requirement (${profile.personal.district})`);
    } else {
      failedRequirements.push(
        `District "${profile.personal.district}" is outside eligible districts (${opportunity.districtRestrictions.join(', ')}).`
      );
    }
  }

  // 10. Institution restriction
  if (
    opportunity.institutionRestrictions &&
    opportunity.institutionRestrictions.length > 0
  ) {
    if (!profile.education.institution.trim()) {
      missingInformation.push(
        'College or institution name is missing to verify institution criteria.'
      );
    } else if (
      matchesAnyKeyword(
        profile.education.institution,
        opportunity.institutionRestrictions
      )
    ) {
      matchedRequirements.push(
        `Institution requirement (${profile.education.institution})`
      );
    } else {
      failedRequirements.push(
        `Institution "${profile.education.institution}" is not in listed eligible institutions.`
      );
    }
  }

  // 11. Optional / Alternative / Extra Mandatory conditions
  if (profile.eligibility.firstGenerationLearner && opportunity.schemeCategory === 'First-Generation') {
    optionalMatches.push('First-generation learner preference matched.');
  }
  for (const cond of opportunity.mandatoryConditions ?? []) {
    additionalConditions.push(`Mandatory check: ${cond}`);
  }
  for (const opt of opportunity.optionalConditions ?? []) {
    additionalConditions.push(`Optional condition: ${opt}`);
  }
  for (const alt of opportunity.alternativeConditions ?? []) {
    additionalConditions.push(`Alternative eligibility pathway: ${alt}`);
  }

  // 12. Smart Document Matching
  const documentMatches = evaluateDocumentsAgainstOpportunity(
    opportunity,
    studentDocs,
    referenceIstIso,
    documentRequirements
  );
  const availableDocsCount = documentMatches.filter((d) => d.available).length;
  const totalRequiredDocsCount = documentMatches.length;
  const missingDocs = documentMatches
    .filter((d) => d.status === 'Not Added')
    .map((d) => d.requiredType);
  const expiredOrRejectedDocs = documentMatches
    .filter((d) => d.expiredOrRejected)
    .map((d) => d.requiredType);
  const needsVerificationDocs = documentMatches
    .filter((d) => d.needsVerification)
    .map((d) => d.requiredType);

  if (needsVerificationDocs.length > 0) {
    additionalConditions.push(
      `Uploaded documents pending official verification: ${needsVerificationDocs.join(', ')}.`
    );
  }

  // 13. Determine Primary Status (Never assume missing = satisfied)
  let status: EligibilityStatus;
  if (failedRequirements.length > 0) {
    status = 'NOT ELIGIBLE';
  } else if (missingInformation.length > 0) {
    status = 'MORE INFORMATION REQUIRED';
  } else {
    status = 'LIKELY ELIGIBLE';
  }

  // 14. Next recommended action
  let nextRecommendedAction = '';
  if (status === 'NOT ELIGIBLE') {
    nextRecommendedAction =
      'Review failed criteria above or browse other matched opportunities in Scholarship & Scheme Finders.';
  } else if (status === 'MORE INFORMATION REQUIRED') {
    nextRecommendedAction =
      'Complete missing profile fields in Onboarding / Student Profile for a complete eligibility check.';
  } else if (missingDocs.length > 0 || expiredOrRejectedDocs.length > 0) {
    const actionable = [...missingDocs, ...expiredOrRejectedDocs];
    nextRecommendedAction = `Upload or renew missing certificates in My Document Vault: ${actionable.join(', ')}.`;
  } else {
    nextRecommendedAction =
      'Eligibility and required document categories look ready. Save & Track and review official portal guidelines.';
  }

  return {
    opportunityId: opportunity.opportunityId,
    ownerUid: profile.uid,
    status,
    matchedRequirements,
    failedRequirements,
    missingInformation,
    optionalMatches,
    additionalConditions,
    nextRecommendedAction,
    disclaimer:
      'Preliminary rule-based check only. Does not guarantee scholarship or scheme approval by the provider.',
    documentMatches,
    availableDocsCount,
    totalRequiredDocsCount,
    missingDocs,
    expiredOrRejectedDocs,
    needsVerificationDocs,
    evaluatedAtIst: formatIstDateTime(),
    profileUpdatedRef: profile.lastUpdatedDisplay || referenceIstIso,
  };
}
