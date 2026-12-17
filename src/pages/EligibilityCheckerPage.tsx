import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileWarning,
  HelpCircle,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import type {
  AppRoute,
  EligibilityEvaluationResult,
  EligibilityStatus,
  Opportunity,
  StudentProfileDoc,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { evaluateEligibility } from '../utils/eligibilityEngine';
import { getIstDaysRemainingInfo } from '../utils/dateIst';
import { getPrivateDocumentDownloadUrl } from '../firebase';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { StatusText } from '../components/ui/StatusText';
import { EmptyState } from '../components/ui/StateDisplay';

interface EligibilityCheckerPageProps {
  profile: StudentProfileDoc;
  documents: VaultDocument[];
  opportunities: Opportunity[];
  eligibilityMap: Record<string, EligibilityEvaluationResult>;
  tracked: TrackedOpportunity[];
  recalculating: boolean;
  onRecalculate: () => Promise<void>;
  onToggleTrack: (opp: Opportunity) => Promise<void>;
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type StatusFilter = 'All' | EligibilityStatus;

function statusToTone(status: EligibilityStatus) {
  if (status === 'LIKELY ELIGIBLE') return 'success' as const;
  if (status === 'NOT ELIGIBLE') return 'danger' as const;
  return 'warning' as const;
}

export function EligibilityCheckerPage({
  profile,
  documents,
  opportunities,
  eligibilityMap,
  tracked,
  recalculating,
  onRecalculate,
  onToggleTrack,
  onOpenOpportunity,
  onNavigate,
}: EligibilityCheckerPageProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'scholarship' | 'scheme'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [docActionError, setDocActionError] = useState('');

  const activeTrackedIds = useMemo(
    () =>
      new Set(
        tracked.filter((t) => t.trackingState === 'active').map((t) => t.opportunityId)
      ),
    [tracked]
  );

  const evaluations = useMemo(() => {
    const published = opportunities.filter((o) => o.publicationStatus === 'published');
    return published.map((opp) => {
      const cached = eligibilityMap[opp.opportunityId];
      const evaluation =
        cached && cached.documentMatches && cached.documentMatches.length > 0
          ? cached
          : evaluateEligibility(profile, opp, documents);
      return { opp, evaluation };
    });
  }, [opportunities, eligibilityMap, profile, documents]);

  const counts = useMemo(() => {
    return {
      all: evaluations.length,
      likely: evaluations.filter((e) => e.evaluation.status === 'LIKELY ELIGIBLE').length,
      moreInfo: evaluations.filter(
        (e) => e.evaluation.status === 'MORE INFORMATION REQUIRED'
      ).length,
      notEligible: evaluations.filter((e) => e.evaluation.status === 'NOT ELIGIBLE')
        .length,
    };
  }, [evaluations]);

  const filtered = useMemo(() => {
    return evaluations.filter(({ opp, evaluation }) => {
      if (statusFilter !== 'All' && evaluation.status !== statusFilter) return false;
      if (typeFilter !== 'all' && opp.opportunityType !== typeFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${opp.title} ${opp.provider} ${opp.schemeCategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evaluations, statusFilter, typeFilter, searchTerm]);

  const activeSelection =
    filtered.find((f) => f.opp.opportunityId === selectedId) ?? filtered[0] ?? null;

  const handleViewVaultFile = async (docRecord: VaultDocument) => {
    setDocActionError('');
    setOpeningDocId(docRecord.documentId);
    try {
      const url = await getPrivateDocumentDownloadUrl(docRecord.storagePath);
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    } catch {
      setDocActionError(
        'Document file preview requires an active Firebase Storage session. You can manage it directly in My Document Vault.'
      );
    } finally {
      setOpeningDocId(null);
    }
  };

  return (
    <PortalLayout
      currentRoute="/eligibility"
      pageTitle="Smart Eligibility Checker"
      pageSubtitle="Deterministic rule-based matching using your saved student profile and Document Vault — no repeated questions and no assumed missing criteria."
      onNavigate={onNavigate}
      headerAction={
        <Button
          size="sm"
          variant="secondary"
          loading={recalculating}
          onClick={onRecalculate}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Recalculate Matches
        </Button>
      }
    >
      {/* Summary metrics strip */}
      <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total Checked
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {counts.all}
          </p>
          <p className="mt-1 text-xs text-slate-600">Published opportunities</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Likely Eligible
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {counts.likely}
          </p>
          <p className="mt-1 text-xs text-slate-600">All known criteria met</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            More Info Required
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
            {counts.moreInfo}
          </p>
          <p className="mt-1 text-xs text-slate-600">Needs profile fields</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-red-700">
            Not Eligible
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-700">
            {counts.notEligible}
          </p>
          <p className="mt-1 text-xs text-slate-600">Rule mismatch identified</p>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { value: 'All', label: `All (${counts.all})` },
                { value: 'LIKELY ELIGIBLE', label: `Likely Eligible (${counts.likely})` },
                {
                  value: 'MORE INFORMATION REQUIRED',
                  label: `More Info Required (${counts.moreInfo})`,
                },
                { value: 'NOT ELIGIBLE', label: `Not Eligible (${counts.notEligible})` },
              ] as Array<{ value: StatusFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  statusFilter === tab.value
                    ? 'border-blue-700 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label="Filter by opportunity type"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'all' | 'scholarship' | 'scheme')
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">Scholarships & Schemes</option>
              <option value="scholarship">Scholarships Only</option>
              <option value="scheme">Government Schemes Only</option>
            </select>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search opportunity or provider..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 sm:w-64"
              />
            </div>
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching records for this filter"
          description="Adjust your status filter or complete additional student profile details to inspect your eligibility across all published programs."
          actionLabel="Open Student Profile"
          onAction={() => onNavigate('/profile')}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left selector list */}
          <div className="space-y-3 lg:col-span-5">
            {filtered.map(({ opp, evaluation }) => {
              const isSelected = activeSelection?.opp.opportunityId === opp.opportunityId;
              const daysInfo = getIstDaysRemainingInfo(opp.closingDate);
              return (
                <button
                  key={opp.opportunityId}
                  type="button"
                  onClick={() => setSelectedId(opp.opportunityId)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-700 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusText
                      tone={statusToTone(evaluation.status)}
                      label={evaluation.status}
                    />
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {daysInfo.label}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-sm font-bold text-slate-900">
                    {opp.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {opp.opportunityType === 'scholarship'
                      ? 'Scholarship'
                      : 'Government Scheme'}{' '}
                    · {opp.provider}
                  </p>
                  <p className="mt-2 font-mono text-xs tabular-nums text-slate-700">
                    Documents: {evaluation.availableDocsCount} of{' '}
                    {evaluation.totalRequiredDocsCount} available
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right detail explanation panel */}
          {activeSelection && (
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
                <div className="border-b border-slate-200 pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <StatusText
                      tone={statusToTone(activeSelection.evaluation.status)}
                      label={activeSelection.evaluation.status}
                    />
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      Evaluated {activeSelection.evaluation.evaluatedAtIst}
                    </span>
                  </div>

                  <h2 className="mt-2 font-display text-lg font-bold text-slate-900">
                    {activeSelection.opp.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {activeSelection.opp.provider} · {activeSelection.opp.schemeCategory}{' '}
                    · Deadline: {activeSelection.opp.closingDate} (
                    {getIstDaysRemainingInfo(activeSelection.opp.closingDate).label})
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={
                        activeTrackedIds.has(activeSelection.opp.opportunityId)
                          ? 'secondary'
                          : 'primary'
                      }
                      onClick={() => onToggleTrack(activeSelection.opp)}
                    >
                      {activeTrackedIds.has(activeSelection.opp.opportunityId) ? (
                        <>
                          <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Tracked
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          SAVE & TRACK
                        </>
                      )}
                    </Button>

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onOpenOpportunity(activeSelection.opp.opportunityId)}
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      View Opportunity Details
                    </Button>
                  </div>
                </div>

                {/* Next recommended action + Disclaimer */}
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-900">
                    Next Recommended Action
                  </p>
                  <p className="mt-1 text-sm text-slate-800">
                    {activeSelection.evaluation.nextRecommendedAction}
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    {activeSelection.evaluation.disclaimer}
                  </p>
                </div>

                {/* Rule-by-rule breakdown */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Matched Criteria ({activeSelection.evaluation.matchedRequirements.length})
                    </div>
                    {activeSelection.evaluation.matchedRequirements.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No matched rules recorded yet.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                        {activeSelection.evaluation.matchedRequirements.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-700">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      Failed Criteria ({activeSelection.evaluation.failedRequirements.length})
                    </div>
                    {activeSelection.evaluation.failedRequirements.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No disqualifying criteria detected from your current profile.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs text-red-800">
                        {activeSelection.evaluation.failedRequirements.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {activeSelection.evaluation.missingInformation.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
                        <HelpCircle className="h-4 w-4" aria-hidden="true" />
                        Missing Student Information (
                        {activeSelection.evaluation.missingInformation.length})
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onNavigate('/profile')}
                      >
                        Update Profile
                      </Button>
                    </div>
                    <ul className="mt-2 space-y-1 text-xs text-amber-900">
                      {activeSelection.evaluation.missingInformation.map((item) => (
                        <li key={item}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeSelection.evaluation.additionalConditions.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Additional, Optional & Alternative Conditions
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-700">
                      {activeSelection.evaluation.additionalConditions.map((cond) => (
                        <li key={cond}>• {cond}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Personalized Document Checklist */}
                <div className="border-t border-slate-200 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Required Document Checklist
                      </h3>
                      <p className="font-mono text-xs tabular-nums text-slate-600">
                        {activeSelection.evaluation.availableDocsCount} of{' '}
                        {activeSelection.evaluation.totalRequiredDocsCount} required
                        document categories are available in your Vault
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onNavigate('/vault')}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      Open Document Vault
                    </Button>
                  </div>

                  {docActionError && (
                    <p className="mt-2 text-xs text-amber-800">{docActionError}</p>
                  )}

                  <div className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
                    {activeSelection.evaluation.documentMatches.map((match) => (
                      <div
                        key={match.requiredType}
                        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {match.available ? (
                              <FileCheck2
                                className="h-4 w-4 text-emerald-700 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <FileWarning
                                className="h-4 w-4 text-amber-700 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="text-xs font-semibold text-slate-900">
                              {match.requiredType}
                            </span>
                            <StatusText
                              tone={
                                match.available
                                  ? match.needsVerification
                                    ? 'info'
                                    : 'success'
                                  : match.expiredOrRejected
                                    ? 'danger'
                                    : 'warning'
                              }
                              label={match.status}
                            />
                          </div>
                          <p className="mt-1 text-xs text-slate-600">{match.note}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {match.vaultDocument && (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={openingDocId === match.vaultDocument.documentId}
                              onClick={() => handleViewVaultFile(match.vaultDocument!)}
                            >
                              View Vault File
                            </Button>
                          )}
                          {!match.available && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => onNavigate('/vault')}
                            >
                              Upload Missing
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </PortalLayout>
  );
}
