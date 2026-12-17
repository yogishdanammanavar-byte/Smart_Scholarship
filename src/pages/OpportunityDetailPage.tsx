import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  FolderCheck,
  History,
  ShieldCheck,
} from 'lucide-react';
import type {
  AppRoute,
  DocumentRequirementConfig,
  EligibilityEvaluationResult,
  Opportunity,
  StudentProfileDoc,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { lookupReusableDocuments } from '../utils/documentReuse';
import { evaluateEligibility } from '../utils/eligibilityEngine';
import { getIstDaysRemainingInfo, getIstTodayIso } from '../utils/dateIst';
import { getApplicationWindowStatus } from '../utils/filtering';
import { isSafeHttpUrl } from '../utils/validation';
import { fetchOpportunityById, useAuth } from '../firebase';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { EmptyState, LoadingRows, PhaseNotice } from '../components/ui/StateDisplay';
import { StatusText } from '../components/ui/StatusText';

interface OpportunityDetailPageProps {
  opportunityId: string;
  opportunities: Opportunity[];
  profile?: StudentProfileDoc;
  eligibilityResult?: EligibilityEvaluationResult;
  documents: VaultDocument[];
  documentRequirements?: DocumentRequirementConfig[];
  tracked: TrackedOpportunity[];
  onToggleTrack: (opp: Opportunity) => void;
  onNavigate: (route: AppRoute) => void;
}

export function OpportunityDetailPage({
  opportunityId,
  opportunities,
  profile,
  eligibilityResult,
  documents,
  documentRequirements = [],
  tracked,
  onToggleTrack,
  onNavigate,
}: OpportunityDetailPageProps) {
  const { user } = useAuth();
  const [opportunity, setOpportunity] = useState<Opportunity | null>(() =>
    opportunities.find((o) => o.opportunityId === opportunityId) ?? null
  );
  const [loading, setLoading] = useState<boolean>(!opportunity && Boolean(opportunityId));

  useEffect(() => {
    const inMemory = opportunities.find((o) => o.opportunityId === opportunityId);
    if (inMemory) {
      setOpportunity(inMemory);
      setLoading(false);
      return;
    }
    if (!opportunityId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    fetchOpportunityById(opportunityId)
      .then((found) => {
        if (active) setOpportunity(found);
      })
      .catch(() => {
        if (active) setOpportunity(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [opportunityId, opportunities]);

  const backRoute: AppRoute =
    opportunity?.opportunityType === 'scheme' ? '/schemes' : '/scholarships';

  if (loading) {
    return (
      <PortalLayout
        currentRoute="/opportunity"
        pageTitle="Opportunity Details"
        pageSubtitle="Loading eligibility criteria and document reuse status..."
        onNavigate={onNavigate}
      >
        <LoadingRows rows={3} />
      </PortalLayout>
    );
  }

  if (!opportunity) {
    return (
      <PortalLayout
        currentRoute="/opportunity"
        pageTitle="Opportunity Not Found"
        pageSubtitle="The requested scholarship or scheme could not be found."
        onNavigate={onNavigate}
      >
        <EmptyState
          title="Opportunity record unavailable"
          description="This listing may have been unpublished or removed by an administrator."
          actionLabel="Browse Scholarships"
          onAction={() => onNavigate('/scholarships')}
        />
      </PortalLayout>
    );
  }

  const isTracked = tracked.some(
    (t) => t.opportunityId === opportunity.opportunityId && t.trackingState === 'active'
  );
  const windowStatus = getApplicationWindowStatus(
    opportunity.openingDate,
    opportunity.closingDate
  );
  const daysInfo = getIstDaysRemainingInfo(opportunity.closingDate);
  const computedEligibility =
    eligibilityResult ??
    (profile
      ? evaluateEligibility(
          profile,
          opportunity,
          documents,
          getIstTodayIso(),
          documentRequirements
        )
      : null);

  const reuseMatches = lookupReusableDocuments(
    opportunity.requiredDocuments,
    documents,
    getIstTodayIso(),
    documentRequirements
  );
  const reusableCount = reuseMatches.filter((m) => m.reusable).length;
  const actionNeededCount = reuseMatches.filter((m) => !m.reusable).length;

  const safeApplyUrl =
    opportunity.officialApplicationUrl && isSafeHttpUrl(opportunity.officialApplicationUrl)
      ? opportunity.officialApplicationUrl
      : '';
  const safeSourceUrl =
    opportunity.officialSourceUrl && isSafeHttpUrl(opportunity.officialSourceUrl)
      ? opportunity.officialSourceUrl
      : '';

  return (
    <PortalLayout
      currentRoute="/opportunity"
      pageTitle={opportunity.title}
      pageSubtitle={`${opportunity.provider} · ${opportunity.schemeCategory}`}
      onNavigate={onNavigate}
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => onNavigate(backRoute)}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Directory
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onNavigate('/eligibility')}
          >
            Check Eligibility
          </Button>
          <Button
            size="sm"
            variant={isTracked ? 'secondary' : 'primary'}
            onClick={() => onToggleTrack(opportunity)}
          >
            {isTracked ? (
              <>
                <BookmarkCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
                Tracked
              </>
            ) : (
              <>
                <Bookmark className="h-4 w-4" aria-hidden="true" />
                SAVE &amp; TRACK
              </>
            )}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {opportunity.verificationStatus === 'Demonstration Record' && (
          <PhaseNotice
            title="Demonstration Record — Verify on Official Portal"
            body="This entry is clearly labelled as a Demonstration Record for testing eligibility views, filters, and Document Reuse lookups. Always confirm live guidelines on the official portal links below."
          />
        )}

        {/* Top Summary Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="font-semibold capitalize text-slate-900">
                {opportunity.opportunityType === 'scheme'
                  ? 'Government Scheme'
                  : 'Scholarship'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{opportunity.schemeCategory}</span>
              <span aria-hidden="true">·</span>
              <span>Window: {windowStatus}</span>
            </div>

            <StatusText
              tone={
                opportunity.verificationStatus === 'Verified'
                  ? 'success'
                  : opportunity.verificationStatus === 'Expired' ||
                      opportunity.verificationStatus === 'Rejected'
                    ? 'danger'
                    : opportunity.verificationStatus === 'Pending Verification' ||
                        opportunity.verificationStatus === 'Draft'
                      ? 'warning'
                      : 'info'
              }
              label={`Verification Status: ${opportunity.verificationStatus}`}
            />
          </div>

          <p className="text-sm leading-relaxed text-slate-700">
            {opportunity.description}
          </p>

          <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <p className="text-slate-500">Opening Date</p>
              <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {opportunity.openingDate || 'Not specified'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Closing Date (IST)</p>
              <p className="mt-1 font-mono font-semibold text-amber-700 tabular-nums">
                {opportunity.closingDate} ({daysInfo.label})
              </p>
            </div>
            <div>
              <p className="text-slate-500">Last Verified Date</p>
              <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {opportunity.lastVerifiedDate || '—'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Income Ceiling</p>
              <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {opportunity.annualIncomeMax > 0
                  ? `Up to ₹${opportunity.annualIncomeMax.toLocaleString('en-IN')}`
                  : 'No fixed cap'}
              </p>
            </div>
          </div>

          {user && computedEligibility && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Your Eligibility Preview:
                  </span>
                  <StatusText
                    tone={
                      computedEligibility.status === 'LIKELY ELIGIBLE'
                        ? 'success'
                        : computedEligibility.status === 'NOT ELIGIBLE'
                          ? 'danger'
                          : 'warning'
                    }
                    label={computedEligibility.status}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-700">
                  {computedEligibility.nextRecommendedAction}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onNavigate('/eligibility')}
              >
                Full Eligibility Breakdown
              </Button>
            </div>
          )}

          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Benefits &amp; Support Summary
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
              {opportunity.benefits}
            </p>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Structured Eligibility Requirements */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Structured Eligibility Requirements
              </h2>
            </div>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Education Levels</dt>
                <dd className="text-right font-medium text-slate-900">
                  {opportunity.educationRequirements.join(', ') || 'All Levels'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Eligible Courses</dt>
                <dd className="text-right font-medium text-slate-900">
                  {opportunity.courseRequirements.join(', ') || 'All Recognized Courses'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Category Eligibility</dt>
                <dd className="text-right font-medium text-slate-900">
                  {opportunity.categoryRequirements.join(', ') || 'All Categories'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">State Applicability</dt>
                <dd className="text-right font-medium text-slate-900">
                  {opportunity.stateRestrictions.join(', ') || 'All States & UTs'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">District Coverage</dt>
                <dd className="text-right font-medium text-slate-900">
                  {opportunity.districtRestrictions.join(', ') || 'All Districts'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Minimum Marks</dt>
                <dd className="text-right font-mono font-semibold text-slate-900 tabular-nums">
                  {opportunity.minAcademicPercentage > 0
                    ? `${opportunity.minAcademicPercentage}%`
                    : 'No minimum cutoff listed'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Required Documents + Phase 3 Document Reuse Lookup */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FolderCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Document Reuse Readiness
                </h2>
              </div>
              {user && (
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                  {reusableCount}/{reuseMatches.length} reusable
                </span>
              )}
            </div>

            {!user ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-sm text-slate-700 space-y-3">
                <p>
                  Sign in to check which of the {opportunity.requiredDocuments.length}{' '}
                  required certificates are already stored and valid in your private My
                  Document Vault.
                </p>
                <Button size="sm" onClick={() => onNavigate('/login')}>
                  Sign In to Check Your Vault
                </Button>
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                {actionNeededCount === 0
                  ? 'All required certificates are already available in your private Document Vault — zero duplicate uploads needed.'
                  : `${reusableCount} certificate(s) can be reused directly; ${actionNeededCount} missing, expired, or flagged certificate(s) need attention.`}
              </p>
            )}

            <div className="divide-y divide-slate-100">
              {reuseMatches.map((match) => (
                <div key={match.requiredType} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {user && match.reusable ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileWarning
                          className="h-4 w-4 shrink-0 text-amber-700"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {match.requiredType}
                      </span>
                    </div>

                    {user && (
                      <StatusText
                        tone={
                          match.effectiveStatus === 'Verified'
                            ? 'success'
                            : match.effectiveStatus === 'Expired' ||
                                match.effectiveStatus === 'Rejected'
                              ? 'danger'
                              : match.effectiveStatus === 'Expiring Soon' ||
                                  match.effectiveStatus === 'Replacement Required'
                                ? 'warning'
                                : 'info'
                        }
                        label={match.effectiveStatus}
                      />
                    )}
                  </div>

                  {user && (
                    <p className="pl-6 text-xs text-slate-600">{match.message}</p>
                  )}
                </div>
              ))}
            </div>

            {user && actionNeededCount > 0 && (
              <div className="pt-2">
                <Button size="sm" variant="secondary" onClick={() => onNavigate('/vault')}>
                  Upload Missing / Expired Certificates in Vault
                </Button>
              </div>
            )}
          </section>
        </div>

        {/* Official Portals & Verification History */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Official Application &amp; Source Links
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              CommunityConnect routes you directly to verified government or trust entry
              portals without third-party scraping or fabricated application forms.
            </p>
            <div className="flex flex-wrap gap-3">
              {safeApplyUrl && (
                <a
                  href={safeApplyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Open Official Application Portal
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
              {safeSourceUrl && (
                <a
                  href={safeSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Official Source Circular
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Verification Audit History
              </h2>
            </div>
            {opportunity.verificationHistory.length === 0 ? (
              <p className="text-xs text-slate-500">
                No audit log entries recorded yet.
              </p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-700 list-disc pl-5">
                {opportunity.verificationHistory.map((entry, idx) => (
                  <li key={`${entry}-${idx}`}>{entry}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PortalLayout>
  );
}
