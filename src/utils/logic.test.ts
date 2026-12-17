import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLoginForm,
  validateRegistrationForm,
  validateOnboardingStep1,
  validateOnboardingStep2,
  validateVaultUpload,
  validateAdminOpportunityFull,
} from './validation';
import {
  calculateOnboardingCompleteness,
  createEmptyStudentProfile,
  matchOpportunitiesForStudent,
} from './profileCompleteness';
import {
  computeEffectiveDocumentStatus,
  lookupReusableDocuments,
  summarizeVaultMetrics,
} from './documentReuse';
import { filterOpportunities, getApplicationWindowStatus } from './filtering';
import { evaluateEligibility } from './eligibilityEngine';
import {
  generateRecommendationsForStudent,
  mapEligibilityToRecommendationCategory,
} from './recommendationEngine';
import {
  buildDeadlineCalendarEvents,
  buildPreparationChecklist,
} from './calendarBuilder';
import { calculateAgeOnDate, getIstDaysRemainingInfo } from './dateIst';
import {
  applyDeadlineSyncToTrackedList,
  buildNewTrackedOpportunityRecord,
} from '../firebase/profileService';
import {
  applyDispatchFailureWithRetry,
  buildMsg91SmsPayload,
  buildResendEmailPayload,
  buildSafeJobIdFromDedupeKey,
  buildStudentNotificationPlan,
  buildWelcomeNotificationJob,
  createDefaultNotificationPreferences,
  isChannelAllowedForStudent,
} from './notificationEngine';
import {
  signResendSvixPayload,
  verifyMsg91WebhookSignature,
  verifyResendSvixSignature,
} from './webhookSecurity';
import { createHmac } from 'node:crypto';
import type { Opportunity, VaultDocument } from '../types';

function makeBaseOpp(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    opportunityId: 'sch-test-1',
    opportunityType: 'scholarship',
    title: 'Karnataka State UG Merit Scholarship',
    description: 'Supports Karnataka UG students from modest income households.',
    provider: 'Dept of Higher Education',
    schemeCategory: 'Means-Cum-Merit',
    educationRequirements: ['Undergraduate'],
    courseRequirements: ['Engineering', 'Science'],
    annualIncomeMax: 300000,
    categoryRequirements: ['OBC', 'SC', 'ST'],
    stateRestrictions: ['Karnataka'],
    districtRestrictions: ['Bengaluru Urban'],
    minAcademicPercentage: 70,
    requiredDocuments: ['Income Certificate', 'Previous Examination Marks Card'],
    benefits: '₹25,000 annual tuition support',
    openingDate: '2026-11-01',
    closingDate: '2027-01-31',
    officialApplicationUrl: 'https://scholarships.gov.in/',
    officialSourceUrl: 'https://scholarships.gov.in/',
    lastVerifiedDate: '2026-12-17',
    verificationStatus: 'Verified',
    publicationStatus: 'published',
    verificationHistory: ['2026-12-17: Verified'],
    minAge: 17,
    maxAge: 28,
    academicYearRequirements: ['2nd Year', '3rd Year'],
    institutionRestrictions: ['RV College', 'VTU'],
    issuingAuthorityRequirements: { 'Income Certificate': 'Tahsildar' },
    deadlineVersion: 1,
    ...overrides,
  };
}

function makeQualifyingProfile() {
  const p = createEmptyStudentProfile('uid_a', 'Ananya Rao', 'ananya@edu.in', '9876543210');
  p.personal.dateOfBirth = '2006-05-10';
  p.personal.state = 'Karnataka';
  p.personal.district = 'Bengaluru Urban';
  p.education.highestQualification = 'Class 12';
  p.education.currentLevel = 'Undergraduate';
  p.education.course = 'B.E. Engineering';
  p.education.currentYearOrSemester = '2nd Year / Sem 4';
  p.education.institution = 'RV College of Engineering';
  p.education.universityOrBoard = 'VTU';
  p.education.previousMarks = '84';
  p.eligibility.category = 'OBC';
  p.eligibility.annualFamilyIncome = '220000';
  p.documentChecklist = ['Income Certificate', 'Previous Examination Marks Card'];
  p.family.householdSize = '4';
  return p;
}

function makeValidDocs(): VaultDocument[] {
  return [
    {
      documentId: 'doc_inc',
      ownerUid: 'uid_a',
      documentName: 'Income Certificate FY26',
      vaultCategory: 'Income Certificates',
      documentType: 'Income Certificate',
      referenceNumber: 'INC-202',
      issuingAuthority: 'Tahsildar Bengaluru',
      issueDate: '2026-04-01',
      expiryDate: '2027-03-31',
      verificationStatus: 'Verified',
      storagePath: 'student-documents/uid_a/doc_inc/inc.pdf',
      fileName: 'inc.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 240000,
      version: 1,
      isLatestVersion: true,
      previousVersionId: '',
      uploadedAtDisplay: '2026-04-02',
    },
    {
      documentId: 'doc_marks',
      ownerUid: 'uid_a',
      documentName: 'Previous Examination Marks Card',
      vaultCategory: 'Education Documents',
      documentType: 'Previous Examination Marks Card',
      referenceNumber: 'MK-11',
      issuingAuthority: 'VTU Examination Board',
      issueDate: '2026-06-01',
      expiryDate: '',
      verificationStatus: 'Uploaded',
      storagePath: 'student-documents/uid_a/doc_marks/marks.pdf',
      fileName: 'marks.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 180000,
      version: 1,
      isLatestVersion: true,
      previousVersionId: '',
      uploadedAtDisplay: '2026-06-02',
    },
  ];
}

test('Phase 2: login and registration validation reject invalid payloads', () => {
  const loginBad = validateLoginForm({ email: 'bad', password: '12' });
  assert.ok(loginBad.email);
  assert.ok(loginBad.password);

  const regBad = validateRegistrationForm({
    fullName: 'A',
    email: 'bad',
    mobile: '123',
    password: 'weak',
    confirmPassword: 'other',
    termsAccepted: false,
  });
  assert.ok(regBad.fullName);
  assert.ok(regBad.email);
  assert.ok(regBad.mobile);
  assert.ok(regBad.password);
  assert.ok(regBad.confirmPassword);
  assert.ok(regBad.termsAccepted);
});

test('Phase 2: multi-step onboarding validation and profile completeness calculation', () => {
  const profile = createEmptyStudentProfile('uid_123', 'Aarav Rao', 'aarav@edu.in', '9876543210');
  const initial = calculateOnboardingCompleteness(profile);
  assert.ok(initial.percentage < 50);

  const step1Errs = validateOnboardingStep1(profile.personal);
  assert.ok(step1Errs.dateOfBirth);
  assert.ok(step1Errs.state);

  profile.personal.dateOfBirth = '2004-05-10';
  profile.personal.state = 'Karnataka';
  profile.personal.district = 'Bengaluru Urban';
  assert.deepEqual(validateOnboardingStep1(profile.personal), {});

  const step2Errs = validateOnboardingStep2(profile.education);
  assert.ok(step2Errs.highestQualification);

  profile.education.highestQualification = 'Class 12';
  profile.education.course = 'B.E. Computer Science';
  profile.education.currentYearOrSemester = 'Semester 3';
  profile.education.institution = 'RV College';
  profile.education.universityOrBoard = 'VTU';
  profile.education.previousMarks = '88';
  assert.deepEqual(validateOnboardingStep2(profile.education), {});

  profile.eligibility.category = 'General (EWS)';
  profile.eligibility.annualFamilyIncome = '300000';
  profile.documentChecklist = ['Income Certificate'];
  profile.family.householdSize = '4';

  const complete = calculateOnboardingCompleteness(profile);
  assert.equal(complete.percentage, 100);
  assert.equal(complete.missingFields.length, 0);
});

test('Phase 3: document validation rejects unsafe files and reuse engine matches latest non-expired versions', () => {
  const badUpload = validateVaultUpload({
    documentName: 'Income',
    vaultCategory: 'Income Certificates',
    documentType: 'Income Certificate',
    issueDate: '2026-06-01',
    expiryDate: '2026-01-01',
    file: { name: 'malware.exe', size: 1000, type: 'application/x-msdownload' },
  });
  assert.ok(badUpload.expiryDate);
  assert.ok(badUpload.file);

  const docs: VaultDocument[] = [
    {
      documentId: 'doc_old',
      ownerUid: 'uid_1',
      documentName: 'Income Certificate FY25',
      vaultCategory: 'Income Certificates',
      documentType: 'Income Certificate',
      referenceNumber: 'INC-101',
      issuingAuthority: 'Tahsildar Office',
      issueDate: '2025-04-01',
      expiryDate: '2026-03-31',
      verificationStatus: 'Verified',
      storagePath: 'student-documents/uid_1/doc_old/inc.pdf',
      fileName: 'inc25.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 240000,
      version: 1,
      isLatestVersion: false,
      previousVersionId: '',
      uploadedAtDisplay: '2025-04-05',
    },
    {
      documentId: 'doc_new',
      ownerUid: 'uid_1',
      documentName: 'Income Certificate FY26',
      vaultCategory: 'Income Certificates',
      documentType: 'Income Certificate',
      referenceNumber: 'INC-202',
      issuingAuthority: 'Tahsildar Bengaluru',
      issueDate: '2026-04-01',
      expiryDate: '2027-03-31',
      verificationStatus: 'Uploaded',
      storagePath: 'student-documents/uid_1/doc_new/inc26.pdf',
      fileName: 'inc26.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 260000,
      version: 2,
      isLatestVersion: true,
      previousVersionId: 'doc_old',
      uploadedAtDisplay: '2026-04-02',
    },
    {
      documentId: 'doc_exp',
      ownerUid: 'uid_1',
      documentName: 'Caste Certificate',
      vaultCategory: 'Caste and Category Certificates',
      documentType: 'Caste / Category Certificate',
      referenceNumber: 'CST-55',
      issuingAuthority: 'Revenue Dept',
      issueDate: '2024-01-01',
      expiryDate: '2026-06-01',
      verificationStatus: 'Uploaded',
      storagePath: 'student-documents/uid_1/doc_exp/caste.pdf',
      fileName: 'caste.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 180000,
      version: 1,
      isLatestVersion: true,
      previousVersionId: '',
      uploadedAtDisplay: '2024-01-05',
    },
  ];

  assert.equal(computeEffectiveDocumentStatus(docs[1], '2026-12-17'), 'Uploaded');
  assert.equal(computeEffectiveDocumentStatus(docs[2], '2026-12-17'), 'Expired');

  const matches = lookupReusableDocuments(
    ['Income Certificate', 'Caste / Category Certificate', 'Bonafide Student Certificate'],
    docs,
    '2026-12-17'
  );

  assert.equal(matches[0].reusable, true);
  assert.equal(matches[0].matchedDocument?.documentId, 'doc_new');
  assert.equal(matches[1].reusable, false);
  assert.equal(matches[1].effectiveStatus, 'Expired');
  assert.equal(matches[2].effectiveStatus, 'Not Added');

  const metrics = summarizeVaultMetrics(
    docs,
    ['Income Certificate', 'Bonafide Student Certificate'],
    '2026-12-17'
  );
  assert.equal(metrics.totalUploaded, 2);
  assert.equal(metrics.availableCount, 1);
  assert.equal(metrics.expiredCount, 1);
  assert.equal(metrics.missingCount, 1);
});

test('Phase 4: opportunity filtering, window status, and admin validation', () => {
  const opps: Opportunity[] = [
    makeBaseOpp({
      opportunityId: 'opp-1',
      title: 'Demonstration Merit Scholarship',
      openingDate: '2026-12-01',
      closingDate: '2026-12-28',
    }),
    makeBaseOpp({
      opportunityId: 'opp-2',
      opportunityType: 'scheme',
      title: 'Demonstration Karnataka Hostel Scheme',
      schemeCategory: 'Karnataka State Government Schemes',
      educationRequirements: ['Undergraduate', 'Diploma / ITI'],
      courseRequirements: ['All'],
      annualIncomeMax: 250000,
      districtRestrictions: ['All Districts'],
      minAcademicPercentage: 60,
      openingDate: '2027-01-01',
      closingDate: '2027-02-15',
    }),
  ];

  assert.equal(getApplicationWindowStatus('2026-12-01', '2026-12-28', '2026-12-17'), 'Closing Soon');
  assert.equal(getApplicationWindowStatus('2027-01-01', '2027-02-15', '2026-12-17'), 'Upcoming');

  const schemeResults = filterOpportunities(
    opps,
    {
      opportunityType: 'scheme',
      query: 'hostel',
      educationLevel: 'Undergraduate',
      state: 'Karnataka',
      district: '',
      category: 'Karnataka State Government Schemes',
      incomeRange: 'All',
      applicationStatus: 'Upcoming',
      openingAfter: '',
      closingBefore: '',
      sortBy: 'closingDate',
    },
    false,
    '2026-12-17'
  );
  assert.equal(schemeResults.length, 1);
  assert.equal(schemeResults[0].opportunityId, 'opp-2');

  const adminErrors = validateAdminOpportunityFull({
    title: 'Abc',
    description: 'Too short',
    provider: '',
    schemeCategory: '',
    benefits: '',
    openingDate: '2027-02-10',
    closingDate: '2027-01-01',
    officialApplicationUrl: 'javascript:alert(1)',
    officialSourceUrl: 'https://scholarships.gov.in/',
    annualIncomeMax: '-10',
    minAcademicPercentage: '150',
  });
  assert.ok(adminErrors.title);
  assert.ok(adminErrors.officialApplicationUrl);
  assert.ok(adminErrors.closingDate);
  assert.ok(adminErrors.annualIncomeMax);
  assert.ok(adminErrors.minAcademicPercentage);

  const matched = matchOpportunitiesForStudent(opps, makeQualifyingProfile());
  assert.equal(matched.length, 2);
});

test('Phase 5: all 10 deterministic eligibility & document matching scenarios', () => {
  const opp = makeBaseOpp();
  const docs = makeValidDocs();
  const refDate = '2026-12-17';

  // 1. Fully eligible student with valid docs
  const res1 = evaluateEligibility(makeQualifyingProfile(), opp, docs, refDate);
  assert.equal(res1.status, 'LIKELY ELIGIBLE');
  assert.equal(res1.availableDocsCount, 2);
  assert.equal(res1.totalRequiredDocsCount, 2);
  assert.ok(res1.disclaimer.toLowerCase().includes('does not guarantee'));

  // 2. Income exceeds ceiling -> NOT ELIGIBLE
  const p2 = makeQualifyingProfile();
  p2.eligibility.annualFamilyIncome = '450000';
  const res2 = evaluateEligibility(p2, opp, docs, refDate);
  assert.equal(res2.status, 'NOT ELIGIBLE');
  assert.ok(res2.failedRequirements.some((f) => f.includes('income')));

  // 3. Education level or course mismatch -> NOT ELIGIBLE
  const p3 = makeQualifyingProfile();
  p3.education.currentLevel = 'High School';
  const res3 = evaluateEligibility(p3, opp, docs, refDate);
  assert.equal(res3.status, 'NOT ELIGIBLE');
  assert.ok(res3.failedRequirements.some((f) => f.includes('Education level')));

  // 4. Academic marks below cutoff -> NOT ELIGIBLE
  const p4 = makeQualifyingProfile();
  p4.education.previousMarks = '55';
  const res4 = evaluateEligibility(p4, opp, docs, refDate);
  assert.equal(res4.status, 'NOT ELIGIBLE');
  assert.ok(res4.failedRequirements.some((f) => f.includes('marks')));

  // 5. State / District mismatch -> NOT ELIGIBLE
  const p5 = makeQualifyingProfile();
  p5.personal.state = 'Maharashtra';
  const res5 = evaluateEligibility(p5, opp, docs, refDate);
  assert.equal(res5.status, 'NOT ELIGIBLE');
  assert.ok(res5.failedRequirements.some((f) => f.includes('State')));

  // 6. Missing profile information -> MORE INFORMATION REQUIRED (never assumed satisfied!)
  const p6 = makeQualifyingProfile();
  p6.education.previousMarks = '';
  p6.personal.dateOfBirth = '';
  const res6 = evaluateEligibility(p6, opp, docs, refDate);
  assert.equal(res6.status, 'MORE INFORMATION REQUIRED');
  assert.equal(res6.missingInformation.length, 2);

  // 7. Missing required document -> flagged cleanly
  const res7 = evaluateEligibility(makeQualifyingProfile(), opp, [docs[0]], refDate);
  assert.equal(res7.status, 'LIKELY ELIGIBLE');
  assert.deepEqual(res7.missingDocs, ['Previous Examination Marks Card']);

  // 8. Expired required document -> excluded from availableDocsCount
  const expiredInc: VaultDocument = { ...docs[0], expiryDate: '2026-10-01' };
  const res8 = evaluateEligibility(makeQualifyingProfile(), opp, [expiredInc, docs[1]], refDate);
  assert.equal(res8.availableDocsCount, 1);
  assert.deepEqual(res8.expiredOrRejectedDocs, ['Income Certificate']);

  // 9. Issuing authority mismatch -> available false & needsVerification true
  const wrongAuthInc: VaultDocument = { ...docs[0], issuingAuthority: 'School Principal' };
  const res9 = evaluateEligibility(makeQualifyingProfile(), opp, [wrongAuthInc, docs[1]], refDate);
  assert.equal(res9.availableDocsCount, 1);
  assert.equal(res9.documentMatches[0].issuingAuthorityValid, false);

  // 10. Age restriction boundary
  assert.equal(calculateAgeOnDate('2012-01-01', refDate), 14);
  const p10 = makeQualifyingProfile();
  p10.personal.dateOfBirth = '2012-01-01'; // Age 14 < minAge 17
  const res10 = evaluateEligibility(p10, opp, docs, refDate);
  assert.equal(res10.status, 'NOT ELIGIBLE');
  assert.ok(res10.failedRequirements.some((f) => f.includes('Age')));
});

test('Phase 6: recommendations classify Student A/B/C accurately and preserve dismissals', () => {
  const opp = makeBaseOpp();
  const docs = makeValidDocs();

  // Student A -> STRONG POTENTIAL MATCH
  const studentA = makeQualifyingProfile();
  // Student B -> MORE INFORMATION REQUIRED
  const studentB = makeQualifyingProfile();
  studentB.uid = 'uid_b';
  studentB.eligibility.annualFamilyIncome = '';
  // Student C -> NOT MATCHING CURRENT PROFILE
  const studentC = makeQualifyingProfile();
  studentC.uid = 'uid_c';
  studentC.eligibility.annualFamilyIncome = '950000';

  assert.equal(mapEligibilityToRecommendationCategory('LIKELY ELIGIBLE'), 'STRONG POTENTIAL MATCH');
  assert.equal(
    mapEligibilityToRecommendationCategory('MORE INFORMATION REQUIRED'),
    'POSSIBLE MATCH – MORE INFORMATION REQUIRED'
  );
  assert.equal(mapEligibilityToRecommendationCategory('NOT ELIGIBLE'), 'NOT MATCHING CURRENT PROFILE');

  const recsA = generateRecommendationsForStudent(studentA, [opp], docs, [], [], 'backend-matcher', '2026-12-17');
  assert.equal(recsA[0].recommendationCategory, 'STRONG POTENTIAL MATCH');
  assert.equal(recsA[0].notificationEventType, 'new_matching_scholarship');
  assert.equal(recsA[0].notificationReady, true);

  // Dismissal preserved on re-run
  const recsARerun = generateRecommendationsForStudent(
    studentA,
    [opp],
    docs,
    [{ ...recsA[0], dismissed: true }],
    [],
    'backend-matcher',
    '2026-12-17'
  );
  assert.equal(recsARerun[0].dismissed, true);
  assert.equal(recsARerun[0].notificationReady, false);

  const recsB = generateRecommendationsForStudent(studentB, [opp], docs, [], [], 'backend-matcher', '2026-12-17');
  assert.equal(recsB[0].recommendationCategory, 'POSSIBLE MATCH – MORE INFORMATION REQUIRED');

  const recsC = generateRecommendationsForStudent(studentC, [opp], docs, [], [], 'backend-matcher', '2026-12-17');
  assert.equal(recsC[0].recommendationCategory, 'NOT MATCHING CURRENT PROFILE');
  assert.equal(recsC[0].notificationReady, false);
});

test('Phase 7: Save & Track, IST countdowns (no negative numbers), checklists, calendar & deadline sync', () => {
  // IST days remaining
  assert.equal(getIstDaysRemainingInfo('2026-12-17', '2026-12-17').label, 'Deadline today');
  assert.equal(getIstDaysRemainingInfo('2026-12-18', '2026-12-17').label, 'Deadline tomorrow');
  assert.equal(getIstDaysRemainingInfo('2027-01-16', '2026-12-17').label, '30 days remaining');
  assert.equal(getIstDaysRemainingInfo('2026-12-10', '2026-12-17').label, 'Deadline closed');

  const opp = makeBaseOpp({ closingDate: '2027-01-31', deadlineVersion: 1 });
  const profile = makeQualifyingProfile();
  const docs = makeValidDocs();
  const evalRes = evaluateEligibility(profile, opp, docs, '2026-12-17');

  const checklist = buildPreparationChecklist(profile, evalRes, opp);
  assert.ok(checklist.length >= 4);

  const trackedRecord = buildNewTrackedOpportunityRecord({
    uid: 'uid_a',
    opportunity: opp,
    eligibility: evalRes,
    profile,
  });
  assert.equal(trackedRecord.trackingState, 'active');
  assert.equal(trackedRecord.applicationStatus, 'Interested');
  assert.equal(trackedRecord.reminderStatus, 'scheduled');

  const calEvents = buildDeadlineCalendarEvents([opp], [trackedRecord], docs);
  assert.ok(calEvents.some((e) => e.eventType === 'application-open'));
  assert.ok(calEvents.some((e) => e.eventType === 'application-close'));
  assert.ok(calEvents.some((e) => e.eventType === 'reminder'));
  assert.ok(calEvents.some((e) => e.eventType === 'document-expiry'));

  // Admin extends deadline -> tracked record syncs & flags reminder reschedule
  const updatedOpp = makeBaseOpp({ closingDate: '2027-02-28', deadlineVersion: 2 });
  const { updatedList, changedIds } = applyDeadlineSyncToTrackedList([trackedRecord], [updatedOpp]);
  assert.deepEqual(changedIds, ['sch-test-1']);
  assert.equal(updatedList[0].closingDate, '2027-02-28');
  assert.equal(updatedList[0].deadlineVersion, 2);
  assert.equal(updatedList[0].reminderStatus, 'needs-reschedule');
});

test('Phase 8: Resend email & MSG91 SMS payload builders, consent & preference gating', () => {
  const emailPayload = buildResendEmailPayload({
    fromEmail: 'CommunityConnect <alerts@communityconnect.in>',
    toEmail: 'ananya@edu.in',
    subject: 'Deadline Reminder: <Test>',
    studentName: 'Ananya Rao',
    category: 'deadline_reminder',
    headline: '5 Days Remaining',
    bodyLines: ['Submit your application before 31 Jan 2027.'],
    actionLabel: 'Open Portal',
    actionUrl: 'https://scholarships.gov.in/',
  });
  assert.equal(emailPayload.to[0], 'ananya@edu.in');
  assert.ok(emailPayload.html.includes('Ananya Rao'));
  assert.ok(emailPayload.text.includes('5 Days Remaining'));

  const smsPayload = buildMsg91SmsPayload({
    templateId: 'tmpl_cc_123',
    senderId: 'COMCON',
    mobile: '9876543210',
    studentName: 'Ananya',
    category: 'deadline_reminder',
    title: 'Karnataka UG Merit',
    dueDate: '2027-01-31',
    summary: '5 days remaining for submission.',
  });
  assert.equal(smsPayload.template_id, 'tmpl_cc_123');
  assert.equal(smsPayload.recipients[0].mobiles, '919876543210');

  const prefs = createDefaultNotificationPreferences('uid_a', 'ananya@edu.in', '9876543210', false);
  assert.equal(
    isChannelAllowedForStudent('email', 'deadline_reminder', prefs, 'ananya@edu.in').allowed,
    false
  );

  prefs.consentAccepted = true;
  assert.equal(
    isChannelAllowedForStudent('email', 'deadline_reminder', prefs, 'ananya@edu.in').allowed,
    true
  );
  assert.equal(
    isChannelAllowedForStudent('sms', 'deadline_reminder', prefs, '9876543210').allowed,
    false
  );

  prefs.smsEnabled = true;
  prefs.deadlineReminders = false;
  assert.equal(
    isChannelAllowedForStudent('sms', 'deadline_reminder', prefs, '9876543210').allowed,
    false
  );
});

test('Phase 8: 15/5/1 deadline reminders, 30/15/7 doc expiry alerts, deduplication & obsolete cancellation', () => {
  const opp = makeBaseOpp({ closingDate: '2027-01-31', deadlineVersion: 1 });
  const profile = makeQualifyingProfile();
  const docs = makeValidDocs(); // doc_inc expires 2027-03-31
  const evalRes = evaluateEligibility(profile, opp, docs, '2026-12-17');
  const trackedRecord = buildNewTrackedOpportunityRecord({
    uid: 'uid_a',
    opportunity: opp,
    eligibility: evalRes,
    profile,
  });

  const recs = generateRecommendationsForStudent(
    profile,
    [opp],
    docs,
    [],
    [trackedRecord],
    'backend-matcher',
    '2026-12-17'
  );

  const prefs = createDefaultNotificationPreferences('uid_a', 'ananya@edu.in', '9876543210', true);
  prefs.smsEnabled = true;

  const plan = buildStudentNotificationPlan({
    uid: 'uid_a',
    profile,
    preferences: prefs,
    tracked: [trackedRecord],
    documents: docs,
    recommendations: recs,
    existingJobs: [],
    referenceIstIso: '2026-12-17',
  });

  // 3 deadline offsets (15, 5, 1) * 2 channels = 6 deadline jobs
  const deadlineJobs = plan.jobsToUpsert.filter((j) => j.category === 'deadline_reminder');
  assert.equal(deadlineJobs.length, 6);
  assert.deepEqual(
    Array.from(new Set(deadlineJobs.map((j) => j.offsetDays))).sort((a, b) => a - b),
    [1, 5, 15]
  );
  assert.ok(deadlineJobs.some((j) => j.scheduledForIso === '2027-01-16'));
  assert.ok(deadlineJobs.some((j) => j.scheduledForIso === '2027-01-26'));
  assert.ok(deadlineJobs.some((j) => j.scheduledForIso === '2027-01-30'));

  // 3 doc expiry offsets (30, 15, 7) * 2 channels = 6 doc expiry jobs
  const docJobs = plan.jobsToUpsert.filter((j) => j.category === 'document_expiry');
  assert.equal(docJobs.length, 6);
  assert.deepEqual(
    Array.from(new Set(docJobs.map((j) => j.offsetDays))).sort((a, b) => a - b),
    [7, 15, 30]
  );
  assert.ok(docJobs.some((j) => j.scheduledForIso === '2027-03-01'));
  assert.ok(docJobs.some((j) => j.scheduledForIso === '2027-03-16'));
  assert.ok(docJobs.some((j) => j.scheduledForIso === '2027-03-24'));

  // Firestore-safe IDs match ^[a-zA-Z0-9_-]+$
  for (const job of plan.jobsToUpsert) {
    assert.match(job.jobId, /^[a-zA-Z0-9_-]{1,128}$/);
  }
  assert.equal(
    buildSafeJobIdFromDedupeKey('deadline:uid_a:sch-test-1:v1:15d:email'),
    buildSafeJobIdFromDedupeKey('deadline:uid_a:sch-test-1:v1:15d:email')
  );

  // Deduplication: re-running with delivered recommendation job does not overwrite delivered status
  const deliveredRecJob = {
    ...plan.jobsToUpsert.find((j) => j.category === 'new_matching_scholarship')!,
    status: 'delivered' as const,
  };
  const existingWithDelivered = plan.jobsToUpsert.map((j) =>
    j.jobId === deliveredRecJob.jobId ? deliveredRecJob : j
  );

  // Soft-remove tracked item -> all 6 deadline jobs must be cancelled as obsolete
  const removedPlan = buildStudentNotificationPlan({
    uid: 'uid_a',
    profile,
    preferences: prefs,
    tracked: [{ ...trackedRecord, trackingState: 'removed', reminderStatus: 'cancelled' }],
    documents: docs,
    recommendations: recs,
    existingJobs: existingWithDelivered,
    referenceIstIso: '2026-12-17',
  });

  assert.equal(removedPlan.obsoleteJobIds.length, 6);
  const stillDelivered = removedPlan.jobsToUpsert.find(
    (j) => j.jobId === deliveredRecJob.jobId
  );
  assert.equal(stillDelivered?.status, 'delivered');

  const welcomeJob = buildWelcomeNotificationJob({
    uid: 'uid_a',
    profile,
    preferences: prefs,
    referenceIstIso: '2026-12-17',
  });
  assert.ok(welcomeJob);
  assert.equal(welcomeJob?.category, 'welcome');
});

test('Phase 8: failed notification retry backoff & cryptographic Resend/MSG91 webhook verification', () => {
  const prefs = createDefaultNotificationPreferences('uid_a', 'ananya@edu.in', '9876543210', true);
  const welcomeJob = buildWelcomeNotificationJob({
    uid: 'uid_a',
    profile: makeQualifyingProfile(),
    preferences: prefs,
    referenceIstIso: '2026-12-17',
  })!;

  const retry1 = applyDispatchFailureWithRetry(welcomeJob, 'HTTP 502 Bad Gateway', '2026-12-17T09:00:00.000Z');
  assert.equal(retry1.attemptCount, 1);
  assert.equal(retry1.status, 'retrying');
  assert.equal(retry1.nextRetryAtIso, '2026-12-17T09:05:00.000Z');

  const retry2 = applyDispatchFailureWithRetry(retry1, 'Timeout', '2026-12-17T09:05:00.000Z');
  assert.equal(retry2.attemptCount, 2);
  assert.equal(retry2.status, 'retrying');
  assert.equal(retry2.nextRetryAtIso, '2026-12-17T09:35:00.000Z');

  const retry3 = applyDispatchFailureWithRetry(retry2, 'Timeout', '2026-12-17T09:35:00.000Z');
  assert.equal(retry3.attemptCount, 3);
  assert.equal(retry3.status, 'failed');
  assert.equal(retry3.nextRetryAtIso, '');

  // Resend Svix webhook verification
  const secret = 'whsec_dGVzdF9zZWNyZXRfa2V5X2Zvcl9jb21tdW5pdHljb25uZWN0';
  const rawBody = JSON.stringify({ type: 'email.delivered', data: { email_id: 're_123' } });
  const svixId = 'msg_abc123';
  const svixTimestamp = '1797600000';
  const sigHeader = signResendSvixPayload({
    rawBody,
    svixId,
    svixTimestamp,
    webhookSecret: secret,
  });

  const okSvix = verifyResendSvixSignature({
    rawBody,
    svixId,
    svixTimestamp,
    svixSignature: sigHeader,
    webhookSecret: secret,
    nowSeconds: 1797600050,
  });
  assert.equal(okSvix.valid, true);

  const tamperedSvix = verifyResendSvixSignature({
    rawBody: rawBody.replace('re_123', 're_evil'),
    svixId,
    svixTimestamp,
    svixSignature: sigHeader,
    webhookSecret: secret,
    nowSeconds: 1797600050,
  });
  assert.equal(tamperedSvix.valid, false);

  // MSG91 HMAC-SHA256 webhook verification
  const msgSecret = 'msg91_test_secret_987';
  const msgBody = JSON.stringify({ request_id: 'req_456', status: 'DELIVERED' });
  const msgSig = createHmac('sha256', msgSecret).update(msgBody, 'utf8').digest('hex');

  assert.equal(
    verifyMsg91WebhookSignature({
      rawBody: msgBody,
      signatureHeader: `sha256=${msgSig}`,
      webhookSecret: msgSecret,
    }).valid,
    true
  );
  assert.equal(
    verifyMsg91WebhookSignature({
      rawBody: msgBody,
      signatureHeader: 'sha256=deadbeef',
      webhookSecret: msgSecret,
    }).valid,
    false
  );
});

import {
  buildAdminAnalyticsSummary,
  buildAdminAuditLogRecord,
  buildAdminDashboardKpis,
  buildCsvReport,
  canAccessAdminPortal,
  canManageAdminRoles,
  canManageDocumentRequirements,
  canManageOpportunities,
  formatAdminRoleLabel,
  isNotificationJobRetryEligible,
  resolveOpportunityLifecycleDisplay,
} from './adminEngine';
import type {
  DocumentRequirementConfig,
  NotificationJob,
  NotificationLog,
  StudentAccountStatusRecord,
} from '../types';

test('Phase 9: three-role RBAC capability checks and admin lifecycle status resolution', () => {
  assert.equal(formatAdminRoleLabel('student'), 'Student');
  assert.equal(formatAdminRoleLabel('content_admin'), 'Content Administrator');
  assert.equal(formatAdminRoleLabel('super_admin'), 'Super Administrator');

  assert.equal(canAccessAdminPortal('student'), false);
  assert.equal(canAccessAdminPortal('content_admin'), true);
  assert.equal(canAccessAdminPortal('super_admin'), true);

  assert.equal(canManageOpportunities('student'), false);
  assert.equal(canManageDocumentRequirements('content_admin'), true);
  assert.equal(canManageAdminRoles('student'), false);
  assert.equal(canManageAdminRoles('content_admin'), false);
  assert.equal(canManageAdminRoles('super_admin'), true);

  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Draft', publicationStatus: 'draft' })
    ),
    'Draft'
  );
  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Pending Verification', publicationStatus: 'draft' })
    ),
    'Pending Verification'
  );
  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Verified', publicationStatus: 'draft' })
    ),
    'Verified'
  );
  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Verified', publicationStatus: 'published' })
    ),
    'Published'
  );
  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Verified', publicationStatus: 'suspended' })
    ),
    'Suspended'
  );
  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Expired', publicationStatus: 'suspended' })
    ),
    'Expired'
  );
  assert.equal(
    resolveOpportunityLifecycleDisplay(
      makeBaseOpp({ verificationStatus: 'Rejected', publicationStatus: 'suspended' })
    ),
    'Rejected'
  );
});

test('Phase 9: centralized DocumentRequirementConfig aliases, issuing authority & maxValidityMonths sync with reuse & eligibility', () => {
  const docReqs: DocumentRequirementConfig[] = [
    {
      requirementId: 'req-income-1',
      documentType: 'Income Certificate',
      vaultCategory: 'Income Certificates',
      acceptedDocumentTypes: ['Family Income Certificate'],
      defaultIssuingAuthority: 'Tahsildar',
      expiryRequired: true,
      maxValidityMonths: 6,
      validityNote: 'Valid for 6 months from issue date.',
      active: true,
      updatedBy: 'admin@edu.in',
      updatedAtIst: '2026-12-17 10:00 IST',
    },
  ];

  // Alias match: vault doc has type 'Family Income Certificate' issued 2 months ago with valid expiry -> reused
  const recentAliasDoc: VaultDocument = {
    ...makeValidDocs()[0],
    documentName: 'Annual Household Cert',
    documentType: 'Family Income Certificate',
    issueDate: '2026-10-15',
    expiryDate: '2027-03-31',
  };

  const reuseMatches = lookupReusableDocuments(
    ['Income Certificate'],
    [recentAliasDoc],
    '2026-12-17',
    docReqs
  );
  assert.equal(reuseMatches[0].reusable, true);
  assert.equal(reuseMatches[0].matchedDocument?.documentId, recentAliasDoc.documentId);

  // When expiryRequired is true and expiryDate is omitted, reuse requires metadata update
  const missingExpiryReuse = lookupReusableDocuments(
    ['Income Certificate'],
    [{ ...recentAliasDoc, expiryDate: '' }],
    '2026-12-17',
    docReqs
  );
  assert.equal(missingExpiryReuse[0].reusable, false);
  assert.equal(missingExpiryReuse[0].effectiveStatus, 'Needs Verification');

  // Older issueDate exceeding maxValidityMonths (6m) -> treated as Expired
  const staleAliasDoc: VaultDocument = {
    ...recentAliasDoc,
    issueDate: '2026-01-01',
    expiryDate: '2027-03-31',
  };
  const oppNoExplicitAuth = makeBaseOpp({
    issuingAuthorityRequirements: undefined,
  });
  const staleEval = evaluateEligibility(
    makeQualifyingProfile(),
    oppNoExplicitAuth,
    [staleAliasDoc, makeValidDocs()[1]],
    '2026-12-17',
    docReqs
  );
  assert.equal(staleEval.availableDocsCount, 1);
  assert.deepEqual(staleEval.expiredOrRejectedDocs, ['Income Certificate']);

  // Default issuing authority fallback from centralized rule enforced when opp omits authority rule
  const wrongAuthAliasDoc: VaultDocument = {
    ...recentAliasDoc,
    issuingAuthority: 'Private Notary',
  };
  const authEval = evaluateEligibility(
    makeQualifyingProfile(),
    oppNoExplicitAuth,
    [wrongAuthAliasDoc, makeValidDocs()[1]],
    '2026-12-17',
    docReqs
  );
  assert.equal(authEval.documentMatches[0].issuingAuthorityValid, false);
  assert.equal(authEval.documentMatches[0].requiredIssuingAuthority, 'Tahsildar');
});

test('Phase 9: admin KPIs, analytics charts, retry eligibility, audit records & CSV injection protection', () => {
  const s1 = makeQualifyingProfile();
  s1.completionPercentage = 100;
  const s2 = makeQualifyingProfile();
  s2.uid = 'uid_b';
  s2.completionPercentage = 40;

  const accountStatuses: StudentAccountStatusRecord[] = [
    {
      uid: 'uid_b',
      email: 'b@edu.in',
      accountStatus: 'suspended',
      reason: 'Review',
      updatedBy: 'super@edu.in',
      updatedAtIst: '2026-12-17 12:00 IST',
    },
  ];

  const opps: Opportunity[] = [
    makeBaseOpp({
      opportunityId: 's1',
      opportunityType: 'scholarship',
      verificationStatus: 'Verified',
      publicationStatus: 'published',
    }),
    makeBaseOpp({
      opportunityId: 's2',
      opportunityType: 'scheme',
      verificationStatus: 'Pending Verification',
      publicationStatus: 'draft',
    }),
  ];

  const prefs = createDefaultNotificationPreferences('uid_a', 'ananya@edu.in', '9876543210', true);
  const failedJob: NotificationJob = {
    ...buildWelcomeNotificationJob({
      uid: 'uid_a',
      profile: s1,
      preferences: prefs,
      referenceIstIso: '2026-12-17',
    })!,
    status: 'failed',
    attemptCount: 3,
  };
  const pendingJob: NotificationJob = {
    ...failedJob,
    jobId: 'job_pending',
    status: 'scheduled',
    attemptCount: 0,
  };
  const deliveredJob: NotificationJob = {
    ...failedJob,
    jobId: 'job_delivered',
    status: 'delivered',
    attemptCount: 1,
  };

  assert.equal(isNotificationJobRetryEligible(failedJob), true);
  assert.equal(isNotificationJobRetryEligible(deliveredJob), false);

  const logs: NotificationLog[] = [];
  const kpis = buildAdminDashboardKpis({
    students: [s1, s2],
    accountStatuses,
    opportunities: opps,
    trackedApplicationsCount: 5,
    notificationJobs: [failedJob, pendingJob, deliveredJob],
    notificationLogs: logs,
  });

  assert.equal(kpis.totalStudents, 2);
  assert.equal(kpis.activeStudents, 1);
  assert.equal(kpis.totalScholarships, 1);
  assert.equal(kpis.totalSchemes, 1);
  assert.equal(kpis.verifiedOpportunities, 1);
  assert.equal(kpis.pendingVerificationOpportunities, 1);
  assert.equal(kpis.trackedApplications, 5);
  assert.equal(kpis.pendingNotifications, 1);
  assert.equal(kpis.failedNotifications, 1);

  const analytics = buildAdminAnalyticsSummary({
    students: [s1, s2],
    opportunities: opps,
    tracked: [],
    notificationJobs: [failedJob, pendingJob, deliveredJob],
  });
  assert.equal(analytics.profileCompletionBuckets[0].count, 1);
  assert.equal(analytics.profileCompletionBuckets[2].count, 1);

  const audit = buildAdminAuditLogRecord({
    actorUid: 'adm_1',
    actorEmail: 'super@edu.in',
    actorRole: 'super_admin',
    action: 'opportunity_verified',
    targetType: 'opportunity',
    targetId: 's1',
    targetLabel: 'Karnataka Merit',
    summary: 'Verified against official portal.',
  });
  assert.match(audit.logId, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.equal(audit.actorRole, 'super_admin');

  const csv = buildCsvReport(['Name', 'Note'], [['=CMD()', '+42-bad']]);
  assert.ok(csv.includes(`"'=CMD()"`));
  assert.ok(csv.includes(`"'+42-bad"`));
});


