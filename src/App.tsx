import { useCallback, useEffect, useState } from 'react';
import type {
  ApplicationProgressStatus,
  AppRoute,
  DocumentRequirementConfig,
  EligibilityEvaluationResult,
  NotificationChannel,
  NotificationJob,
  NotificationLog,
  NotificationProviderConfigStatus,
  Opportunity,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  UserNotificationPreferences,
  VaultDocument,
} from './types';
import { createEmptyStudentProfile } from './utils/profileCompleteness';
import { evaluateEligibility } from './utils/eligibilityEngine';
import {
  buildSafeJobIdFromDedupeKey,
  createDefaultNotificationPreferences,
  getDefaultProviderConfigStatus,
} from './utils/notificationEngine';
import { formatIstDateTime, getIstTodayIso } from './utils/dateIst';
import { DEMONSTRATION_OPPORTUNITIES } from './data/previewData';
import {
  AuthProvider,
  buildNewTrackedOpportunityRecord,
  dispatchNotificationJobViaBackend,
  extractFriendlyFirestoreMessage,
  fetchDocumentRequirements,
  fetchProviderHealthStatus,
  fetchPublishedOpportunities,
  getStudentProfile,
  getUserNotificationPreferences,
  listEligibilityResults,
  listNotificationJobs,
  listNotificationLogs,
  listRecommendations,
  listStudentDocuments,
  listTrackedOpportunities,
  recalculateStudentMatchingAndSync,
  saveRecommendationRecord,
  saveTrackedOpportunity,
  saveUserNotificationPreferences,
  setRecommendationDismissed,
  softRemoveTrackedOpportunity,
  syncStudentNotificationJobsAndAlerts,
  syncTrackedDeadlinesInFirestore,
  triggerWelcomeNotificationIfEligible,
  updateTrackedApplicationProgress,
  updateTrackedDetailsAndChecklist,
  useAuth,
} from './firebase';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { AboutPage } from './pages/AboutPage';
import { LoginPage } from './pages/LoginPage';
import { RegistrationPage } from './pages/RegistrationPage';
import { OnboardingWizardPage } from './pages/OnboardingWizardPage';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { ScholarshipFinderPage } from './pages/ScholarshipFinderPage';
import { GovernmentSchemeFinderPage } from './pages/GovernmentSchemeFinderPage';
import { OpportunityDetailPage } from './pages/OpportunityDetailPage';
import { EligibilityCheckerPage } from './pages/EligibilityCheckerPage';
import { TrackedOpportunitiesPage } from './pages/TrackedOpportunitiesPage';
import { DeadlineCalendarPage } from './pages/DeadlineCalendarPage';
import { StudentProfilePage } from './pages/StudentProfilePage';
import { DocumentVaultPage } from './pages/DocumentVaultPage';
import { NotificationCentrePage } from './pages/NotificationCentrePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/about',
  '/login',
  '/register',
  '/onboarding',
  '/dashboard',
  '/scholarships',
  '/schemes',
  '/opportunity',
  '/eligibility',
  '/tracked',
  '/calendar',
  '/profile',
  '/vault',
  '/notifications',
  '/admin',
];

function parseRouteLocation(pathname: string, search: string): {
  route: AppRoute;
  opportunityId: string;
} {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(search);
  const opportunityId = params.get('id') ?? '';
  if (VALID_ROUTES.includes(normalized as AppRoute)) {
    return { route: normalized as AppRoute, opportunityId };
  }
  return { route: '/', opportunityId: '' };
}

function AppContent() {
  const { user, authReady } = useAuth();
  const [locationState, setLocationState] = useState(() =>
    parseRouteLocation(window.location.pathname, window.location.search)
  );

  // Opportunity directory state
  const [opportunities, setOpportunities] = useState<Opportunity[]>(
    DEMONSTRATION_OPPORTUNITIES
  );
  const [opportunitySource, setOpportunitySource] = useState<
    'firestore' | 'demonstration-fallback'
  >('demonstration-fallback');
  const [opportunitiesLoading, setOpportunitiesLoading] = useState(true);
  const [opportunitiesError, setOpportunitiesError] = useState('');

  // Authenticated student state
  const [profile, setProfile] = useState<StudentProfileDoc>(() =>
    createEmptyStudentProfile()
  );
  const [profileLoading, setProfileLoading] = useState(false);
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [tracked, setTracked] = useState<TrackedOpportunity[]>([]);

  // Phase 5 & Phase 6 state
  const [eligibilityMap, setEligibilityMap] = useState<
    Record<string, EligibilityEvaluationResult>
  >({});
  const [recommendations, setRecommendations] = useState<RecommendationRecord[]>([]);
  const [recalculating, setRecalculating] = useState(false);

  // Phase 9 Centralized Document Requirements
  const [documentRequirements, setDocumentRequirements] = useState<
    DocumentRequirementConfig[]
  >([]);

  // Phase 8 Notification System state
  const [notificationPrefs, setNotificationPrefs] =
    useState<UserNotificationPreferences>(() => createDefaultNotificationPreferences());
  const [notificationJobs, setNotificationJobs] = useState<NotificationJob[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');
  const [notificationsSyncing, setNotificationsSyncing] = useState(false);
  const [providerStatus, setProviderStatus] =
    useState<NotificationProviderConfigStatus>(() => getDefaultProviderConfigStatus());

  const loadOpportunities = useCallback(async () => {
    setOpportunitiesLoading(true);
    setOpportunitiesError('');
    try {
      const res = await fetchPublishedOpportunities();
      setOpportunities(res.items);
      setOpportunitySource(res.source);
    } catch (err) {
      setOpportunitiesError(extractFriendlyFirestoreMessage(err));
    } finally {
      setOpportunitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOpportunities();
    fetchProviderHealthStatus().then(setProviderStatus).catch(() => undefined);
  }, [loadOpportunities]);

  useEffect(() => {
    const onPopState = () => {
      setLocationState(
        parseRouteLocation(window.location.pathname, window.location.search)
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncNotificationsState = useCallback(
    async (overrides?: {
      profile?: StudentProfileDoc;
      preferences?: UserNotificationPreferences;
      tracked?: TrackedOpportunity[];
      documents?: VaultDocument[];
      recommendations?: RecommendationRecord[];
      existingJobs?: NotificationJob[];
      dispatchDueImmediateAlerts?: boolean;
    }) => {
      if (!user) return;
      setNotificationsSyncing(true);
      try {
        const res = await syncStudentNotificationJobsAndAlerts({
          uid: user.uid,
          emailVerified: user.emailVerified,
          profile: overrides?.profile ?? profile,
          preferences: overrides?.preferences ?? notificationPrefs,
          tracked: overrides?.tracked ?? tracked,
          documents: overrides?.documents ?? documents,
          recommendations: overrides?.recommendations ?? recommendations,
          existingJobs: overrides?.existingJobs ?? notificationJobs,
          dispatchDueImmediateAlerts: overrides?.dispatchDueImmediateAlerts ?? false,
        });
        setNotificationJobs(res.jobs);
        if (res.newLogs.length > 0) {
          setNotificationLogs((prev) => [...res.newLogs, ...prev]);
        }
      } finally {
        setNotificationsSyncing(false);
      }
    },
    [
      user,
      profile,
      notificationPrefs,
      tracked,
      documents,
      recommendations,
      notificationJobs,
    ]
  );

  const runRecalculation = useCallback(
    async (overrides?: {
      profile?: StudentProfileDoc;
      documents?: VaultDocument[];
      opportunities?: Opportunity[];
      documentRequirements?: DocumentRequirementConfig[];
      tracked?: TrackedOpportunity[];
      existingRecommendations?: RecommendationRecord[];
    }) => {
      if (!user) return;
      const targetProfile = overrides?.profile ?? profile;
      const targetDocs = overrides?.documents ?? documents;
      const targetOpps = overrides?.opportunities ?? opportunities;
      const targetDocReqs = overrides?.documentRequirements ?? documentRequirements;
      const targetTracked = overrides?.tracked ?? tracked;
      const targetRecs = overrides?.existingRecommendations ?? recommendations;

      setRecalculating(true);
      try {
        const bundle = await recalculateStudentMatchingAndSync({
          uid: user.uid,
          emailVerified: user.emailVerified,
          profile: targetProfile,
          opportunities: targetOpps,
          documents: targetDocs,
          documentRequirements: targetDocReqs,
          existingRecommendations: targetRecs,
          tracked: targetTracked,
          persistToFirestore: true,
          onTrackedChecklistSync: async (opportunityId, nextFields) => {
            const match = targetTracked.find(
              (t) => t.opportunityId === opportunityId
            );
            if (!match) return;
            const updated = await updateTrackedDetailsAndChecklist(
              user.uid,
              match,
              nextFields
            );
            setTracked((prev) =>
              prev.map((item) =>
                item.opportunityId === opportunityId ? updated : item
              )
            );
          },
        });
        setEligibilityMap(bundle.eligibilityMap);
        setRecommendations(bundle.recommendations);

        await syncNotificationsState({
          profile: targetProfile,
          documents: targetDocs,
          tracked: targetTracked,
          recommendations: bundle.recommendations,
          dispatchDueImmediateAlerts: true,
        });
      } finally {
        setRecalculating(false);
      }
    },
    [
      user,
      profile,
      documents,
      opportunities,
      documentRequirements,
      tracked,
      recommendations,
      syncNotificationsState,
    ]
  );

  // Load user's Firestore profile, documents, tracked opportunities, notifications, and matching snapshots
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(createEmptyStudentProfile());
      setDocuments([]);
      setTracked([]);
      setEligibilityMap({});
      setRecommendations([]);
      setNotificationPrefs(createDefaultNotificationPreferences());
      setNotificationJobs([]);
      setNotificationLogs([]);
      setNotificationsError('');
      return;
    }

    let active = true;
    setProfileLoading(true);
    setDocsLoading(true);
    setNotificationsLoading(true);
    setNotificationsError('');

    Promise.all([
      getStudentProfile(user.uid).catch(() => null),
      listStudentDocuments(user.uid).catch(() => []),
      listTrackedOpportunities(user.uid).catch(() => []),
      listEligibilityResults(user.uid).catch(() => []),
      listRecommendations(user.uid).catch(() => []),
      getUserNotificationPreferences(
        user.uid,
        user.email || '',
        '',
        true
      ).catch(() =>
        createDefaultNotificationPreferences(user.uid, user.email || '', '', true)
      ),
      listNotificationJobs(user.uid).catch(() => []),
      listNotificationLogs(user.uid).catch(() => []),
      fetchDocumentRequirements().catch(() => []),
    ])
      .then(
        async ([
          loadedProfile,
          loadedDocs,
          loadedTracked,
          loadedElig,
          loadedRecs,
          loadedPrefs,
          loadedJobs,
          loadedLogs,
          loadedDocReqs,
        ]) => {
          if (!active) return;

          const resolvedProfile =
            loadedProfile ??
            createEmptyStudentProfile(
              user.uid,
              user.displayName || '',
              user.email || '',
              ''
            );

          const resolvedPrefs: UserNotificationPreferences = {
            ...loadedPrefs,
            email: loadedPrefs.email || resolvedProfile.personal.email || user.email || '',
            mobile: loadedPrefs.mobile || resolvedProfile.personal.mobile || '',
            consentAccepted:
              loadedPrefs.consentAccepted ||
              Boolean(
                resolvedProfile.consent.termsAccepted &&
                  resolvedProfile.consent.privacyAccepted
              ),
          };

          setProfile(resolvedProfile);
          setDocuments(loadedDocs);
          setDocumentRequirements(loadedDocReqs);
          setNotificationPrefs(resolvedPrefs);
          setNotificationJobs(loadedJobs);
          setNotificationLogs(loadedLogs);

          const syncedTracked = user.emailVerified
            ? await syncTrackedDeadlinesInFirestore(
                user.uid,
                loadedTracked,
                opportunities
              ).catch(() => loadedTracked)
            : loadedTracked;
          if (!active) return;

          setTracked(syncedTracked);

          const initialEligMap: Record<string, EligibilityEvaluationResult> = {};
          for (const item of loadedElig) {
            initialEligMap[item.opportunityId] = item;
          }
          setEligibilityMap(initialEligMap);
          setRecommendations(loadedRecs);
          setProfileLoading(false);
          setDocsLoading(false);
          setNotificationsLoading(false);

          const bundle = await recalculateStudentMatchingAndSync({
            uid: user.uid,
            emailVerified: user.emailVerified,
            profile: resolvedProfile,
            opportunities,
            documents: loadedDocs,
            documentRequirements: loadedDocReqs,
            existingRecommendations: loadedRecs,
            tracked: syncedTracked,
            persistToFirestore: user.emailVerified,
          });
          if (!active) return;
          setEligibilityMap(bundle.eligibilityMap);
          setRecommendations(bundle.recommendations);

          const notifSync = await syncStudentNotificationJobsAndAlerts({
            uid: user.uid,
            emailVerified: user.emailVerified,
            profile: resolvedProfile,
            preferences: resolvedPrefs,
            tracked: syncedTracked,
            documents: loadedDocs,
            recommendations: bundle.recommendations,
            existingJobs: loadedJobs,
            dispatchDueImmediateAlerts: false,
          }).catch(() => ({ jobs: loadedJobs, newLogs: [] }));
          if (!active) return;
          setNotificationJobs(notifSync.jobs);
          if (notifSync.newLogs.length > 0) {
            setNotificationLogs((prev) => [...notifSync.newLogs, ...prev]);
          }

          if (loadedProfile && user.emailVerified) {
            const welcomeRes = await triggerWelcomeNotificationIfEligible({
              uid: user.uid,
              emailVerified: user.emailVerified,
              profile: resolvedProfile,
              preferences: resolvedPrefs,
              existingJobs: notifSync.jobs,
            }).catch(() => ({} as { job?: NotificationJob; log?: NotificationLog }));
            if (!active) return;
            if (welcomeRes.job) {
              setNotificationJobs((prev) => [
                welcomeRes.job!,
                ...prev.filter((j) => j.jobId !== welcomeRes.job!.jobId),
              ]);
            }
            if (welcomeRes.log) {
              setNotificationLogs((prev) => [welcomeRes.log!, ...prev]);
            }
          }
        }
      )
      .catch((err) => {
        if (!active) return;
        setNotificationsError(extractFriendlyFirestoreMessage(err));
        setProfileLoading(false);
        setDocsLoading(false);
        setNotificationsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, user, opportunities]);

  const navigate = useCallback((nextRoute: AppRoute) => {
    const url = nextRoute;
    window.history.pushState({}, '', url);
    setLocationState({ route: nextRoute, opportunityId: '' });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openOpportunity = useCallback((opportunityId: string) => {
    const url = `/opportunity?id=${encodeURIComponent(opportunityId)}`;
    window.history.pushState({}, '', url);
    setLocationState({ route: '/opportunity', opportunityId });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleToggleTrack = async (opp: Opportunity) => {
    if (!user) {
      navigate('/login');
      return;
    }

    const existing = tracked.find((t) => t.opportunityId === opp.opportunityId);
    const isCurrentlyActive = existing?.trackingState === 'active';

    if (isCurrentlyActive && existing) {
      try {
        const updatedRemoved = await softRemoveTrackedOpportunity(user.uid, existing);
        const nextTracked = tracked.map((t) =>
          t.opportunityId === opp.opportunityId ? updatedRemoved : t
        );
        setTracked(nextTracked);
        void syncNotificationsState({ tracked: nextTracked });
      } catch {
        const refreshed = await listTrackedOpportunities(user.uid).catch(() => []);
        setTracked(refreshed);
      }
    } else {
      const evalRes =
        eligibilityMap[opp.opportunityId] ??
        evaluateEligibility(
          profile,
          opp,
          documents,
          getIstTodayIso(),
          documentRequirements
        );
      const record = buildNewTrackedOpportunityRecord({
        uid: user.uid,
        opportunity: opp,
        eligibility: evalRes,
        profile,
        existing,
      });

      const nextTracked = [
        record,
        ...tracked.filter((t) => t.opportunityId !== opp.opportunityId),
      ];
      setTracked(nextTracked);

      try {
        await saveTrackedOpportunity(user.uid, record);
        const recMatch = recommendations.find(
          (r) => r.opportunityId === opp.opportunityId
        );
        if (recMatch && user.emailVerified) {
          const nextRec = { ...recMatch, savedTracked: true };
          setRecommendations((prev) =>
            prev.map((r) => (r.opportunityId === opp.opportunityId ? nextRec : r))
          );
          await saveRecommendationRecord(user.uid, nextRec).catch(() => undefined);
        }
        void syncNotificationsState({ tracked: nextTracked });
      } catch {
        const refreshed = await listTrackedOpportunities(user.uid).catch(() => []);
        setTracked(refreshed);
      }
    }
  };

  const handleUpdateTrackedStatus = async (
    item: TrackedOpportunity,
    nextStatus: ApplicationProgressStatus,
    note: string
  ) => {
    if (!user) return;
    const updated = await updateTrackedApplicationProgress(
      user.uid,
      item,
      nextStatus,
      note
    );
    const nextTracked = tracked.map((t) =>
      t.opportunityId === item.opportunityId ? updated : t
    );
    setTracked(nextTracked);
    void syncNotificationsState({ tracked: nextTracked });
  };

  const handleUpdateTrackedChecklistNotes = async (
    item: TrackedOpportunity,
    updates: {
      notes?: string;
      importantDates?: TrackedOpportunity['importantDates'];
      preparationChecklist?: TrackedOpportunity['preparationChecklist'];
    }
  ) => {
    if (!user) return;
    const updated = await updateTrackedDetailsAndChecklist(
      user.uid,
      item,
      updates
    );
    setTracked((prev) =>
      prev.map((t) => (t.opportunityId === item.opportunityId ? updated : t))
    );
  };

  const handleSoftRemoveTracked = async (item: TrackedOpportunity) => {
    if (!user) return;
    const updated = await softRemoveTrackedOpportunity(user.uid, item);
    const nextTracked = tracked.map((t) =>
      t.opportunityId === item.opportunityId ? updated : t
    );
    setTracked(nextTracked);
    void syncNotificationsState({ tracked: nextTracked });
    const recMatch = recommendations.find(
      (r) => r.opportunityId === item.opportunityId
    );
    if (recMatch && user.emailVerified) {
      const nextRec = { ...recMatch, savedTracked: false };
      setRecommendations((prev) =>
        prev.map((r) => (r.opportunityId === item.opportunityId ? nextRec : r))
      );
      await saveRecommendationRecord(user.uid, nextRec).catch(() => undefined);
    }
  };

  const handleDismissRecommendation = async (rec: RecommendationRecord) => {
    if (!user) return;
    const nextRec: RecommendationRecord = {
      ...rec,
      dismissed: true,
      notificationReady: false,
    };
    setRecommendations((prev) =>
      prev.map((r) => (r.opportunityId === rec.opportunityId ? nextRec : r))
    );
    if (user.emailVerified) {
      await setRecommendationDismissed(user.uid, rec, true).catch(() => undefined);
    }
  };

  const handleDocumentsMutated = (nextDocs: VaultDocument[]) => {
    setDocuments(nextDocs);
    void runRecalculation({ documents: nextDocs });
  };

  const handleSaveNotificationPrefs = async (next: UserNotificationPreferences) => {
    if (!user) return;
    const saved = await saveUserNotificationPreferences(user.uid, next);
    setNotificationPrefs(saved);
    await syncNotificationsState({ preferences: saved });
  };

  const handleSendTestNotification = async (
    channel: NotificationChannel
  ): Promise<NotificationLog | null> => {
    if (!user) return null;
    const recipient =
      channel === 'email'
        ? notificationPrefs.email || profile.personal.email || user.email || ''
        : notificationPrefs.mobile || profile.personal.mobile || '';
    const todayIst = getIstTodayIso();
    const nowIst = formatIstDateTime();
    const dedupeKey = `manual_check:${user.uid}:${channel}:${Date.now()}`;
    const testJob: NotificationJob = {
      jobId: buildSafeJobIdFromDedupeKey(dedupeKey),
      ownerUid: user.uid,
      dedupeKey,
      category: channel === 'email' ? 'welcome' : 'deadline_reminder',
      channel,
      recipient,
      subject:
        channel === 'email'
          ? 'CommunityConnect Email Notification Verification'
          : 'CommunityConnect SMS Reminder Verification',
      bodyPreview:
        'Manual verification check from CommunityConnect Notification Centre.',
      templateParams: {
        studentName: profile.personal.fullName || 'Student',
        title: 'Notification Channel Check',
        dueDate: todayIst,
      },
      opportunityId: '',
      documentId: '',
      offsetDays: 0,
      scheduledForIso: todayIst,
      scheduledForIst: nowIst,
      status: 'scheduled',
      attemptCount: 0,
      maxAttempts: 3,
      nextRetryAtIso: '',
      lastError: '',
      providerMessageId: '',
      cancelReason: '',
      createdAtIst: nowIst,
      updatedAtIst: nowIst,
    };

    const result = await dispatchNotificationJobViaBackend({
      job: testJob,
      preferences: notificationPrefs,
      profile,
    });
    setNotificationJobs((prev) => [
      result.job,
      ...prev.filter((j) => j.jobId !== result.job.jobId),
    ]);
    setNotificationLogs((prev) => [result.log, ...prev]);
    return result.log;
  };

  const handleRefreshNotificationCentre = () => {
    if (!user) return;
    setNotificationsLoading(true);
    setNotificationsError('');
    Promise.all([
      fetchProviderHealthStatus(),
      listNotificationJobs(user.uid),
      listNotificationLogs(user.uid),
    ])
      .then(([status, jobsList, logsList]) => {
        setProviderStatus(status);
        setNotificationJobs(jobsList);
        setNotificationLogs(logsList);
      })
      .catch((err) => {
        setNotificationsError(extractFriendlyFirestoreMessage(err));
      })
      .finally(() => {
        setNotificationsLoading(false);
      });
  };

  const { route, opportunityId } = locationState;

  switch (route) {
    case '/':
      return (
        <LandingPage
          opportunities={opportunities}
          onOpenOpportunity={openOpportunity}
          onNavigate={navigate}
        />
      );
    case '/about':
      return <AboutPage onNavigate={navigate} />;
    case '/login':
      return <LoginPage onNavigate={navigate} />;
    case '/register':
      return (
        <RegistrationPage
          onBootstrapProfile={(draft) => setProfile(draft)}
          onNavigate={navigate}
        />
      );
    case '/onboarding':
      return (
        <ProtectedRoute
          currentRoute="/onboarding"
          pageTitle="Student Onboarding"
          onNavigate={navigate}
        >
          <OnboardingWizardPage
            profile={profile}
            onUpdateProfile={setProfile}
            onProfileSaved={(saved) => void runRecalculation({ profile: saved })}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/dashboard':
      return (
        <ProtectedRoute
          currentRoute="/dashboard"
          pageTitle="Student Dashboard"
          onNavigate={navigate}
        >
          <StudentDashboardPage
            profile={profile}
            profileLoading={profileLoading}
            documents={documents}
            opportunities={opportunities}
            recommendations={recommendations}
            tracked={tracked}
            recalculating={recalculating}
            onRefreshRecommendations={() => runRecalculation()}
            onDismissRecommendation={handleDismissRecommendation}
            onToggleTrack={handleToggleTrack}
            onOpenOpportunity={openOpportunity}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/eligibility':
      return (
        <ProtectedRoute
          currentRoute="/eligibility"
          pageTitle="Smart Eligibility Checker"
          onNavigate={navigate}
        >
          <EligibilityCheckerPage
            profile={profile}
            documents={documents}
            opportunities={opportunities}
            eligibilityMap={eligibilityMap}
            tracked={tracked}
            recalculating={recalculating}
            onRecalculate={() => runRecalculation()}
            onToggleTrack={handleToggleTrack}
            onOpenOpportunity={openOpportunity}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/tracked':
      return (
        <ProtectedRoute
          currentRoute="/tracked"
          pageTitle="My Tracked Opportunities"
          onNavigate={navigate}
        >
          <TrackedOpportunitiesPage
            tracked={tracked}
            opportunities={opportunities}
            onUpdateStatus={handleUpdateTrackedStatus}
            onSaveNotesAndChecklist={handleUpdateTrackedChecklistNotes}
            onSoftRemove={handleSoftRemoveTracked}
            onReactivateTrack={handleToggleTrack}
            onOpenOpportunity={openOpportunity}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/calendar':
      return (
        <ProtectedRoute
          currentRoute="/calendar"
          pageTitle="Deadline Calendar"
          onNavigate={navigate}
        >
          <DeadlineCalendarPage
            opportunities={opportunities}
            tracked={tracked}
            documents={documents}
            onOpenOpportunity={openOpportunity}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/scholarships':
      return (
        <ScholarshipFinderPage
          opportunities={opportunities}
          dataSource={opportunitySource}
          loading={opportunitiesLoading}
          loadError={opportunitiesError}
          onRetry={loadOpportunities}
          tracked={tracked}
          onToggleTrack={handleToggleTrack}
          onOpenOpportunity={openOpportunity}
          onNavigate={navigate}
        />
      );
    case '/schemes':
      return (
        <GovernmentSchemeFinderPage
          opportunities={opportunities}
          dataSource={opportunitySource}
          loading={opportunitiesLoading}
          loadError={opportunitiesError}
          onRetry={loadOpportunities}
          tracked={tracked}
          onToggleTrack={handleToggleTrack}
          onOpenOpportunity={openOpportunity}
          onNavigate={navigate}
        />
      );
    case '/opportunity':
      return (
        <OpportunityDetailPage
          opportunityId={opportunityId}
          opportunities={opportunities}
          profile={user ? profile : undefined}
          eligibilityResult={
            user ? eligibilityMap[opportunityId] : undefined
          }
          documents={documents}
          documentRequirements={documentRequirements}
          tracked={tracked}
          onToggleTrack={handleToggleTrack}
          onNavigate={navigate}
        />
      );
    case '/profile':
      return (
        <ProtectedRoute
          currentRoute="/profile"
          pageTitle="Student Profile"
          onNavigate={navigate}
        >
          <StudentProfilePage
            profile={profile}
            onUpdateProfile={setProfile}
            onProfileSaved={(saved) => void runRecalculation({ profile: saved })}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/vault':
      return (
        <ProtectedRoute
          currentRoute="/vault"
          pageTitle="My Document Vault"
          onNavigate={navigate}
        >
          <DocumentVaultPage
            documents={documents}
            loading={docsLoading}
            onDocumentsChange={handleDocumentsMutated}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/notifications':
      return (
        <ProtectedRoute
          currentRoute="/notifications"
          pageTitle="Notification Centre"
          onNavigate={navigate}
        >
          <NotificationCentrePage
            profile={profile}
            preferences={notificationPrefs}
            jobs={notificationJobs}
            logs={notificationLogs}
            providerStatus={providerStatus}
            loading={notificationsLoading}
            loadError={notificationsError}
            syncing={notificationsSyncing}
            onSavePreferences={handleSaveNotificationPrefs}
            onSyncSchedule={() => syncNotificationsState({ dispatchDueImmediateAlerts: true })}
            onSendTestNotification={handleSendTestNotification}
            onRetryLoad={handleRefreshNotificationCentre}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    case '/admin':
      return (
        <ProtectedRoute
          currentRoute="/admin"
          pageTitle="Admin Dashboard"
          requireAdmin
          onNavigate={navigate}
        >
          <AdminDashboardPage
            onOpportunitiesUpdated={loadOpportunities}
            onDocumentRequirementsUpdated={(reqs) => {
              setDocumentRequirements(reqs);
              void runRecalculation({ documentRequirements: reqs });
            }}
            onOpenOpportunity={openOpportunity}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      );
    default:
      return (
        <LandingPage
          opportunities={opportunities}
          onOpenOpportunity={openOpportunity}
          onNavigate={navigate}
        />
      );
  }
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
