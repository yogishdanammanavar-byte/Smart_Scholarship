import type { Opportunity, OpportunityType } from '../types';

export type ApplicationStatusFilter = 'All' | 'Open' | 'Closing Soon' | 'Upcoming' | 'Expired';

export interface OpportunityFilters {
  opportunityType: 'All' | OpportunityType;
  query: string;
  educationLevel: string;
  state: string;
  district: string;
  category: string;
  incomeRange: 'All' | '250000' | '500000' | '800000';
  applicationStatus: ApplicationStatusFilter;
  openingAfter: string;
  closingBefore: string;
  sortBy: 'closingDate' | 'recentlyAdded' | 'title';
}

export function getDaysUntilDeadline(
  deadlineIso: string,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): number | null {
  if (!deadlineIso || deadlineIso.toLowerCase() === 'rolling') return null;
  const target = new Date(`${deadlineIso}T00:00:00Z`);
  const ref = new Date(`${referenceDateIso}T00:00:00Z`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(ref.getTime())) return null;
  return Math.ceil((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
}

export function getApplicationWindowStatus(
  openingDate: string,
  closingDate: string,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): Exclude<ApplicationStatusFilter, 'All'> {
  if (openingDate && openingDate > referenceDateIso) {
    return 'Upcoming';
  }
  if (!closingDate || closingDate.toLowerCase() === 'rolling') {
    return 'Open';
  }
  const days = getDaysUntilDeadline(closingDate, referenceDateIso);
  if (days === null) return 'Open';
  if (days < 0) return 'Expired';
  if (days <= 14) return 'Closing Soon';
  return 'Open';
}

export function formatDeadlineLabel(
  deadlineIso: string,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): string {
  if (!deadlineIso || deadlineIso.toLowerCase() === 'rolling') return 'Rolling applications';
  const days = getDaysUntilDeadline(deadlineIso, referenceDateIso);
  if (days === null) return deadlineIso;
  if (days < 0) return `Closed (${deadlineIso})`;
  if (days === 0) return 'Due today';
  if (days <= 14) return `${days} days left · ${deadlineIso}`;
  return deadlineIso;
}

export function filterOpportunities(
  items: Opportunity[],
  filters: OpportunityFilters,
  includeNonPublished = false,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): Opportunity[] {
  const q = filters.query.trim().toLowerCase();
  const distQuery = filters.district.trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (!includeNonPublished && item.publicationStatus !== 'published') {
      return false;
    }

    if (filters.opportunityType !== 'All' && item.opportunityType !== filters.opportunityType) {
      return false;
    }

    if (q) {
      const haystack = [
        item.title,
        item.provider,
        item.description,
        item.schemeCategory,
        item.benefits,
        ...item.courseRequirements,
        ...item.categoryRequirements,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    if (
      filters.educationLevel !== 'All' &&
      item.educationRequirements.length > 0 &&
      !item.educationRequirements.includes(filters.educationLevel as Opportunity['educationRequirements'][number])
    ) {
      return false;
    }

    if (
      filters.state !== 'All' &&
      item.stateRestrictions.length > 0 &&
      !item.stateRestrictions.some(
        (s) => s.toLowerCase() === 'all states & uts' || s.toLowerCase() === filters.state.toLowerCase()
      )
    ) {
      return false;
    }

    if (
      distQuery &&
      item.districtRestrictions.length > 0 &&
      !item.districtRestrictions.some(
        (d) => d.toLowerCase() === 'all districts' || d.toLowerCase().includes(distQuery)
      )
    ) {
      return false;
    }

    if (filters.category !== 'All' && item.schemeCategory !== filters.category) {
      return false;
    }

    if (
      filters.incomeRange !== 'All' &&
      item.annualIncomeMax > 0 &&
      item.annualIncomeMax < Number(filters.incomeRange)
    ) {
      return false;
    }

    if (filters.applicationStatus !== 'All') {
      const windowStatus = getApplicationWindowStatus(
        item.openingDate,
        item.closingDate,
        referenceDateIso
      );
      if (windowStatus !== filters.applicationStatus) return false;
    }

    if (filters.openingAfter && item.openingDate && item.openingDate < filters.openingAfter) {
      return false;
    }

    if (
      filters.closingBefore &&
      item.closingDate &&
      item.closingDate.toLowerCase() !== 'rolling' &&
      item.closingDate > filters.closingBefore
    ) {
      return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'recentlyAdded') {
      return (b.createdAt ?? b.lastVerifiedDate).localeCompare(
        a.createdAt ?? a.lastVerifiedDate
      );
    }
    if (filters.sortBy === 'title') {
      return a.title.localeCompare(b.title);
    }
    const aDate = a.closingDate.toLowerCase() === 'rolling' ? '9999-12-31' : a.closingDate;
    const bDate = b.closingDate.toLowerCase() === 'rolling' ? '9999-12-31' : b.closingDate;
    return aDate.localeCompare(bDate);
  });
}
