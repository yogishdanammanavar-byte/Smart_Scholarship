import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Calendar,
  CheckSquare,
  ExternalLink,
  FolderLock,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  ApplicationProgressStatus,
  AppRoute,
  Opportunity,
  TrackedOpportunity,
} from '../types';
import { getIstDaysRemainingInfo } from '../utils/dateIst';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { StatusText } from '../components/ui/StatusText';
import { EmptyState } from '../components/ui/StateDisplay';

interface TrackedOpportunitiesPageProps {
  tracked: TrackedOpportunity[];
  opportunities: Opportunity[];
  onUpdateStatus: (
    item: TrackedOpportunity,
    nextStatus: ApplicationProgressStatus,
    note: string
  ) => Promise<void>;
  onSaveNotesAndChecklist: (
    item: TrackedOpportunity,
    updates: {
      notes?: string;
      importantDates?: TrackedOpportunity['importantDates'];
      preparationChecklist?: TrackedOpportunity['preparationChecklist'];
    }
  ) => Promise<void>;
  onSoftRemove: (item: TrackedOpportunity) => Promise<void>;
  onReactivateTrack: (opp: Opportunity) => Promise<void>;
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

const PROGRESS_STATUSES: ApplicationProgressStatus[] = [
  'Interested',
  'Preparing Documents',
  'Ready to Apply',
  'Applied',
  'Under Review',
  'Approved',
  'Rejected',
  'Withdrawn',
];

function getProgressTone(status: ApplicationProgressStatus) {
  if (status === 'Approved' || status === 'Ready to Apply') return 'success' as const;
  if (status === 'Rejected' || status === 'Withdrawn') return 'danger' as const;
  if (status === 'Applied' || status === 'Under Review') return 'info' as const;
  return 'warning' as const;
}

export function TrackedOpportunitiesPage({
  tracked,
  opportunities,
  onUpdateStatus,
  onSaveNotesAndChecklist,
  onSoftRemove,
  onReactivateTrack,
  onOpenOpportunity,
  onNavigate,
}: TrackedOpportunitiesPageProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | ApplicationProgressStatus>(
    'All'
  );
  const [showRemovedHistory, setShowRemovedHistory] = useState(false);
  const [statusNotes, setStatusNotes] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [newMilestoneLabel, setNewMilestoneLabel] = useState<Record<string, string>>({});
  const [newMilestoneDate, setNewMilestoneDate] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeItems = useMemo(
    () => tracked.filter((t) => t.trackingState === 'active'),
    [tracked]
  );
  const removedItems = useMemo(
    () => tracked.filter((t) => t.trackingState === 'removed'),
    [tracked]
  );

  const visibleActive = useMemo(() => {
    if (statusFilter === 'All') return activeItems;
    return activeItems.filter((item) => item.applicationStatus === statusFilter);
  }, [activeItems, statusFilter]);

  const handleToggleChecklistStep = async (
    item: TrackedOpportunity,
    stepId: string
  ) => {
    setBusyId(item.opportunityId);
    const nextChecklist = item.preparationChecklist.map((step) =>
      step.id === stepId ? { ...step, completed: !step.completed } : step
    );
    try {
      await onSaveNotesAndChecklist(item, { preparationChecklist: nextChecklist });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddImportantDate = async (item: TrackedOpportunity) => {
    const label = (newMilestoneLabel[item.opportunityId] ?? '').trim();
    const date = (newMilestoneDate[item.opportunityId] ?? '').trim();
    if (!label || !date) return;
    setBusyId(item.opportunityId);
    try {
      await onSaveNotesAndChecklist(item, {
        importantDates: [...item.importantDates, { label, date }],
      });
      setNewMilestoneLabel((p) => ({ ...p, [item.opportunityId]: '' }));
      setNewMilestoneDate((p) => ({ ...p, [item.opportunityId]: '' }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PortalLayout
      currentRoute="/tracked"
      pageTitle="My Tracked Opportunities"
      pageSubtitle="Track application progress, manage preparation checklists, sync official deadline changes, and store personal milestone notes."
      onNavigate={onNavigate}
      headerAction={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onNavigate('/calendar')}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Deadline Calendar
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => onNavigate('/scholarships')}
          >
            Find More
          </Button>
        </div>
      }
    >
      {/* Status filter pills replaced with clean tabular buttons */}
      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('All')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                statusFilter === 'All'
                  ? 'border-blue-700 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All ({activeItems.length})
            </button>
            {PROGRESS_STATUSES.map((st) => {
              const count = activeItems.filter((i) => i.applicationStatus === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'border-blue-700 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st} ({count})
                </button>
              );
            })}
          </div>

          {removedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRemovedHistory((v) => !v)}
              className="text-xs font-medium text-slate-600 underline hover:text-slate-900 cursor-pointer"
            >
              {showRemovedHistory
                ? 'Hide Removed Audit History'
                : `Show Removed History (${removedItems.length})`}
            </button>
          )}
        </div>
      </section>

      {visibleActive.length === 0 ? (
        <EmptyState
          title="No tracked opportunities in this view"
          description="Click SAVE & TRACK on any scholarship or government scheme to manage checklists, deadlines, and application milestones here."
          actionLabel="Explore Scholarships"
          onAction={() => onNavigate('/scholarships')}
        />
      ) : (
        <div className="space-y-6">
          {visibleActive.map((item) => {
            const daysInfo = getIstDaysRemainingInfo(item.closingDate);
            const checklistDone = item.preparationChecklist.filter(
              (c) => c.completed
            ).length;
            const currentNotes =
              draftNotes[item.opportunityId] !== undefined
                ? draftNotes[item.opportunityId]
                : item.notes;

            return (
              <article
                key={item.opportunityId}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
              >
                {/* Header Row */}
                <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <StatusText
                        tone={getProgressTone(item.applicationStatus)}
                        label={item.applicationStatus}
                      />
                      <span className="text-slate-400">·</span>
                      <StatusText
                        tone={
                          item.eligibilityStatus === 'LIKELY ELIGIBLE'
                            ? 'success'
                            : item.eligibilityStatus === 'NOT ELIGIBLE'
                              ? 'danger'
                              : 'warning'
                        }
                        label={item.eligibilityStatus}
                      />
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {daysInfo.label}
                      </span>
                    </div>

                    <h2 className="mt-2 font-display text-lg font-bold text-slate-900">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      {item.opportunityType === 'scholarship'
                        ? 'Scholarship'
                        : 'Government Scheme'}{' '}
                      · {item.provider} · Saved {item.savedAtIst}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onOpenOpportunity(item.opportunityId)}
                    >
                      View Details
                    </Button>
                    <a
                      href={item.officialApplicationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Open Official Portal
                    </a>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === item.opportunityId}
                      onClick={() => onSoftRemove(item)}
                      className="text-red-700 hover:bg-red-50 hover:text-red-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove from Tracking
                    </Button>
                  </div>
                </div>

                {/* Deadline Update Banner (if Admin modified deadline) */}
                {(item.deadlineChangedNote ||
                  item.reminderStatus === 'needs-reschedule') && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <p className="font-semibold">
                        Official Deadline Updated (Version {item.deadlineVersion})
                      </p>
                      <p className="mt-0.5">
                        {item.deadlineChangedNote ||
                          `Closing date is now ${item.closingDate}. Reminder schedule flagged for recalculation.`}
                      </p>
                    </div>
                  </div>
                )}

                {/* Dates & Reminder Key strip */}
                <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-slate-500">Opening Date (IST)</p>
                    <p className="font-mono font-semibold tabular-nums text-slate-900">
                      {item.openingDate || 'Not announced'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Closing Date (IST)</p>
                    <p className="font-mono font-semibold tabular-nums text-slate-900">
                      {item.closingDate}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Documents Available</p>
                    <p className="font-mono font-semibold tabular-nums text-slate-900">
                      {item.availableDocsCount} / {item.requiredDocsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Reminder Schedule</p>
                    <p className="font-mono font-semibold text-slate-900">
                      {item.reminderStatus}
                    </p>
                  </div>
                </div>

                {/* Progress Control + Checklist + Notes */}
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* Left: Status Update & History */}
                  <div className="space-y-4 lg:col-span-5">
                    <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
                        Update Application Progress
                      </h3>
                      <p className="text-xs text-slate-500">
                        External submissions happen on the official government or
                        provider portal. Record your real progress honestly here.
                      </p>
                      <select
                        aria-label={`Application status for ${item.title}`}
                        value={item.applicationStatus}
                        disabled={busyId === item.opportunityId}
                        onChange={async (e) => {
                          const next = e.target.value as ApplicationProgressStatus;
                          setBusyId(item.opportunityId);
                          try {
                            await onUpdateStatus(
                              item,
                              next,
                              statusNotes[item.opportunityId] ?? ''
                            );
                            setStatusNotes((p) => ({
                              ...p,
                              [item.opportunityId]: '',
                            }));
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                      >
                        {PROGRESS_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        placeholder="Optional status update note (e.g., Application ID)..."
                        value={statusNotes[item.opportunityId] ?? ''}
                        onChange={(e) =>
                          setStatusNotes((p) => ({
                            ...p,
                            [item.opportunityId]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div className="rounded-lg border border-slate-200 p-4">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
                        Status History ({item.statusHistory.length})
                      </h3>
                      <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto text-xs">
                        {item.statusHistory.map((h, idx) => (
                          <li key={`${h.timestampIst}-${idx}`} className="border-b border-slate-100 pb-1.5 last:border-b-0">
                            <span className="font-semibold text-slate-900">
                              {h.status}
                            </span>{' '}
                            <span className="font-mono text-slate-500">
                              · {h.timestampIst}
                            </span>
                            {h.note && <p className="text-slate-600">{h.note}</p>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Right: Preparation Checklist + Personal Notes + Milestones */}
                  <div className="space-y-4 lg:col-span-7">
                    <div className="rounded-lg border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
                          Preparation Checklist ({checklistDone} /{' '}
                          {item.preparationChecklist.length} complete)
                        </h3>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onNavigate('/vault')}
                        >
                          <FolderLock className="h-3.5 w-3.5" aria-hidden="true" />
                          Manage Vault Docs
                        </Button>
                      </div>

                      <div className="mt-3 space-y-2">
                        {item.preparationChecklist.map((step) => (
                          <button
                            key={step.id}
                            type="button"
                            disabled={busyId === item.opportunityId}
                            onClick={() =>
                              handleToggleChecklistStep(item, step.id)
                            }
                            className="flex w-full items-start gap-2.5 rounded-lg border border-slate-200/80 px-3 py-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            {step.completed ? (
                              <CheckSquare className="mt-0.5 h-4 w-4 text-emerald-700 shrink-0" />
                            ) : (
                              <Square className="mt-0.5 h-4 w-4 text-slate-400 shrink-0" />
                            )}
                            <span
                              className={
                                step.completed
                                  ? 'text-slate-500 line-through'
                                  : 'font-medium text-slate-900'
                              }
                            >
                              {step.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Personal Notes & Important Dates */}
                    <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
                        Personal Notes & Important Dates
                      </h3>
                      <textarea
                        rows={2}
                        value={currentNotes}
                        onChange={(e) =>
                          setDraftNotes((p) => ({
                            ...p,
                            [item.opportunityId]: e.target.value,
                          }))
                        }
                        placeholder="Store application reference number, portal instructions, or institute verification notes (never store passwords or OTPs)..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                      />
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyId === item.opportunityId}
                          onClick={async () => {
                            setBusyId(item.opportunityId);
                            try {
                              await onSaveNotesAndChecklist(item, {
                                notes: currentNotes,
                              });
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          Save Notes
                        </Button>
                      </div>

                      {item.importantDates.length > 0 && (
                        <ul className="space-y-1 border-t border-slate-200 pt-2 text-xs">
                          {item.importantDates.map((imp, idx) => (
                            <li
                              key={`${imp.label}-${idx}`}
                              className="flex items-center justify-between text-slate-700"
                            >
                              <span>{imp.label}</span>
                              <span className="font-mono tabular-nums text-slate-900">
                                {imp.date}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                        <input
                          type="text"
                          placeholder="Milestone label (e.g., Bonafide Pickup)"
                          value={newMilestoneLabel[item.opportunityId] ?? ''}
                          onChange={(e) =>
                            setNewMilestoneLabel((p) => ({
                              ...p,
                              [item.opportunityId]: e.target.value,
                            }))
                          }
                          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="date"
                          aria-label="Milestone date"
                          value={newMilestoneDate[item.opportunityId] ?? ''}
                          onChange={(e) =>
                            setNewMilestoneDate((p) => ({
                              ...p,
                              [item.opportunityId]: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleAddImportantDate(item)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Add Date
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Soft-removed Audit History */}
      {showRemovedHistory && removedItems.length > 0 && (
        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-bold text-slate-900">
            Removed Tracking Audit History
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Pending reminders are cancelled on removal while preserving status
            history for your records. You can re-activate tracking anytime.
          </p>
          <div className="mt-4 divide-y divide-slate-200">
            {removedItems.map((rem) => {
              const opp = opportunities.find(
                (o) => o.opportunityId === rem.opportunityId
              );
              return (
                <div
                  key={rem.opportunityId}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {rem.title}
                    </p>
                    <p className="text-xs text-slate-600">
                      Last Status: {rem.applicationStatus} · Reminder:{' '}
                      {rem.reminderStatus}
                    </p>
                  </div>
                  {opp && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onReactivateTrack(opp)}
                    >
                      <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Re-Activate Tracking
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </PortalLayout>
  );
}
