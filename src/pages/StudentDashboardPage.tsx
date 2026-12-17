import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  EyeOff,
  FileWarning,
  FolderOpen,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  AppRoute,
  Opportunity,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { calculateOnboardingCompleteness } from '../utils/profileCompleteness';
import {
  computeEffectiveDocumentStatus,
  summarizeVaultMetrics,
} from '../utils/documentReuse';
import { getIstDaysRemainingInfo } from '../utils/dateIst';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { StatusText } from '../components/ui/StatusText';
import { LoadingRows } from '../components/ui/StateDisplay';

interface StudentDashboardPageProps {
  profile: StudentProfileDoc;
  profileLoading: boolean;
  documents: VaultDocument[];
  opportunities: Opportunity[];
  recommendations: RecommendationRecord[];
  tracked: TrackedOpportunity[];
  recalculating: boolean;
  onRefreshRecommendations: () => Promise<void>;
  onDismissRecommendation: (rec: RecommendationRecord) => Promise<void>;
  onToggleTrack: (opp: Opportunity) => void;
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type RecTab =
  | 'strong'
  | 'scholarships'
  | 'schemes'
  | 'more_info';

export function StudentDashboardPage({
  profile,
  profileLoading,
  documents,
  opportunities,
  recommendations,
  tracked,
  recalculating,
  onRefreshRecommendations,
  onDismissRecommendation,
  onToggleTrack,
  onOpenOpportunity,
  onNavigate,
}: StudentDashboardPageProps) {
  const [recTab, setRecTab] = useState<RecTab>('strong');

  const completeness = calculateOnboardingCompleteness(profile);
  const vaultMetrics = summarizeVaultMetrics(documents);

  const activeTracked = useMemo(
    () => tracked.filter((t) => t.trackingState === 'active'),
    [tracked]
  );
  const activeTrackedIds = useMemo(
    () => new Set(activeTracked.map((t) => t.opportunityId)),
    [activeTracked]
  );

  // Phase 7 KPI metrics
  const trackedScholarships = activeTracked.filter(
    (t) => t.opportunityType === 'scholarship'
  );
  const trackedSchemes = activeTracked.filter((t) => t.opportunityType === 'scheme');
  const inProgressCount = activeTracked.filter((t) =>
    ['Interested', 'Preparing Documents', 'Ready to Apply'].includes(t.applicationStatus)
  ).length;
  const submittedCount = activeTracked.filter((t) =>
    ['Applied', 'Under Review', 'Approved'].includes(t.applicationStatus)
  ).length;
  const prepTasksRemaining = activeTracked.reduce(
    (acc, item) =>
      acc + item.preparationChecklist.filter((step) => !step.completed).length,
    0
  );

  const upcomingDeadlines = useMemo(
    () =>
      [...opportunities]
        .filter((o) => {
          if (o.publicationStatus !== 'published') return false;
          const info = getIstDaysRemainingInfo(o.closingDate);
          return !info.expired && o.closingDate.toLowerCase() !== 'rolling';
        })
        .sort((a, b) => a.closingDate.localeCompare(b.closingDate))
        .slice(0, 5),
    [opportunities]
  );

  const recentlyAddedOpportunities = useMemo(
    () =>
      [...opportunities]
        .filter((o) => o.publicationStatus === 'published')
        .sort((a, b) => b.lastVerifiedDate.localeCompare(a.lastVerifiedDate))
        .slice(0, 4),
    [opportunities]
  );

  // Phase 6 recommendation partitions (confirmed ineligible NEVER recommended positively)
  const visibleRecs = useMemo(
    () =>
      recommendations.filter(
        (r) => !r.dismissed && r.recommendationCategory !== 'NOT MATCHING CURRENT PROFILE'
      ),
    [recommendations]
  );
  const strongMatches = useMemo(
    () =>
      visibleRecs.filter((r) => r.recommendationCategory === 'STRONG POTENTIAL MATCH'),
    [visibleRecs]
  );
  const moreInfoMatches = useMemo(
    () =>
      visibleRecs.filter(
        (r) => r.recommendationCategory === 'POSSIBLE MATCH – MORE INFORMATION REQUIRED'
      ),
    [visibleRecs]
  );
  const recommendedScholarships = useMemo(
    () => visibleRecs.filter((r) => r.opportunityType === 'scholarship'),
    [visibleRecs]
  );
  const recommendedSchemes = useMemo(
    () => visibleRecs.filter((r) => r.opportunityType === 'scheme'),
    [visibleRecs]
  );

  const activeRecList =
    recTab === 'strong'
      ? strongMatches
      : recTab === 'scholarships'
        ? recommendedScholarships
        : recTab === 'schemes'
          ? recommendedSchemes
          : moreInfoMatches;

  const recentlyUpdatedApplications = useMemo(
    () =>
      activeTracked
        .filter((t) => t.statusHistory.length > 0)
        .slice(0, 4),
    [activeTracked]
  );

  return (
    <PortalLayout
      currentRoute="/dashboard"
      pageTitle="Student Dashboard"
      pageSubtitle={`Welcome, ${profile.personal.fullName || 'Student'} · ${profile.education.currentLevel}${profile.personal.state ? ` · ${profile.personal.state}` : ''}`}
      onNavigate={onNavigate}
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={recalculating}
            onClick={onRefreshRecommendations}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh Matches
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('/eligibility')}>
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Eligibility Checker
          </Button>
          <Button size="sm" onClick={() => onNavigate('/tracked')}>
            My Tracked ({activeTracked.length})
          </Button>
        </div>
      }
    >
      {profileLoading ? (
        <LoadingRows rows={4} />
      ) : (
        <div className="space-y-6">
          {/* Phase 7 Application & Preparation Summary Cards + Profile & Vault */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Total Tracked</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {activeTracked.length}
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {trackedScholarships.length} scholarships · {trackedSchemes.length} schemes
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Applications In Progress</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {inProgressCount}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Interested, Preparing, or Ready
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Applications Submitted</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {submittedCount}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Applied, Under Review, or Approved
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Upcoming Deadlines</p>
              <p className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
                {upcomingDeadlines.length}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/calendar')}
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Open IST Calendar
                <ArrowRight className="h-3 w-3" />
              </button>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Prep Tasks Remaining</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {prepTasksRemaining}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/tracked')}
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Manage Checklists
                <ArrowRight className="h-3 w-3" />
              </button>
            </section>
          </div>

          {/* Profile Completion & Document Vault Overview */}
          <div className="grid gap-4 sm:grid-cols-3">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-500">Profile Completion</h2>
                <span className="font-mono text-sm font-bold text-blue-700 tabular-nums">
                  {completeness.percentage}%
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-blue-700 transition-all duration-200"
                  style={{ width: `${completeness.percentage}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/onboarding')}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                {completeness.percentage === 100 ? 'Review Profile' : 'Continue Onboarding'}
              </button>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-500">Available Vault Docs</h2>
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {vaultMetrics.availableCount} / {vaultMetrics.totalUploaded}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/vault')}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Manage Document Vault
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-500">Missing &amp; Expiring Docs</h2>
                <FileWarning className="h-4 w-4 text-amber-700" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {vaultMetrics.missingCount} missing · {vaultMetrics.expiredCount} expired
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/vault')}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Upload Missing Documents
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </section>
          </div>

          {/* Phase 6: Personalized Recommendations Section */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Smart Recommendations for Your Profile
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Generated deterministically from your profile &amp; Document Vault. Confirmed
                  non-eligible records are excluded from positive recommendations.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                loading={recalculating}
                onClick={onRefreshRecommendations}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh Recommendations
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  {
                    key: 'strong',
                    label: `Strong Potential Matches (${strongMatches.length})`,
                  },
                  {
                    key: 'scholarships',
                    label: `Recommended Scholarships (${recommendedScholarships.length})`,
                  },
                  {
                    key: 'schemes',
                    label: `Recommended Government Schemes (${recommendedSchemes.length})`,
                  },
                  {
                    key: 'more_info',
                    label: `More Information Required (${moreInfoMatches.length})`,
                  },
                ] as Array<{ key: RecTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setRecTab(tab.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    recTab === tab.key
                      ? 'border-blue-700 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeRecList.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700 space-y-2">
                <p className="font-semibold text-slate-900">
                  No recommendations in this category yet
                </p>
                <p className="text-xs text-slate-600">
                  Complete your Student Profile or Onboarding Wizard and click Refresh
                  Recommendations to compute strong profile matches.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onNavigate('/profile')}
                >
                  Update Student Profile
                </Button>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {activeRecList.slice(0, 6).map((rec) => {
                  const daysInfo = getIstDaysRemainingInfo(rec.closingDate);
                  const isTracked = activeTrackedIds.has(rec.opportunityId);
                  const oppObj = opportunities.find(
                    (o) => o.opportunityId === rec.opportunityId
                  );

                  return (
                    <article
                      key={rec.opportunityId}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 p-5 space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusText
                            tone={
                              rec.recommendationCategory === 'STRONG POTENTIAL MATCH'
                                ? 'success'
                                : 'warning'
                            }
                            label={rec.recommendationCategory}
                          />
                          <span className="font-mono text-xs tabular-nums text-amber-700 font-semibold">
                            {daysInfo.label}
                          </span>
                        </div>

                        <h3 className="font-display text-base font-bold text-slate-900">
                          {rec.opportunityTitle}
                        </h3>
                        <p className="text-xs font-medium text-blue-700">
                          {rec.opportunityType === 'scholarship'
                            ? 'Scholarship'
                            : 'Government Scheme'}{' '}
                          · {rec.provider}
                        </p>

                        <p className="text-xs text-slate-600">
                          <strong className="text-slate-800">Why matched:</strong>{' '}
                          {rec.matchedRequirements.slice(0, 3).join(', ') ||
                            'Profile details under review'}
                        </p>

                        {rec.missingRequirements.length > 0 && (
                          <p className="text-xs text-amber-800">
                            <strong>Missing profile info:</strong>{' '}
                            {rec.missingRequirements[0]}
                          </p>
                        )}

                        <p className="font-mono text-xs tabular-nums text-slate-700">
                          Docs available: {rec.availableDocuments.length} · Missing:{' '}
                          {rec.missingDocuments.length}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                        <Button
                          size="sm"
                          variant={isTracked ? 'secondary' : 'primary'}
                          onClick={() => oppObj && onToggleTrack(oppObj)}
                        >
                          {isTracked ? (
                            <>
                              <BookmarkCheck className="h-3.5 w-3.5 text-blue-700" />
                              Tracked
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="h-3.5 w-3.5" />
                              SAVE &amp; TRACK
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onNavigate('/eligibility')}
                        >
                          CHECK ELIGIBILITY
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onOpenOpportunity(rec.opportunityId)}
                        >
                          VIEW DETAILS
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Dismiss ${rec.opportunityTitle}`}
                          onClick={() => onDismissRecommendation(rec)}
                        >
                          <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                          Dismiss
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* My Tracked Scholarships & Tracked Government Schemes */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  My Tracked Scholarships ({trackedScholarships.length})
                </h2>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('/tracked')}>
                  Manage All
                </Button>
              </div>
              {trackedScholarships.length === 0 ? (
                <p className="py-5 text-xs text-slate-600">
                  No tracked scholarships yet. Use SAVE &amp; TRACK on recommended
                  scholarships above.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {trackedScholarships.slice(0, 4).map((item) => (
                    <div
                      key={item.opportunityId}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenOpportunity(item.opportunityId)}
                          className="truncate text-left font-semibold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer block max-w-full"
                        >
                          {item.title}
                        </button>
                        <p className="text-slate-500">
                          {item.applicationStatus} ·{' '}
                          {getIstDaysRemainingInfo(item.closingDate).label}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onNavigate('/tracked')}
                      >
                        Progress
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  My Tracked Government Schemes ({trackedSchemes.length})
                </h2>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('/tracked')}>
                  Manage All
                </Button>
              </div>
              {trackedSchemes.length === 0 ? (
                <p className="py-5 text-xs text-slate-600">
                  No tracked government schemes yet. Browse Schemes to save &amp; track
                  state or central benefit programs.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {trackedSchemes.slice(0, 4).map((item) => (
                    <div
                      key={item.opportunityId}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenOpportunity(item.opportunityId)}
                          className="truncate text-left font-semibold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer block max-w-full"
                        >
                          {item.title}
                        </button>
                        <p className="text-slate-500">
                          {item.applicationStatus} ·{' '}
                          {getIstDaysRemainingInfo(item.closingDate).label}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onNavigate('/tracked')}
                      >
                        Progress
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Upcoming Deadlines, Recently Added & Recently Updated Applications */}
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Upcoming Deadlines (IST)
                  </h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('/calendar')}>
                  Calendar
                </Button>
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {upcomingDeadlines.map((item) => (
                  <div key={item.opportunityId} className="py-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenOpportunity(item.opportunityId)}
                      className="font-semibold text-slate-900 hover:text-blue-700 hover:underline text-left cursor-pointer"
                    >
                      {item.title}
                    </button>
                    <p className="mt-0.5 font-mono tabular-nums text-amber-700">
                      {item.closingDate} · {getIstDaysRemainingInfo(item.closingDate).label}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Recently Added Opportunities
                </h2>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('/scholarships')}>
                  Browse
                </Button>
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {recentlyAddedOpportunities.map((item) => (
                  <div key={item.opportunityId} className="py-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenOpportunity(item.opportunityId)}
                      className="font-semibold text-slate-900 hover:text-blue-700 hover:underline text-left cursor-pointer"
                    >
                      {item.title}
                    </button>
                    <p className="mt-0.5 text-slate-500">
                      {item.provider} · Verified {item.lastVerifiedDate}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Recent Vault &amp; Application Updates
                  </h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('/vault')}>
                  Vault
                </Button>
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {recentlyUpdatedApplications.map((appItem) => (
                  <div key={appItem.opportunityId} className="py-2.5 text-xs">
                    <p className="font-semibold text-slate-900">{appItem.title}</p>
                    <p className="text-slate-600">
                      {appItem.applicationStatus} ·{' '}
                      {appItem.statusHistory[0]?.timestampIst}
                    </p>
                  </div>
                ))}
                {vaultMetrics.recentDocuments.slice(0, 2).map((docItem) => {
                  const effective = computeEffectiveDocumentStatus(docItem);
                  return (
                    <div
                      key={docItem.documentId}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <span className="truncate font-medium text-slate-900">
                        {docItem.documentName}
                      </span>
                      <StatusText
                        tone={effective === 'Verified' ? 'success' : 'info'}
                        label={effective}
                      />
                    </div>
                  );
                })}
                {recentlyUpdatedApplications.length === 0 &&
                  vaultMetrics.recentDocuments.length === 0 && (
                    <p className="py-4 text-xs text-slate-500">
                      Track an application or upload certificates to see activity updates.
                    </p>
                  )}
              </div>
            </section>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
