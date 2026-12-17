import type { Opportunity, StudentProfileDoc } from '../types';

export interface ProfileCompletenessResult {
  percentage: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
  sectionStatus: {
    personal: boolean;
    education: boolean;
    eligibility: boolean;
    documents: boolean;
    family: boolean;
    consent: boolean;
  };
}

export function createEmptyStudentProfile(
  uid = '',
  fullName = '',
  email = '',
  mobile = ''
): StudentProfileDoc {
  return {
    uid,
    personal: {
      fullName,
      dateOfBirth: '',
      gender: '',
      email,
      mobile,
      state: '',
      district: '',
      address: '',
      preferredLanguage: 'English',
    },
    education: {
      highestQualification: '',
      currentLevel: 'Undergraduate',
      course: '',
      currentYearOrSemester: '',
      academicYear: '2026-27',
      institution: '',
      universityOrBoard: '',
      previousMarks: '',
      records: [],
    },
    eligibility: {
      category: '',
      subcategory: '',
      minorityStatus: '',
      disabilityStatus: '',
      annualFamilyIncome: '',
      guardianOccupation: '',
      firstGenerationLearner: false,
      otherInfo: '',
    },
    documentChecklist: [],
    family: {
      householdSize: '',
      earningMembers: '',
      bankAccountSeeded: false,
      notes: '',
    },
    consent: {
      termsAccepted: true,
      privacyAccepted: true,
      consentTimestamp: new Date().toISOString(),
    },
    completionPercentage: 0,
    completionStatus: 'In Progress',
  };
}

export function calculateOnboardingCompleteness(
  profile: StudentProfileDoc
): ProfileCompletenessResult {
  const checks: Array<{ label: string; done: boolean }> = [
    { label: 'Full Name', done: Boolean(profile.personal.fullName.trim()) },
    { label: 'Date of Birth', done: Boolean(profile.personal.dateOfBirth.trim()) },
    { label: 'Email Address', done: Boolean(profile.personal.email.trim()) },
    { label: 'Mobile Number', done: Boolean(profile.personal.mobile.trim()) },
    { label: 'State', done: Boolean(profile.personal.state.trim()) },
    { label: 'District', done: Boolean(profile.personal.district.trim()) },
    { label: 'Preferred Language', done: Boolean(profile.personal.preferredLanguage.trim()) },
    {
      label: 'Highest Qualification',
      done: Boolean(profile.education.highestQualification.trim()),
    },
    { label: 'Current Course', done: Boolean(profile.education.course.trim()) },
    {
      label: 'Current Year / Semester',
      done: Boolean(profile.education.currentYearOrSemester.trim()),
    },
    { label: 'Institution Name', done: Boolean(profile.education.institution.trim()) },
    {
      label: 'University / Board',
      done: Boolean(profile.education.universityOrBoard.trim()),
    },
    { label: 'Previous Marks (%)', done: Boolean(profile.education.previousMarks.trim()) },
    { label: 'Category', done: Boolean(profile.eligibility.category.trim()) },
    {
      label: 'Annual Family Income',
      done: Boolean(profile.eligibility.annualFamilyIncome.trim()),
    },
    {
      label: 'Document Checklist Reviewed',
      done: profile.documentChecklist.length > 0,
    },
    {
      label: 'Household Size',
      done: Boolean(profile.family.householdSize.trim()),
    },
    {
      label: 'Terms & Privacy Consent',
      done: profile.consent.termsAccepted && profile.consent.privacyAccepted,
    },
  ];

  const missingFields = checks.filter((c) => !c.done).map((c) => c.label);
  const completedCount = checks.length - missingFields.length;
  const totalCount = checks.length;
  const percentage = Math.round((completedCount / totalCount) * 100);

  return {
    percentage,
    completedCount,
    totalCount,
    missingFields,
    sectionStatus: {
      personal:
        Boolean(profile.personal.fullName.trim()) &&
        Boolean(profile.personal.dateOfBirth.trim()) &&
        Boolean(profile.personal.state.trim()) &&
        Boolean(profile.personal.district.trim()),
      education:
        Boolean(profile.education.highestQualification.trim()) &&
        Boolean(profile.education.course.trim()) &&
        Boolean(profile.education.institution.trim()) &&
        Boolean(profile.education.previousMarks.trim()),
      eligibility:
        Boolean(profile.eligibility.category.trim()) &&
        Boolean(profile.eligibility.annualFamilyIncome.trim()),
      documents: profile.documentChecklist.length > 0,
      family: Boolean(profile.family.householdSize.trim()),
      consent: profile.consent.termsAccepted && profile.consent.privacyAccepted,
    },
  };
}

export function matchOpportunitiesForStudent(
  opportunities: Opportunity[],
  profile: StudentProfileDoc
): Opportunity[] {
  const income = Number(profile.eligibility.annualFamilyIncome) || 0;
  const marks = Number(profile.education.previousMarks) || 0;
  const studentState = profile.personal.state.trim().toLowerCase();

  return opportunities.filter((opp) => {
    if (opp.publicationStatus !== 'published') return false;
    const levelMatch =
      opp.educationRequirements.length === 0 ||
      opp.educationRequirements.includes(profile.education.currentLevel);
    const incomeMatch =
      opp.annualIncomeMax <= 0 || income <= 0 || income <= opp.annualIncomeMax;
    const marksMatch =
      opp.minAcademicPercentage <= 0 || marks <= 0 || marks >= opp.minAcademicPercentage;
    const stateMatch =
      opp.stateRestrictions.length === 0 ||
      !studentState ||
      opp.stateRestrictions.some(
        (s) =>
          s.toLowerCase() === 'all states & uts' ||
          s.toLowerCase() === studentState
      );

    return levelMatch && incomeMatch && marksMatch && stateMatch;
  });
}
