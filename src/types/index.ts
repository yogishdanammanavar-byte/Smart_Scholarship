export type AppRoute =
  | '/'
  | '/about'
  | '/login'
  | '/register'
  | '/onboarding'
  | '/dashboard'
  | '/scholarships'
  | '/schemes'
  | '/opportunity'
  | '/eligibility'
  | '/tracked'
  | '/calendar'
  | '/profile'
  | '/vault'
  | '/notifications'
  | '/admin';

export type DataViewState = 'ready' | 'loading' | 'empty' | 'error';

export type EducationLevel =
  | 'High School'
  | 'Undergraduate'
  | 'Postgraduate'
  | 'Diploma / ITI';

export type ScholarshipCategory =
  | 'Merit-Based'
  | 'Means-Cum-Merit'
  | 'STEM & Research'
  | 'First-Generation'
  | 'Minority & Inclusion';

export type GovernmentSchemeCategory =
  | 'Central Government Schemes'
  | 'Karnataka State Government Schemes'
  | 'Education Schemes'
  | 'Welfare Schemes'
  | 'Financial Assistance Schemes'
  | 'Employment Schemes'
  | 'Women and Child Welfare Schemes'
  | 'Other Citizen Benefit Schemes';

export type OpportunityType = 'scholarship' | 'scheme';

export type OpportunityVerificationStatus =
  | 'Draft'
  | 'Pending Verification'
  | 'Verified'
  | 'Expired'
  | 'Rejected'
  | 'Demonstration Record';

export type PublicationStatus = 'published' | 'draft' | 'suspended';

export interface DeadlineHistoryEntry {
  previousClosingDate: string;
  newClosingDate: string;
  changedAtIst: string;
  changedBy: string;
  deadlineVersion: number;
  note: string;
}

export interface Opportunity {
  opportunityId: string;
  opportunityType: OpportunityType;
  title: string;
  description: string;
  provider: string;
  schemeCategory: ScholarshipCategory | GovernmentSchemeCategory | string;
  educationRequirements: EducationLevel[];
  courseRequirements: string[];
  annualIncomeMax: number;
  categoryRequirements: string[];
  stateRestrictions: string[];
  districtRestrictions: string[];
  minAcademicPercentage: number;
  requiredDocuments: string[];
  benefits: string;
  openingDate: string; // YYYY-MM-DD
  closingDate: string; // YYYY-MM-DD or 'Rolling'
  officialApplicationUrl: string;
  officialSourceUrl: string;
  lastVerifiedDate: string;
  verificationStatus: OpportunityVerificationStatus;
  publicationStatus: PublicationStatus;
  verificationHistory: string[];
  verifiedBy?: string;
  rejectionReason?: string;
  // Phase 5–7 structured eligibility & deadline versioning extensions
  minAge?: number;
  maxAge?: number;
  academicYearRequirements?: string[];
  institutionRestrictions?: string[];
  mandatoryConditions?: string[];
  optionalConditions?: string[];
  alternativeConditions?: string[];
  issuingAuthorityRequirements?: Record<string, string>;
  deadlineVersion?: number;
  deadlineHistory?: DeadlineHistoryEntry[];
  createdAt?: string;
  updatedAt?: string;
}

// ── Phase 5: Deterministic Eligibility & Document Matching ─────────────────
export type EligibilityStatus =
  | 'LIKELY ELIGIBLE'
  | 'NOT ELIGIBLE'
  | 'MORE INFORMATION REQUIRED';

export interface DocumentChecklistMatch {
  requiredType: string;
  vaultDocument: VaultDocument | null;
  status: DocumentVerificationStatus;
  available: boolean;
  needsVerification: boolean;
  expiredOrRejected: boolean;
  issuingAuthorityValid: boolean;
  requiredIssuingAuthority: string;
  note: string;
}

export interface EligibilityEvaluationResult {
  opportunityId: string;
  ownerUid: string;
  status: EligibilityStatus;
  matchedRequirements: string[];
  failedRequirements: string[];
  missingInformation: string[];
  optionalMatches: string[];
  additionalConditions: string[];
  nextRecommendedAction: string;
  disclaimer: string;
  documentMatches: DocumentChecklistMatch[];
  availableDocsCount: number;
  totalRequiredDocsCount: number;
  missingDocs: string[];
  expiredOrRejectedDocs: string[];
  needsVerificationDocs: string[];
  evaluatedAtIst: string;
  profileUpdatedRef: string;
}

// ── Phase 6: Smart Recommendation & Official Discovery ─────────────────────
export type RecommendationCategory =
  | 'STRONG POTENTIAL MATCH'
  | 'POSSIBLE MATCH – MORE INFORMATION REQUIRED'
  | 'NOT MATCHING CURRENT PROFILE';

export type NotificationEventType =
  | 'new_matching_scholarship'
  | 'new_matching_scheme'
  | 'opportunity_update'
  | 'deadline_change';

export interface RecommendationRecord {
  recommendationId: string;
  ownerUid: string;
  opportunityId: string;
  opportunityTitle: string;
  opportunityType: OpportunityType;
  provider: string;
  description: string;
  benefits: string;
  openingDate: string;
  closingDate: string;
  officialSourceUrl: string;
  lastVerifiedDate: string;
  recommendationCategory: RecommendationCategory;
  eligibilityStatus: EligibilityStatus;
  matchedRequirements: string[];
  missingRequirements: string[];
  failedRequirements: string[];
  availableDocuments: string[];
  missingDocuments: string[];
  dismissed: boolean;
  savedTracked: boolean;
  notificationEventType: NotificationEventType;
  notificationReady: boolean;
  dedupeKey: string;
  generatedBy: 'backend-matcher' | 'client-sync';
  generatedAtIst: string;
}

export type DiscoveryVerificationStatus =
  | 'Unverified Discovery'
  | 'Verified & Published'
  | 'Rejected Discovery';

export interface DiscoverySource {
  sourceId: string;
  sourceName: string;
  sourceType: 'National Portal' | 'State Portal' | 'Department Portal' | 'Regulatory Portal';
  officialUrl: string;
  region: string;
  checkMethod: string;
}

export interface DiscoveredOpportunityRecord {
  discoveryId: string;
  opportunityName: string;
  officialUrl: string;
  sourceName: string;
  sourceType: string;
  discoveryDate: string;
  lastCheckedDate: string;
  verificationStatus: DiscoveryVerificationStatus;
  confirmedDeadline: string;
  opportunityType: OpportunityType;
  notes: string;
  promotedOpportunityId?: string;
}

// ── Phase 7: Save & Track, Application Progress, Checklist & Calendar ─────
export type ApplicationProgressStatus =
  | 'Interested'
  | 'Preparing Documents'
  | 'Ready to Apply'
  | 'Applied'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Withdrawn';

export type TrackingState = 'active' | 'removed';

export type ReminderScheduleStatus =
  | 'scheduled'
  | 'needs-reschedule'
  | 'cancelled'
  | 'paused';

export interface ApplicationStatusHistoryEntry {
  status: ApplicationProgressStatus;
  timestampIst: string;
  note: string;
}

export interface PreparationChecklistItem {
  id: string;
  label: string;
  category: 'profile' | 'document' | 'portal';
  completed: boolean;
  docType?: string;
  linkedDocumentId?: string;
}

export interface TrackedImportantDate {
  label: string;
  date: string;
}

export interface TrackedOpportunity {
  opportunityId: string;
  ownerUid: string;
  title: string;
  opportunityType: OpportunityType;
  provider: string;
  openingDate: string;
  closingDate: string;
  originalClosingDate: string;
  deadlineVersion: number;
  deadlineChangedNote: string;
  officialApplicationUrl: string;
  eligibilityStatus: EligibilityStatus;
  availableDocsCount: number;
  requiredDocsCount: number;
  applicationStatus: ApplicationProgressStatus;
  trackingState: TrackingState;
  reminderStatus: ReminderScheduleStatus;
  reminderJobKey: string;
  notes: string;
  importantDates: TrackedImportantDate[];
  statusHistory: ApplicationStatusHistoryEntry[];
  preparationChecklist: PreparationChecklistItem[];
  savedAtIst: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeadlineCalendarEvent {
  id: string;
  dateIso: string; // YYYY-MM-DD in IST
  title: string;
  eventType:
    | 'application-open'
    | 'application-close'
    | 'reminder'
    | 'document-expiry'
    | 'milestone';
  targetRoute: '/opportunity' | '/vault' | '/tracked';
  opportunityId?: string;
  documentId?: string;
  subtitle: string;
}

// ── Phase 2: Multi-Step Student Onboarding & Firestore Profile ─────────────
export interface EducationRecord {
  id: string;
  qualification: string;
  level: EducationLevel;
  course: string;
  institution: string;
  universityOrBoard: string;
  academicYear: string;
  marksPercentage: string;
}

export interface StudentProfileDoc {
  uid: string;
  personal: {
    fullName: string;
    dateOfBirth: string;
    gender: string;
    email: string;
    mobile: string;
    state: string;
    district: string;
    address: string;
    preferredLanguage: string;
  };
  education: {
    highestQualification: string;
    currentLevel: EducationLevel;
    course: string;
    currentYearOrSemester: string;
    academicYear: string;
    institution: string;
    universityOrBoard: string;
    previousMarks: string;
    records: EducationRecord[];
  };
  eligibility: {
    category: string;
    subcategory: string;
    minorityStatus: string;
    disabilityStatus: string;
    annualFamilyIncome: string;
    guardianOccupation: string;
    firstGenerationLearner: boolean;
    otherInfo: string;
  };
  documentChecklist: string[];
  family: {
    householdSize: string;
    earningMembers: string;
    bankAccountSeeded: boolean;
    notes: string;
  };
  consent: {
    termsAccepted: boolean;
    privacyAccepted: boolean;
    consentTimestamp: string;
  };
  completionPercentage: number;
  completionStatus: 'In Progress' | 'Complete';
  createdAt?: unknown;
  updatedAt?: unknown;
  lastUpdatedDisplay?: string;
}

// ── Phase 3: Private Document Vault & Reuse Service ────────────────────────
export type VaultCategory =
  | 'Identity Documents'
  | 'Education Documents'
  | 'Income Certificates'
  | 'Caste and Category Certificates'
  | 'Residence Documents'
  | 'Bank-related Documents'
  | 'Disability Documents'
  | 'Minority Certificates'
  | 'Other Supporting Documents';

export type DocumentVerificationStatus =
  | 'Not Added'
  | 'Uploaded'
  | 'Needs Verification'
  | 'Verified'
  | 'Rejected'
  | 'Expiring Soon'
  | 'Expired'
  | 'Replacement Required';

export interface VaultDocument {
  documentId: string;
  ownerUid: string;
  documentName: string;
  vaultCategory: VaultCategory;
  documentType: string;
  referenceNumber: string;
  issuingAuthority: string;
  issueDate: string;
  expiryDate: string;
  verificationStatus: DocumentVerificationStatus;
  storagePath: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  fileSizeBytes: number;
  version: number;
  isLatestVersion: boolean;
  previousVersionId: string;
  uploadedAt?: unknown;
  updatedAt?: unknown;
  uploadedAtDisplay?: string;
}

export interface DocumentReuseMatch {
  requiredType: string;
  matchedDocument: VaultDocument | null;
  effectiveStatus: DocumentVerificationStatus;
  reusable: boolean;
  needsAction: boolean;
  message: string;
}

export interface ValidationErrors {
  [field: string]: string;
}

// ── Phase 8: Automatic Notification System ────────────────────────────────
export type NotificationChannel = 'email' | 'sms';

export type NotificationCategory =
  | 'welcome'
  | 'new_matching_scholarship'
  | 'new_matching_scheme'
  | 'deadline_reminder'
  | 'document_expiry';

export type NotificationDeliveryStatus =
  | 'scheduled'
  | 'queued'
  | 'retrying'
  | 'sent_to_provider'
  | 'delivered'
  | 'bounced'
  | 'failed'
  | 'cancelled'
  | 'skipped_unconfigured'
  | 'blocked_by_preference';

export interface UserNotificationPreferences {
  uid: string;
  emailEnabled: boolean;
  smsEnabled: boolean;
  scholarshipAlerts: boolean;
  schemeAlerts: boolean;
  deadlineReminders: boolean;
  documentExpiryAlerts: boolean;
  consentAccepted: boolean;
  email: string;
  mobile: string;
  updatedAtIst: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NotificationJob {
  jobId: string;
  ownerUid: string;
  dedupeKey: string;
  category: NotificationCategory;
  channel: NotificationChannel;
  recipient: string;
  subject: string;
  bodyPreview: string;
  templateParams: Record<string, string>;
  opportunityId: string;
  documentId: string;
  offsetDays: number;
  scheduledForIso: string;
  scheduledForIst: string;
  status: NotificationDeliveryStatus;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAtIso: string;
  lastError: string;
  providerMessageId: string;
  cancelReason: string;
  createdAtIst: string;
  updatedAtIst: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NotificationLog {
  logId: string;
  jobId: string;
  ownerUid: string;
  dedupeKey: string;
  category: NotificationCategory;
  channel: NotificationChannel;
  provider: 'resend' | 'msg91' | 'none';
  recipientMasked: string;
  title: string;
  messageSummary: string;
  deliveryStatus: NotificationDeliveryStatus;
  providerMessageId: string;
  providerResponseSummary: string;
  webhookVerified: boolean;
  timestampIst: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NotificationProviderConfigStatus {
  resendConfigured: boolean;
  msg91Configured: boolean;
  resendWebhookConfigured: boolean;
  msg91WebhookConfigured: boolean;
  checkedAtIst: string;
  setupNotes: string[];
}

// ── Phase 9: Admin Roles, Student Status, Document Requirements & Audit Logs ─
export type AdminRole = 'student' | 'content_admin' | 'super_admin';

export interface AdminMemberRecord {
  uid: string;
  email: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  assignedBy?: string;
  updatedAtIst?: string;
}

export type StudentAccountStatus = 'active' | 'suspended';

export interface StudentAccountStatusRecord {
  uid: string;
  email: string;
  accountStatus: StudentAccountStatus;
  reason: string;
  updatedBy: string;
  updatedAtIst: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DocumentRequirementConfig {
  requirementId: string;
  documentType: string;
  vaultCategory: VaultCategory;
  acceptedDocumentTypes: string[];
  defaultIssuingAuthority: string;
  expiryRequired: boolean;
  maxValidityMonths: number;
  validityNote: string;
  active: boolean;
  updatedBy: string;
  updatedAtIst: string;
  createdAt?: string;
  updatedAt?: string;
}

export type AdminAuditAction =
  | 'opportunity_created'
  | 'opportunity_updated'
  | 'opportunity_verified'
  | 'opportunity_published'
  | 'opportunity_suspended'
  | 'opportunity_rejected'
  | 'deadline_updated'
  | 'discovery_verified'
  | 'discovery_rejected'
  | 'student_status_updated'
  | 'admin_role_updated'
  | 'notification_retried'
  | 'document_requirement_saved'
  | 'document_requirement_deleted';

export interface AdminAuditLogRecord {
  logId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: AdminAuditAction;
  targetType:
    | 'opportunity'
    | 'discovery'
    | 'student'
    | 'admin_role'
    | 'notification'
    | 'document_requirement';
  targetId: string;
  targetLabel: string;
  summary: string;
  timestampIst: string;
  createdAt?: string;
}


