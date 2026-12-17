const IST_TZ = 'Asia/Kolkata';

export function getIstTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function formatIstDateTime(now: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);
  return `${formatted} IST`;
}

export function formatIndianDate(isoDate: string): string {
  if (!isoDate) return 'Not specified';
  if (isoDate.toLowerCase() === 'rolling') return 'Rolling deadline';
  const parsed = new Date(`${isoDate}T00:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export interface IstDaysRemainingInfo {
  days: number | null;
  label: string;
  expired: boolean;
  closingSoon: boolean;
}

export function getIstDaysRemainingInfo(
  closingDateIso: string,
  referenceIstIso: string = getIstTodayIso()
): IstDaysRemainingInfo {
  if (!closingDateIso || closingDateIso.toLowerCase() === 'rolling') {
    return {
      days: null,
      label: 'Rolling deadline',
      expired: false,
      closingSoon: false,
    };
  }

  const target = new Date(`${closingDateIso}T00:00:00+05:30`);
  const ref = new Date(`${referenceIstIso}T00:00:00+05:30`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(ref.getTime())) {
    return {
      days: null,
      label: closingDateIso,
      expired: false,
      closingSoon: false,
    };
  }

  const diffDays = Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return {
      days: null,
      label: 'Deadline closed',
      expired: true,
      closingSoon: false,
    };
  }
  if (diffDays === 0) {
    return {
      days: 0,
      label: 'Deadline today',
      expired: false,
      closingSoon: true,
    };
  }
  if (diffDays === 1) {
    return {
      days: 1,
      label: 'Deadline tomorrow',
      expired: false,
      closingSoon: true,
    };
  }

  return {
    days: diffDays,
    label: `${diffDays} days remaining`,
    expired: false,
    closingSoon: diffDays <= 14,
  };
}

export function calculateAgeOnDate(
  dobIso: string,
  referenceIstIso: string = getIstTodayIso()
): number | null {
  if (!dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso.trim())) return null;
  const [by, bm, bd] = dobIso.split('-').map(Number);
  const [ry, rm, rd] = referenceIstIso.split('-').map(Number);
  if (!by || !ry) return null;

  let age = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function getMonthDaysGrid(year: number, monthIndexZeroBased: number): string[] {
  const firstDay = new Date(Date.UTC(year, monthIndexZeroBased, 1));
  const startWeekday = firstDay.getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(year, monthIndexZeroBased + 1, 0)).getUTCDate();

  const cells: string[] = [];
  for (let i = 0; i < startWeekday; i += 1) {
    cells.push('');
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const mm = String(monthIndexZeroBased + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push(`${year}-${mm}-${dd}`);
  }
  return cells;
}

export function getWeekDatesFromIso(centerIso: string): string[] {
  const base = new Date(`${centerIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];
  const day = base.getUTCDay();
  const sunday = new Date(base.getTime() - day * 86400000);
  const week: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const next = new Date(sunday.getTime() + i * 86400000);
    week.push(next.toISOString().slice(0, 10));
  }
  return week;
}
