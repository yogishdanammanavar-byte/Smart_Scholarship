export {
  auth,
  db,
  storage,
  firebaseConfig,
  isFirebaseConfigured,
  testFirestoreConnection,
} from './config';
export {
  OperationType,
  handleFirestoreError,
  extractFriendlyFirestoreMessage,
} from './errorHandler';
export {
  registerWithEmail,
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  sendResetPassword,
  resendVerificationEmail,
  refreshCurrentUser,
} from './authService';
export { AuthProvider, useAuth } from './authContext';
export {
  getStudentProfile,
  saveStudentProfile,
  listTrackedOpportunities,
  buildNewTrackedOpportunityRecord,
  saveTrackedOpportunity,
  updateTrackedApplicationProgress,
  updateTrackedDetailsAndChecklist,
  softRemoveTrackedOpportunity,
  applyDeadlineSyncToTrackedList,
  syncTrackedDeadlinesInFirestore,
} from './profileService';
export {
  listStudentDocuments,
  uploadVaultDocument,
  updateVaultDocumentMetadata,
  deleteVaultDocument,
  getPrivateDocumentDownloadUrl,
} from './vaultService';
export {
  fetchPublishedOpportunities,
  fetchAllOpportunitiesForAdmin,
  fetchOpportunityById,
  saveOpportunityAsAdmin,
  updateOpportunityStatusAsAdmin,
  seedDemonstrationRecordsAsAdmin,
} from './opportunityService';
export {
  listEligibilityResults,
  saveEligibilityResult,
  listRecommendations,
  saveRecommendationRecord,
  setRecommendationDismissed,
  recalculateStudentMatchingAndSync,
} from './matchingService';
export {
  fetchOfficialDiscoverySources,
  probeOfficialSourceCandidate,
  listDiscoveredOpportunitiesAsAdmin,
  saveDiscoveredCandidateAsAdmin,
  updateDiscoveredStatusAsAdmin,
} from './discoveryService';
export {
  fetchProviderHealthStatus,
  getUserNotificationPreferences,
  saveUserNotificationPreferences,
  listNotificationJobs,
  listNotificationLogs,
  dispatchNotificationJobViaBackend,
  syncStudentNotificationJobsAndAlerts,
  triggerWelcomeNotificationIfEligible,
} from './notificationService';
export {
  recordAdminAuditLog,
  listAdminAuditLogs,
  fetchDocumentRequirements,
  saveDocumentRequirementAsAdmin,
  deleteDocumentRequirementAsAdmin,
  listStudentProfilesForAdmin,
  listStudentAccountStatusesForAdmin,
  setStudentAccountStatusAsAdmin,
  listTrackedApplicationsForAdmin,
  listAdminMembersForAdmin,
  assignRoleViaBackend,
  listAllNotificationJobsForAdmin,
  listAllNotificationLogsForAdmin,
  retryNotificationJobAsAdmin,
} from './adminService';

