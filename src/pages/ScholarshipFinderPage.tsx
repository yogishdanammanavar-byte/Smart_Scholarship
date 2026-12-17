import { useState } from 'react';
import { Bookmark, BookmarkCheck, Eye, Search } from 'lucide-react';
import type {
  AppRoute,
  Opportunity,
  TrackedOpportunity,
} from '../types';
import {
  filterOpportunities,
  getApplicationWindowStatus,
  type ApplicationStatusFilter,
  type OpportunityFilters,
} from '../utils/filtering';
import { getIstDaysRemainingInfo } from '../utils/dateIst';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { SelectField, TextField } from '../components/ui/FormField';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PhaseNotice,
} from '../components/ui/StateDisplay';
import { StatusText } from '../components/ui/StatusText';

interface ScholarshipFinderPageProps {
  opportunities: Opportunity[];
  dataSource: 'firestore' | 'demonstration-fallback';
  loading: boolean;
  loadError: string;
  onRetry: () => void;
  tracked: TrackedOpportunity[];
  onToggleTrack: (opp: Opportunity) => void;
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

const DEFAULT_FILTERS: OpportunityFilters = {
  opportunityType: 'scholarship',
  query: '',
  educationLevel: 'All',
  state: 'All',
  district: '',
  category: 'All',
  incomeRange: 'All',
  applicationStatus: 'All',
  openingAfter: '',
  closingBefore: '',
  sortBy: 'closingDate',
};

export function ScholarshipFinderPage({
  opportunities,
  dataSource,
  loading,
  loadError,
  onRetry,
  tracked,
  onToggleTrack,
  onOpenOpportunity,
  onNavigate,
}: ScholarshipFinderPageProps) {
  const [filters, setFilters] = useState<OpportunityFilters>(DEFAULT_FILTERS);

  const activeTrackedIds = new Set(
    tracked.filter((t) => t.trackingState === 'active').map((t) => t.opportunityId)
  );
  const scholarshipsTotal = opportunities.filter(
    (o) => o.publicationStatus === 'published' && o.opportunityType === 'scholarship'
  ).length;
  const filtered = filterOpportunities(opportunities, filters);

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  return (
    <PortalLayout
      currentRoute="/scholarships"
      pageTitle="Scholarship Finder"
      pageSubtitle="Search merit, means-cum-merit, STEM, and inclusion scholarships by education level, state, district, income range, and application dates."
      onNavigate={onNavigate}
      headerAction={
        <Button size="sm" variant="secondary" onClick={() => onNavigate('/tracked')}>
          My Tracked ({activeTrackedIds.size})
        </Button>
      }
    >
      <div className="space-y-6">
        {dataSource === 'demonstration-fallback' && (
          <PhaseNotice
            title="Showing clearly labelled Demonstration Records"
            body="No published live scholarship documents are currently stored in Firestore /opportunities yet. Demonstration Records remain visible so you can test search, filters, Document Reuse checks, and tracking."
          />
        )}

        {/* Filter Bar */}
        <section
          aria-label="Scholarship filters"
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <TextField
              id="scholarship-search"
              label="Search keyword"
              placeholder="Title, provider, course..."
              value={filters.query}
              onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))}
            />

            <SelectField
              id="scholarship-category"
              label="Category"
              value={filters.category}
              onChange={(e) => setFilters((p) => ({ ...p, category: e.target.value }))}
              options={[
                { value: 'All', label: 'All Categories' },
                { value: 'Merit-Based', label: 'Merit-Based' },
                { value: 'Means-Cum-Merit', label: 'Means-Cum-Merit' },
                { value: 'STEM & Research', label: 'STEM & Research' },
                { value: 'First-Generation', label: 'First-Generation' },
                { value: 'Minority & Inclusion', label: 'Minority & Inclusion' },
              ]}
            />

            <SelectField
              id="scholarship-level"
              label="Education Level"
              value={filters.educationLevel}
              onChange={(e) =>
                setFilters((p) => ({ ...p, educationLevel: e.target.value }))
              }
              options={[
                { value: 'All', label: 'All Levels' },
                { value: 'High School', label: 'High School' },
                { value: 'Undergraduate', label: 'Undergraduate' },
                { value: 'Postgraduate', label: 'Postgraduate' },
                { value: 'Diploma / ITI', label: 'Diploma / ITI' },
              ]}
            />

            <SelectField
              id="scholarship-state"
              label="State"
              value={filters.state}
              onChange={(e) => setFilters((p) => ({ ...p, state: e.target.value }))}
              options={[
                { value: 'All', label: 'All States & UTs' },
                { value: 'Karnataka', label: 'Karnataka' },
                { value: 'Maharashtra', label: 'Maharashtra' },
                { value: 'Tamil Nadu', label: 'Tamil Nadu' },
                { value: 'Delhi', label: 'Delhi' },
                { value: 'Gujarat', label: 'Gujarat' },
                { value: 'West Bengal', label: 'West Bengal' },
              ]}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <TextField
              id="scholarship-district"
              label="District"
              placeholder="e.g. Bengaluru Urban"
              value={filters.district}
              onChange={(e) => setFilters((p) => ({ ...p, district: e.target.value }))}
            />

            <SelectField
              id="scholarship-income"
              label="Income Range"
              value={filters.incomeRange}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  incomeRange: e.target.value as OpportunityFilters['incomeRange'],
                }))
              }
              options={[
                { value: 'All', label: 'Any Income' },
                { value: '250000', label: 'Supports ₹2.5L+' },
                { value: '500000', label: 'Supports ₹5.0L+' },
                { value: '800000', label: 'Supports ₹8.0L+' },
              ]}
            />

            <SelectField
              id="scholarship-status"
              label="Application Status"
              value={filters.applicationStatus}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  applicationStatus: e.target.value as ApplicationStatusFilter,
                }))
              }
              options={[
                { value: 'All', label: 'All Windows' },
                { value: 'Open', label: 'Open' },
                { value: 'Closing Soon', label: 'Closing Soon' },
                { value: 'Upcoming', label: 'Upcoming' },
                { value: 'Expired', label: 'Expired' },
              ]}
            />

            <TextField
              id="scholarship-opening-after"
              label="Opens On / After"
              type="date"
              value={filters.openingAfter}
              onChange={(e) =>
                setFilters((p) => ({ ...p, openingAfter: e.target.value }))
              }
            />

            <TextField
              id="scholarship-closing-before"
              label="Closes On / Before"
              type="date"
              value={filters.closingBefore}
              onChange={(e) =>
                setFilters((p) => ({ ...p, closingBefore: e.target.value }))
              }
            />

            <SelectField
              id="scholarship-sort"
              label="Sort By"
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  sortBy: e.target.value as OpportunityFilters['sortBy'],
                }))
              }
              options={[
                { value: 'closingDate', label: 'Earliest Closing Date' },
                { value: 'recentlyAdded', label: 'Recently Added' },
                { value: 'title', label: 'Alphabetical (A–Z)' },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="tabular-nums">
                Showing {filtered.length} of {scholarshipsTotal} published scholarships
              </span>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        </section>

        {loading && <LoadingRows rows={3} />}

        {!loading && loadError && <ErrorState description={loadError} onRetry={onRetry} />}

        {!loading && !loadError && filtered.length === 0 && (
          <EmptyState
            title="No scholarships match your current filters"
            description="Try clearing your keyword, district, or deadline range filters to view more scholarships."
            actionLabel="Reset Filters"
            onAction={resetFilters}
          />
        )}

        {!loading && !loadError && filtered.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((item) => {
              const isTracked = activeTrackedIds.has(item.opportunityId);
              const windowStatus = getApplicationWindowStatus(
                item.openingDate,
                item.closingDate
              );
              const daysInfo = getIstDaysRemainingInfo(item.closingDate);
              return (
                <article
                  key={item.opportunityId}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs text-slate-500 min-w-0">
                        <span>{item.schemeCategory}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{item.educationRequirements.join(', ') || 'All Levels'}</span>
                        {item.minAcademicPercentage > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums">
                              Min {item.minAcademicPercentage}%
                            </span>
                          </>
                        )}
                      </p>
                      <StatusText
                        tone={
                          item.verificationStatus === 'Verified'
                            ? 'success'
                            : item.verificationStatus === 'Expired' ||
                                item.verificationStatus === 'Rejected'
                              ? 'danger'
                              : item.verificationStatus === 'Pending Verification' ||
                                  item.verificationStatus === 'Draft'
                                ? 'warning'
                                : 'info'
                        }
                        label={item.verificationStatus}
                      />
                    </div>

                    <h2 className="mt-2 font-display text-lg font-bold text-slate-900 leading-snug">
                      <button
                        type="button"
                        onClick={() => onOpenOpportunity(item.opportunityId)}
                        className="text-left hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        {item.title}
                      </button>
                    </h2>
                    <p className="mt-1 text-xs font-medium text-blue-700">{item.provider}</p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {item.annualIncomeMax > 0
                          ? `Income ≤ ₹${item.annualIncomeMax.toLocaleString('en-IN')}`
                          : 'No fixed income ceiling'}
                        {' · '}
                        {windowStatus}
                      </span>
                      <span className="font-mono text-amber-700 font-medium tabular-nums">
                        {item.closingDate} ({daysInfo.label})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        variant={isTracked ? 'secondary' : 'primary'}
                        size="sm"
                        onClick={() => onToggleTrack(item)}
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

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onNavigate('/eligibility')}
                      >
                        Check Eligibility
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenOpportunity(item.opportunityId)}
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        View Details
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
