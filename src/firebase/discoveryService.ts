import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  DiscoveredOpportunityRecord,
  DiscoverySource,
  DiscoveryVerificationStatus,
  OpportunityType,
} from '../types';
import { getIstTodayIso } from '../utils/dateIst';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errorHandler';

const DISCOVERY_COLLECTION = 'discoveredOpportunities';

export async function fetchOfficialDiscoverySources(): Promise<DiscoverySource[]> {
  try {
    const res = await fetch('/api/discovery/sources');
    if (!res.ok) return [];
    const data = (await res.json()) as { sources: DiscoverySource[] };
    return data.sources ?? [];
  } catch {
    return [];
  }
}

export async function probeOfficialSourceCandidate(params: {
  sourceId?: string;
  opportunityName: string;
  officialUrl: string;
  opportunityType: OpportunityType;
  confirmedDeadline?: string;
  notes?: string;
}): Promise<{
  candidate: DiscoveredOpportunityRecord;
  reachability: { reachable: boolean; httpStatus: number | null; note: string };
}> {
  const res = await fetch('/api/discovery/check-source', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = (await res.json()) as {
    error?: string;
    candidate?: DiscoveredOpportunityRecord;
    reachability?: { reachable: boolean; httpStatus: number | null; note: string };
  };
  if (!res.ok || !payload.candidate || !payload.reachability) {
    throw new Error(
      payload.error || 'Failed to inspect official discovery candidate URL.'
    );
  }
  return {
    candidate: payload.candidate,
    reachability: payload.reachability,
  };
}

export async function listDiscoveredOpportunitiesAsAdmin(): Promise<
  DiscoveredOpportunityRecord[]
> {
  if (!db) return [];
  try {
    const q = query(collection(db, DISCOVERY_COLLECTION), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DiscoveredOpportunityRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, DISCOVERY_COLLECTION);
  }
}

export async function saveDiscoveredCandidateAsAdmin(
  record: DiscoveredOpportunityRecord
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const path = `${DISCOVERY_COLLECTION}/${record.discoveryId}`;
  const docRef = doc(db, DISCOVERY_COLLECTION, record.discoveryId);

  const updatable: Record<string, unknown> = {
    opportunityName: record.opportunityName.trim().slice(0, 200),
    officialUrl: record.officialUrl.trim().slice(0, 300),
    sourceName: record.sourceName.trim().slice(0, 150),
    sourceType: record.sourceType.trim().slice(0, 80),
    discoveryDate: record.discoveryDate.slice(0, 20),
    lastCheckedDate: record.lastCheckedDate.slice(0, 20),
    verificationStatus: record.verificationStatus,
    confirmedDeadline: record.confirmedDeadline.slice(0, 30),
    opportunityType: record.opportunityType,
    notes: (record.notes ?? '').slice(0, 500),
    updatedAt: serverTimestamp(),
  };

  if (record.promotedOpportunityId) {
    updatable.promotedOpportunityId = record.promotedOpportunityId.slice(0, 128);
  }

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        discoveryId: record.discoveryId,
        ...updatable,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, updatable);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDiscoveredStatusAsAdmin(
  discoveryId: string,
  verificationStatus: DiscoveryVerificationStatus,
  notes: string,
  promotedOpportunityId?: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const path = `${DISCOVERY_COLLECTION}/${discoveryId}`;
  const payload: Record<string, unknown> = {
    verificationStatus,
    lastCheckedDate: getIstTodayIso(),
    notes: notes.slice(0, 500),
    updatedAt: serverTimestamp(),
  };
  if (promotedOpportunityId) {
    payload.promotedOpportunityId = promotedOpportunityId.slice(0, 128);
  }
  try {
    await updateDoc(doc(db, DISCOVERY_COLLECTION, discoveryId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
