import { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileWarning,
  Flag,
} from 'lucide-react';
import type {
  AppRoute,
  DeadlineCalendarEvent,
  Opportunity,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { buildDeadlineCalendarEvents } from '../utils/calendarBuilder';
import {
  formatIndianDate,
  getIstTodayIso,
  getMonthDaysGrid,
  getWeekDatesFromIso,
} from '../utils/dateIst';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/StateDisplay';

interface DeadlineCalendarPageProps {
  opportunities: Opportunity[];
  tracked: TrackedOpportunity[];
  documents: VaultDocument[];
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type CalendarViewMode = 'monthly' | 'weekly' | 'list';
type EventCategoryFilter = 'all' | DeadlineCalendarEvent['eventType'];

function eventToneClass(type: DeadlineCalendarEvent['eventType']): string {
  switch (type) {
    case 'application-close':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'application-open':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    case 'reminder':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'document-expiry':
      return 'border-orange-200 bg-orange-50 text-orange-800';
    case 'milestone':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
}

export function DeadlineCalendarPage({
  opportunities,
  tracked,
  documents,
  onOpenOpportunity,
  onNavigate,
}: DeadlineCalendarPageProps) {
  const todayIst = getIstTodayIso();
  const [todayY, todayM] = todayIst.split('-').map(Number);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('monthly');
  const [eventFilter, setEventFilter] = useState<EventCategoryFilter>('all');
  const [cursorYear, setCursorYear] = useState(todayY || 2026);
  const [cursorMonthIdx, setCursorMonthIdx] = useState((todayM || 1) - 1);
  const [weekAnchorIso, setWeekAnchorIso] = useState(todayIst);

  const allEvents = useMemo(
    () => buildDeadlineCalendarEvents(opportunities, tracked, documents),
    [opportunities, tracked, documents]
  );

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return allEvents;
    return allEvents.filter((e) => e.eventType === eventFilter);
  }, [allEvents, eventFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, DeadlineCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.dateIso) ?? [];
      list.push(ev);
      map.set(ev.dateIso, list);
    }
    return map;
  }, [filteredEvents]);

  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(cursorYear, cursorMonthIdx, 1)));

  const monthGrid = useMemo(
    () => getMonthDaysGrid(cursorYear, cursorMonthIdx),
    [cursorYear, cursorMonthIdx]
  );

  const weekDates = useMemo(
    () => getWeekDatesFromIso(weekAnchorIso),
    [weekAnchorIso]
  );

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(cursorYear, cursorMonthIdx + delta, 1));
    setCursorYear(d.getUTCFullYear());
    setCursorMonthIdx(d.getUTCMonth());
  };

  const shiftWeek = (deltaDays: number) => {
    const d = new Date(`${weekAnchorIso}T00:00:00Z`);
    const next = new Date(d.getTime() + deltaDays * 86400000);
    setWeekAnchorIso(next.toISOString().slice(0, 10));
  };

  const handleEventClick = (ev: DeadlineCalendarEvent) => {
    if (ev.targetRoute === '/opportunity' && ev.opportunityId) {
      onOpenOpportunity(ev.opportunityId);
    } else {
      onNavigate(ev.targetRoute);
    }
  };

  return (
    <PortalLayout
      currentRoute="/calendar"
      pageTitle="Deadline Calendar (IST)"
      pageSubtitle="All opportunity opening dates, closing deadlines, scheduled 7-day reminders, Vault document expiries, and personal application milestones in Asia/Kolkata (IST)."
      onNavigate={onNavigate}
      headerAction={
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onNavigate('/tracked')}
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          My Tracked List
        </Button>
      }
    >
      {/* Controls & Timezone Bar */}
      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Clock className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>
              Timezone: <strong className="text-slate-900">Asia/Kolkata (IST)</strong> ·
              Today:{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatIndianDate(todayIst)}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['monthly', 'weekly', 'list'] as CalendarViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize whitespace-nowrap cursor-pointer ${
                  viewMode === mode
                    ? 'border-blue-700 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {mode} View
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'all', label: 'All Events' },
                { key: 'application-close', label: 'Deadlines' },
                { key: 'application-open', label: 'Openings' },
                { key: 'reminder', label: 'Reminders' },
                { key: 'document-expiry', label: 'Doc Expiries' },
                { key: 'milestone', label: 'Milestones' },
              ] as Array<{ key: EventCategoryFilter; label: string }>
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setEventFilter(f.key)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  eventFilter === f.key
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {viewMode !== 'list' && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                aria-label="Previous period"
                onClick={() =>
                  viewMode === 'monthly' ? shiftMonth(-1) : shiftWeek(-7)
                }
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[140px] text-center font-display text-xs font-bold text-slate-900">
                {viewMode === 'monthly'
                  ? monthLabel
                  : `Week of ${formatIndianDate(weekDates[0] || todayIst)}`}
              </span>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Next period"
                onClick={() =>
                  viewMode === 'monthly' ? shiftMonth(1) : shiftWeek(7)
                }
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCursorYear(todayY);
                  setCursorMonthIdx(todayM - 1);
                  setWeekAnchorIso(todayIst);
                }}
              >
                Today
              </Button>
            </div>
          )}
        </div>
      </section>

      {filteredEvents.length === 0 && viewMode === 'list' ? (
        <EmptyState
          title="No scheduled calendar events match this filter"
          description="Track an opportunity or upload Vault documents with expiry dates to populate your IST deadline schedule."
          actionLabel="Explore Scholarships"
          onAction={() => onNavigate('/scholarships')}
        />
      ) : viewMode === 'monthly' ? (
        <section className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-2.5">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthGrid.map((iso, idx) => {
                if (!iso) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[112px] border-b border-r border-slate-100 bg-slate-50/40"
                    />
                  );
                }
                const dayNum = iso.slice(8, 10);
                const dayEvents = eventsByDate.get(iso) ?? [];
                const isToday = iso === todayIst;

                return (
                  <div
                    key={iso}
                    className={`min-h-[112px] border-b border-r border-slate-200 p-2 ${
                      isToday ? 'bg-blue-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isToday ? 'text-blue-700' : 'text-slate-700'
                        }`}
                      >
                        {dayNum}
                      </span>
                      {isToday && (
                        <span className="text-[10px] font-bold uppercase text-blue-700">
                          Today
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 space-y-1">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => handleEventClick(ev)}
                          className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] font-medium cursor-pointer hover:opacity-85 ${eventToneClass(ev.eventType)}`}
                          title={`${ev.title} — ${ev.subtitle}`}
                        >
                          {ev.title}
                        </button>
                      ))}
                      {dayEvents.length > 3 && (
                        <p className="font-mono text-[10px] text-slate-500">
                          +{dayEvents.length - 3} more
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : viewMode === 'weekly' ? (
        <section className="grid gap-3 md:grid-cols-7">
          {weekDates.map((iso) => {
            const dayEvents = eventsByDate.get(iso) ?? [];
            const isToday = iso === todayIst;
            return (
              <div
                key={iso}
                className={`rounded-xl border p-3 min-h-[220px] ${
                  isToday
                    ? 'border-blue-500 bg-blue-50/30'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <p className="font-mono text-xs font-bold tabular-nums text-slate-900">
                  {formatIndianDate(iso)}
                </p>
                <div className="mt-3 space-y-2">
                  {dayEvents.length === 0 ? (
                    <p className="text-xs text-slate-400">No events</p>
                  ) : (
                    dayEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => handleEventClick(ev)}
                        className={`block w-full rounded-lg border p-2 text-left text-xs cursor-pointer ${eventToneClass(ev.eventType)}`}
                      >
                        <p className="font-semibold">{ev.title}</p>
                        <p className="mt-0.5 text-[11px] opacity-90">{ev.subtitle}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
          {filteredEvents.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center shrink-0">
                  <p className="font-mono text-xs font-bold tabular-nums text-slate-900">
                    {formatIndianDate(ev.dateIso)}
                  </p>
                </div>
                <div>
                  <span
                    className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${eventToneClass(ev.eventType)}`}
                  >
                    {ev.eventType === 'document-expiry' ? (
                      <span className="inline-flex items-center gap-1">
                        <FileWarning className="h-3 w-3" /> Document Expiry
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <CalendarIcon className="h-3 w-3" /> {ev.eventType.replace('-', ' ')}
                      </span>
                    )}
                  </span>
                  <h3 className="mt-1 font-display text-sm font-bold text-slate-900">
                    {ev.title}
                  </h3>
                  <p className="text-xs text-slate-600">{ev.subtitle}</p>
                </div>
              </div>

              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleEventClick(ev)}
              >
                Open Item
              </Button>
            </div>
          ))}
        </section>
      )}
    </PortalLayout>
  );
}
