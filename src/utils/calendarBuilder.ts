import type {
  DeadlineCalendarEvent,
  EligibilityEvaluationResult,
  Opportunity,
  PreparationChecklistItem,
  StudentProfileDoc,
  TrackedOpportunity,
  VaultDocument,
} from '../types';
import { calculateOnboardingCompleteness } from './profileCompleteness';

export function buildPreparationChecklist(
  profile: StudentProfileDoc,
  eligibility: EligibilityEvaluationResult,
  opportunity: Opportunity,
  existingChecklist: PreparationChecklistItem[] = []
): PreparationChecklistItem[] {
  const existingDoneMap = new Map(
    existingChecklist.map((item) => [item.id, item.completed])
  );
  const profileComplete =
    calculateOnboardingCompleteness(profile).percentage === 100;

  const items: PreparationChecklistItem[] = [
    {
      id: 'step-profile',
      label: profileComplete
        ? 'Student profile completed (100%)'
        : 'Complete missing student profile fields',
      category: 'profile',
      completed: existingDoneMap.get('step-profile') ?? profileComplete,
    },
  ];

  for (const match of eligibility.documentMatches) {
    const stepId = `doc-${match.requiredType.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const docReady = match.available;
    items.push({
      id: stepId,
      label: docReady
        ? `${match.requiredType} — Available in Vault`
        : match.expiredOrRejected
          ? `${match.requiredType} — Expired / Replacement needed`
          : `${match.requiredType} — Missing`,
      category: 'document',
      completed: existingDoneMap.get(stepId) ?? docReady,
      docType: match.requiredType,
      linkedDocumentId: match.vaultDocument?.documentId,
    });
  }

  items.push({
    id: 'step-review-rules',
    label: `Review official requirements for ${opportunity.title}`,
    category: 'portal',
    completed: existingDoneMap.get('step-review-rules') ?? false,
  });

  items.push({
    id: 'step-open-portal',
    label: 'Open official application portal & submit externally',
    category: 'portal',
    completed: existingDoneMap.get('step-open-portal') ?? false,
  });

  return items;
}

export function buildDeadlineCalendarEvents(
  opportunities: Opportunity[],
  tracked: TrackedOpportunity[],
  documents: VaultDocument[]
): DeadlineCalendarEvent[] {
  const events: DeadlineCalendarEvent[] = [];
  const activeTracked = tracked.filter((t) => t.trackingState === 'active');
  const activeTrackedIds = new Set(activeTracked.map((t) => t.opportunityId));

  // 1. Tracked opportunities openings, closings, reminders, and milestones
  for (const item of activeTracked) {
    if (item.openingDate && /^\d{4}-\d{2}-\d{2}$/.test(item.openingDate)) {
      events.push({
        id: `open-${item.opportunityId}`,
        dateIso: item.openingDate,
        title: `Opens: ${item.title}`,
        eventType: 'application-open',
        targetRoute: '/opportunity',
        opportunityId: item.opportunityId,
        subtitle: `${item.provider} · Tracked opening date`,
      });
    }

    if (item.closingDate && /^\d{4}-\d{2}-\d{2}$/.test(item.closingDate)) {
      events.push({
        id: `close-${item.opportunityId}`,
        dateIso: item.closingDate,
        title: `Deadline: ${item.title}`,
        eventType: 'application-close',
        targetRoute: '/opportunity',
        opportunityId: item.opportunityId,
        subtitle: `${item.provider} · Status: ${item.applicationStatus}`,
      });

      // Scheduled reminder 7 days prior (when reminderStatus is active)
      if (item.reminderStatus !== 'cancelled') {
        const closeDt = new Date(`${item.closingDate}T00:00:00Z`);
        if (!Number.isNaN(closeDt.getTime())) {
          const remDt = new Date(closeDt.getTime() - 7 * 86400000);
          events.push({
            id: `rem-${item.opportunityId}`,
            dateIso: remDt.toISOString().slice(0, 10),
            title: `Reminder (7d): ${item.title}`,
            eventType: 'reminder',
            targetRoute: '/tracked',
            opportunityId: item.opportunityId,
            subtitle: `Reminder status: ${item.reminderStatus}`,
          });
        }
      }
    }

    for (const imp of item.importantDates ?? []) {
      if (imp.date && /^\d{4}-\d{2}-\d{2}$/.test(imp.date)) {
        events.push({
          id: `mile-${item.opportunityId}-${imp.label}`,
          dateIso: imp.date,
          title: `${imp.label}: ${item.title}`,
          eventType: 'milestone',
          targetRoute: '/tracked',
          opportunityId: item.opportunityId,
          subtitle: 'Personal application milestone',
        });
      }
    }
  }

  // 2. Other published opportunities not yet tracked
  for (const opp of opportunities) {
    if (opp.publicationStatus !== 'published' || activeTrackedIds.has(opp.opportunityId)) {
      continue;
    }
    if (opp.openingDate && /^\d{4}-\d{2}-\d{2}$/.test(opp.openingDate)) {
      events.push({
        id: `pub-open-${opp.opportunityId}`,
        dateIso: opp.openingDate,
        title: `Window Opens: ${opp.title}`,
        eventType: 'application-open',
        targetRoute: '/opportunity',
        opportunityId: opp.opportunityId,
        subtitle: opp.provider,
      });
    }
    if (opp.closingDate && /^\d{4}-\d{2}-\d{2}$/.test(opp.closingDate)) {
      events.push({
        id: `pub-close-${opp.opportunityId}`,
        dateIso: opp.closingDate,
        title: `Portal Closing: ${opp.title}`,
        eventType: 'application-close',
        targetRoute: '/opportunity',
        opportunityId: opp.opportunityId,
        subtitle: opp.provider,
      });
    }
  }

  // 3. Student Vault document expiry dates
  for (const doc of documents.filter((d) => d.isLatestVersion)) {
    if (doc.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(doc.expiryDate)) {
      events.push({
        id: `doc-exp-${doc.documentId}`,
        dateIso: doc.expiryDate,
        title: `Document Expiry: ${doc.documentName}`,
        eventType: 'document-expiry',
        targetRoute: '/vault',
        documentId: doc.documentId,
        subtitle: `${doc.vaultCategory} · ${doc.documentType}`,
      });
    }
  }

  return events.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
}
