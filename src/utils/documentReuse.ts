import type {
  DocumentRequirementConfig,
  DocumentReuseMatch,
  DocumentVerificationStatus,
  VaultCategory,
  VaultDocument,
} from '../types';

export const VAULT_CATEGORIES: VaultCategory[] = [
  'Identity Documents',
  'Education Documents',
  'Income Certificates',
  'Caste and Category Certificates',
  'Residence Documents',
  'Bank-related Documents',
  'Disability Documents',
  'Minority Certificates',
  'Other Supporting Documents',
];

export const COMMON_DOCUMENT_TYPES: Array<{
  type: string;
  category: VaultCategory;
}> = [
  { type: 'Aadhaar Identity Proof', category: 'Identity Documents' },
  { type: 'Previous Examination Marks Card', category: 'Education Documents' },
  { type: 'Bonafide Student Certificate', category: 'Education Documents' },
  { type: 'Admission / Fee Receipt', category: 'Education Documents' },
  { type: 'Income Certificate', category: 'Income Certificates' },
  { type: 'Caste / Category Certificate', category: 'Caste and Category Certificates' },
  { type: 'Domicile / Residence Certificate', category: 'Residence Documents' },
  { type: 'Bank Passbook / DBT Proof', category: 'Bank-related Documents' },
  { type: 'Disability (UDID) Certificate', category: 'Disability Documents' },
  { type: 'Minority Community Declaration', category: 'Minority Certificates' },
  { type: 'Other Supporting Certificate', category: 'Other Supporting Documents' },
];

export const CORE_REQUIRED_DOC_TYPES = [
  'Aadhaar Identity Proof',
  'Income Certificate',
  'Previous Examination Marks Card',
  'Bonafide Student Certificate',
  'Domicile / Residence Certificate',
  'Bank Passbook / DBT Proof',
];

export function getDaysUntilExpiry(
  expiryDateIso: string,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): number | null {
  if (!expiryDateIso || !expiryDateIso.trim()) return null;
  const expiry = new Date(`${expiryDateIso}T00:00:00Z`);
  const ref = new Date(`${referenceDateIso}T00:00:00Z`);
  if (Number.isNaN(expiry.getTime()) || Number.isNaN(ref.getTime())) return null;
  return Math.ceil((expiry.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
}

export function findMatchingDocumentRequirementConfig(
  reqType: string,
  configs: DocumentRequirementConfig[] = []
): DocumentRequirementConfig | undefined {
  const normalized = reqType.trim().toLowerCase();
  if (!normalized) return undefined;
  return configs.find((cfg) => {
    if (!cfg.active) return false;
    if (cfg.documentType.trim().toLowerCase() === normalized) return true;
    return cfg.acceptedDocumentTypes.some(
      (alias) => alias.trim().toLowerCase() === normalized
    );
  });
}

function getAcceptedNormalizedNames(
  reqType: string,
  config?: DocumentRequirementConfig
): string[] {
  const set = new Set<string>([reqType.trim().toLowerCase()]);
  if (config) {
    set.add(config.documentType.trim().toLowerCase());
    for (const alias of config.acceptedDocumentTypes) {
      const n = alias.trim().toLowerCase();
      if (n) set.add(n);
    }
  }
  return Array.from(set).filter(Boolean);
}

/**
 * Evaluates effective status using stored verificationStatus, expiry date,
 * and optional centralized maxValidityMonths rule.
 * Note: Uploading never automatically grants 'Verified'.
 */
export function computeEffectiveDocumentStatus(
  doc: VaultDocument,
  referenceDateIso = new Date().toISOString().slice(0, 10),
  requirementConfig?: DocumentRequirementConfig
): DocumentVerificationStatus {
  if (
    doc.verificationStatus === 'Rejected' ||
    doc.verificationStatus === 'Replacement Required'
  ) {
    return doc.verificationStatus;
  }

  const days = getDaysUntilExpiry(doc.expiryDate, referenceDateIso);
  if (days !== null) {
    if (days < 0) return 'Expired';
    if (days <= 30) return 'Expiring Soon';
  }

  // Enforce admin-configured maxValidityMonths from issueDate if set
  if (
    requirementConfig &&
    requirementConfig.active &&
    requirementConfig.maxValidityMonths > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(doc.issueDate)
  ) {
    const issue = new Date(`${doc.issueDate}T00:00:00Z`);
    const ref = new Date(`${referenceDateIso}T00:00:00Z`);
    if (!Number.isNaN(issue.getTime()) && !Number.isNaN(ref.getTime())) {
      const maxEnd = new Date(issue);
      maxEnd.setUTCMonth(maxEnd.getUTCMonth() + requirementConfig.maxValidityMonths);
      const diffDays = Math.ceil((maxEnd.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) return 'Expired';
      if (diffDays <= 30) return 'Expiring Soon';
    }
  }

  return doc.verificationStatus;
}

/**
 * Phase 3 + Phase 9 Document Reuse Service:
 * Looks up existing student documents matching each required document type
 * (or admin-configured accepted alias types), picking the latest valid version
 * and checking expiry, validity rules, verification status, and issuing authority.
 */
export function lookupReusableDocuments(
  requiredDocTypes: string[],
  studentDocs: VaultDocument[],
  referenceDateIso = new Date().toISOString().slice(0, 10),
  documentRequirements: DocumentRequirementConfig[] = []
): DocumentReuseMatch[] {
  return requiredDocTypes.map((reqType) => {
    const reqConfig = findMatchingDocumentRequirementConfig(reqType, documentRequirements);
    const acceptedNames = getAcceptedNormalizedNames(reqType, reqConfig);

    const candidates = studentDocs
      .filter((doc) => {
        const docType = doc.documentType.trim().toLowerCase();
        const docName = doc.documentName.trim().toLowerCase();
        return acceptedNames.some(
          (name) => docType === name || docName.includes(name)
        );
      })
      .sort((a, b) => {
        if (a.isLatestVersion !== b.isLatestVersion) {
          return a.isLatestVersion ? -1 : 1;
        }
        return b.version - a.version;
      });

    if (candidates.length === 0) {
      return {
        requiredType: reqType,
        matchedDocument: null,
        effectiveStatus: 'Not Added',
        reusable: false,
        needsAction: true,
        message: 'Not in your vault yet. Upload once to reuse across applications.',
      };
    }

    const best = candidates[0];
    const effectiveStatus = computeEffectiveDocumentStatus(best, referenceDateIso, reqConfig);

    if (effectiveStatus === 'Expired') {
      return {
        requiredType: reqType,
        matchedDocument: best,
        effectiveStatus,
        reusable: false,
        needsAction: true,
        message: `Existing record (v${best.version}) expired${best.expiryDate ? ` on ${best.expiryDate}` : ' per validity rule'}. Upload a renewed certificate.`,
      };
    }

    if (effectiveStatus === 'Rejected' || effectiveStatus === 'Replacement Required') {
      return {
        requiredType: reqType,
        matchedDocument: best,
        effectiveStatus,
        reusable: false,
        needsAction: true,
        message: `Existing record (v${best.version}) is marked "${effectiveStatus}". Upload a replacement.`,
      };
    }

    if (reqConfig?.expiryRequired && !best.expiryDate?.trim()) {
      return {
        requiredType: reqType,
        matchedDocument: best,
        effectiveStatus: 'Needs Verification',
        reusable: false,
        needsAction: true,
        message: `Validity rule requires an expiry date on "${reqType}". Update certificate metadata in Document Vault.`,
      };
    }

    if (effectiveStatus === 'Expiring Soon') {
      return {
        requiredType: reqType,
        matchedDocument: best,
        effectiveStatus,
        reusable: true,
        needsAction: true,
        message: `Reusable record found (v${best.version}), but expires soon (${best.expiryDate || 'within 30 days'}). Consider renewing soon.`,
      };
    }

    const authorityNote = best.issuingAuthority
      ? ` · Issued by ${best.issuingAuthority}`
      : '';
    const statusNote =
      effectiveStatus === 'Verified'
        ? 'Officially verified record'
        : 'User-uploaded record (pending official verification)';

    return {
      requiredType: reqType,
      matchedDocument: best,
      effectiveStatus,
      reusable: true,
      needsAction: false,
      message: `${statusNote} (v${best.version})${authorityNote} — ready to reuse.`,
    };
  });
}

export interface VaultSummaryMetrics {
  totalUploaded: number;
  availableCount: number;
  missingCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  recentDocuments: VaultDocument[];
}

export function summarizeVaultMetrics(
  studentDocs: VaultDocument[],
  requiredCoreTypes: string[] = CORE_REQUIRED_DOC_TYPES,
  referenceDateIso = new Date().toISOString().slice(0, 10)
): VaultSummaryMetrics {
  const latestDocs = studentDocs.filter((d) => d.isLatestVersion);
  let availableCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;

  for (const doc of latestDocs) {
    const status = computeEffectiveDocumentStatus(doc, referenceDateIso);
    if (status === 'Expired') {
      expiredCount += 1;
    } else if (status === 'Expiring Soon') {
      expiringSoonCount += 1;
      availableCount += 1;
    } else if (status !== 'Rejected' && status !== 'Replacement Required' && status !== 'Not Added') {
      availableCount += 1;
    }
  }

  const reuseCheck = lookupReusableDocuments(
    requiredCoreTypes,
    latestDocs,
    referenceDateIso
  );
  const missingCount = reuseCheck.filter((r) => r.effectiveStatus === 'Not Added').length;

  const recentDocuments = [...latestDocs]
    .sort((a, b) => (b.uploadedAtDisplay ?? '').localeCompare(a.uploadedAtDisplay ?? ''))
    .slice(0, 4);

  return {
    totalUploaded: latestDocs.length,
    availableCount,
    missingCount,
    expiringSoonCount,
    expiredCount,
    recentDocuments,
  };
}
