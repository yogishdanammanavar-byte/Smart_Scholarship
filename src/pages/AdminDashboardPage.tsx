import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Database,
  Edit3,
  Globe,
  History,
  Plus,
  SearchCheck,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AdminAuditLogRecord,
  AdminMemberRecord,
  AdminRole,
  AppRoute,
  DiscoveredOpportunityRecord,
  DiscoverySource,
  DocumentRequirementConfig,
  EducationLevel,
  NotificationJob,
  NotificationLog,
  Opportunity,
  OpportunityType,
  OpportunityVerificationStatus,
  PublicationStatus,
  StudentAccountStatus,
  StudentAccountStatusRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  ValidationErrors,
} from '../types';
import { validateAdminOpportunityFull } from '../utils/validation';
import {
  buildAdminAuditLogRecord,
  formatAdminRoleLabel,
  resolveOpportunityLifecycleDisplay,
} from '../utils/adminEngine';
import { SCHEME_CATEGORIES } from './GovernmentSchemeFinderPage';
import {
  assignRoleViaBackend,
  deleteDocumentRequirementAsAdmin,
  extractFriendlyFirestoreMessage,
  fetchAllOpportunitiesForAdmin,
  fetchDocumentRequirements,
  fetchOfficialDiscoverySources,
  listAdminAuditLogs,
  listAdminMembersForAdmin,
  listAllNotificationJobsForAdmin,
  listAllNotificationLogsForAdmin,
  listDiscoveredOpportunitiesAsAdmin,
  listStudentAccountStatusesForAdmin,
  listStudentProfilesForAdmin,
  listTrackedApplicationsForAdmin,
  probeOfficialSourceCandidate,
  recordAdminAuditLog,
  retryNotificationJobAsAdmin,
  saveDiscoveredCandidateAsAdmin,
  saveDocumentRequirementAsAdmin,
  saveOpportunityAsAdmin,
  seedDemonstrationRecordsAsAdmin,
  setStudentAccountStatusAsAdmin,
  updateDiscoveredStatusAsAdmin,
  updateOpportunityStatusAsAdmin,
  useAuth,
} from '../firebase';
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
import { DetailModal } from '../components/ui/DetailModal';
import { AdminOverviewAnalyticsPanel } from '../components/admin/AdminOverviewAnalyticsPanel';
import { AdminStudentsRolesPanel } from '../components/admin/AdminStudentsRolesPanel';
import { AdminDocumentRequirementsPanel } from '../components/admin/AdminDocumentRequirementsPanel';
import {
  AdminAuditLogsPanel,
  AdminNotificationsMonitor,
} from '../components/admin/AdminNotificationsAuditPanel';

interface AdminDashboardPageProps {
  onOpportunitiesUpdated: () => void;
  onDocumentRequirementsUpdated?: (reqs: DocumentRequirementConfig[]) => void;
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type AdminTab =
  | 'overview'
  | 'catalog'
  | 'discovery'
  | 'students'
  | 'documents'
  | 'notifications'
  | 'audit';

const EDUCATION_OPTIONS: EducationLevel[] = [
  'High School',
  'Undergraduate',
  'Postgraduate',
  'Diploma / ITI',
];

const SCHOLARSHIP_CATEGORIES = [
  'Merit-Based',
  'Means-Cum-Merit',
  'STEM & Research',
  'First-Generation',
  'Minority & Inclusion',
];

const STANDARD_DOCUMENT_POLICIES: Array<
  Omit<DocumentRequirementConfig, 'createdAt' | 'updatedAt' | 'updatedBy' | 'updatedAtIst'>
> = [
  {
    requirementId: 'std-income-certificate',
    documentType: 'Income Certificate',
    vaultCategory: 'Income Certificates',
    acceptedDocumentTypes: [
      'Family Income Certificate',
      'Tahsildar Income Proof',
      'Annual Income Certificate',
    ],
    defaultIssuingAuthority: 'Tahsildar / Revenue Department',
    expiryRequired: true,
    maxValidityMonths: 12,
    validityNote: 'Valid for 1 financial year from date of issue unless renewed.',
    active: true,
  },
  {
    requirementId: 'std-aadhaar-identity',
    documentType: 'Aadhaar Identity Proof',
    vaultCategory: 'Identity Documents',
    acceptedDocumentTypes: ['Aadhaar Card', 'e-Aadhaar', 'Masked Aadhaar Identity'],
    defaultIssuingAuthority: 'UIDAI',
    expiryRequired: false,
    maxValidityMonths: 0,
    validityNote: 'Keep demographic details and seeded mobile number up to date.',
    active: true,
  },
  {
    requirementId: 'std-marks-card',
    documentType: 'Previous Examination Marks Card',
    vaultCategory: 'Education Documents',
    acceptedDocumentTypes: [
      'Class 10 Marks Card',
      'Class 12 Marks Card',
      'Semester Grade Card',
      'Consolidated Transcript',
    ],
    defaultIssuingAuthority: 'Recognized Board / University',
    expiryRequired: false,
    maxValidityMonths: 0,
    validityNote: 'Attested or DigiLocker-issued mark sheet for latest qualifying exam.',
    active: true,
  },
  {
    requirementId: 'std-caste-certificate',
    documentType: 'Caste / Category Certificate',
    vaultCategory: 'Caste and Category Certificates',
    acceptedDocumentTypes: ['SC/ST Certificate', 'OBC Non-Creamy Layer Certificate', 'EWS Certificate'],
    defaultIssuingAuthority: 'Revenue Department / Tahsildar',
    expiryRequired: false,
    maxValidityMonths: 36,
    validityNote: 'OBC-NCL and EWS certificates generally require annual or 3-year renewal.',
    active: true,
  },
  {
    requirementId: 'std-domicile-certificate',
    documentType: 'Domicile / Residence Certificate',
    vaultCategory: 'Residence Documents',
    acceptedDocumentTypes: ['State Residence Certificate', 'Nativity Certificate'],
    defaultIssuingAuthority: 'State Revenue Authority / Nadakacheri',
    expiryRequired: false,
    maxValidityMonths: 0,
    validityNote: 'Confirms state residency for state-specific scholarships and schemes.',
    active: true,
  },
];

function getVerificationTone(
  status: OpportunityVerificationStatus
): 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'Verified':
      return 'success';
    case 'Pending Verification':
      return 'warning';
    case 'Rejected':
    case 'Expired':
      return 'danger';
    case 'Draft':
    default:
      return 'info';
  }
}

export function AdminDashboardPage({
  onOpportunitiesUpdated,
  onDocumentRequirementsUpdated,
  onOpenOpportunity,
  onNavigate,
}: AdminDashboardPageProps) {
  const { user, adminRole } = useAuth();
  const effectiveRole: AdminRole =
    adminRole === 'super_admin' ? 'super_admin' : 'content_admin';
  const actorEmail = user?.email || 'Admin';
  const actorUid = user?.uid || '';

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [items, setItems] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | OpportunityType>('All');
  const [statusFilter, setStatusFilter] = useState<
    'All' | OpportunityVerificationStatus
  >('All');
  const [publicationFilter, setPublicationFilter] = useState<
    'All' | PublicationStatus
  >('All');
  const [actionBanner, setActionBanner] = useState('');
  const [actionError, setActionError] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Governance datasets (Phase 9)
  const [students, setStudents] = useState<StudentProfileDoc[]>([]);
  const [studentStatuses, setStudentStatuses] = useState<StudentAccountStatusRecord[]>([]);
  const [adminMembers, setAdminMembers] = useState<AdminMemberRecord[]>([]);
  const [documentReqs, setDocumentReqs] = useState<DocumentRequirementConfig[]>([]);
  const [trackedApps, setTrackedApps] = useState<TrackedOpportunity[]>([]);
  const [notifJobs, setNotifJobs] = useState<NotificationJob[]>([]);
  const [notifLogs, setNotifLogs] = useState<NotificationLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);

  // Discovery queue state (Phase 6)
  const [officialSources, setOfficialSources] = useState<DiscoverySource[]>([]);
  const [discoveredList, setDiscoveredList] = useState<
    DiscoveredOpportunityRecord[]
  >([]);
  const [probeName, setProbeName] = useState('');
  const [probeUrl, setProbeUrl] = useState('https://scholarships.gov.in');
  const [probeType, setProbeType] = useState<OpportunityType>('scholarship');
  const [probeDeadline, setProbeDeadline] = useState('Pending Official Confirmation');
  const [probeNotes, setProbeNotes] = useState('');
  const [probing, setProbing] = useState(false);

  // Add/Edit opportunity modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [opportunityType, setOpportunityType] =
    useState<OpportunityType>('scholarship');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [provider, setProvider] = useState('');
  const [schemeCategory, setSchemeCategory] = useState('Merit-Based');
  const [educationRequirements, setEducationRequirements] = useState<
    EducationLevel[]
  >(['Undergraduate']);
  const [courseRequirementsCsv, setCourseRequirementsCsv] = useState(
    'All Recognized Courses'
  );
  const [academicYearCsv, setAcademicYearCsv] = useState('');
  const [institutionRestrictionsCsv, setInstitutionRestrictionsCsv] = useState('');
  const [categoryRequirementsCsv, setCategoryRequirementsCsv] =
    useState('All Categories');
  const [stateRestrictionsCsv, setStateRestrictionsCsv] =
    useState('All States & UTs');
  const [districtRestrictionsCsv, setDistrictRestrictionsCsv] =
    useState('All Districts');
  const [requiredDocumentsCsv, setRequiredDocumentsCsv] = useState(
    'Aadhaar Identity Proof, Income Certificate, Previous Examination Marks Card'
  );
  const [incomeAuthorityReq, setIncomeAuthorityReq] = useState('');
  const [annualIncomeMax, setAnnualIncomeMax] = useState('250000');
  const [minAcademicPercentage, setMinAcademicPercentage] = useState('60');
  const [minAge, setMinAge] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [benefits, setBenefits] = useState('');
  const [openingDate, setOpeningDate] = useState('2026-11-01');
  const [closingDate, setClosingDate] = useState('2027-01-31');
  const [officialApplicationUrl, setOfficialApplicationUrl] = useState(
    'https://scholarships.gov.in/'
  );
  const [officialSourceUrl, setOfficialSourceUrl] = useState(
    'https://scholarships.gov.in/'
  );
  const [verificationStatus, setVerificationStatus] =
    useState<OpportunityVerificationStatus>('Pending Verification');
  const [publicationStatus, setPublicationStatus] =
    useState<PublicationStatus>('draft');
  const [rejectionReason, setRejectionReason] = useState('');
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);

  // Catalog History & Quick-Action Confirm Modals
  const [historyItem, setHistoryItem] = useState<Opportunity | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    item: Opportunity;
    action: 'verify_publish' | 'suspend' | 'reject';
  } | null>(null);
  const [rejectInput, setRejectInput] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadAdminItems = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [
        list,
        sources,
        discoveries,
        studentList,
        statusList,
        adminList,
        docReqList,
        trackedList,
        jobsList,
        logsList,
        auditList,
      ] = await Promise.all([
        fetchAllOpportunitiesForAdmin(),
        fetchOfficialDiscoverySources(),
        listDiscoveredOpportunitiesAsAdmin().catch(() => []),
        listStudentProfilesForAdmin().catch(() => []),
        listStudentAccountStatusesForAdmin().catch(() => []),
        listAdminMembersForAdmin().catch(() => []),
        fetchDocumentRequirements().catch(() => []),
        listTrackedApplicationsForAdmin().catch(() => []),
        listAllNotificationJobsForAdmin().catch(() => []),
        listAllNotificationLogsForAdmin().catch(() => []),
        listAdminAuditLogs().catch(() => []),
      ]);
      setItems(list);
      setOfficialSources(sources);
      setDiscoveredList(discoveries);
      setStudents(studentList);
      setStudentStatuses(statusList);
      setAdminMembers(adminList);
      setDocumentReqs(docReqList);
      setTrackedApps(trackedList);
      setNotifJobs(jobsList);
      setNotifLogs(logsList);
      setAuditLogs(auditList);
      onDocumentRequirementsUpdated?.(docReqList);
    } catch (err) {
      setLoadError(extractFriendlyFirestoreMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = items.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.provider.toLowerCase().includes(q) ||
      item.schemeCategory.toLowerCase().includes(q);
    const matchesType = typeFilter === 'All' || item.opportunityType === typeFilter;
    const matchesStatus =
      statusFilter === 'All' || item.verificationStatus === statusFilter;
    const matchesPub =
      publicationFilter === 'All' || item.publicationStatus === publicationFilter;
    return matchesSearch && matchesType && matchesStatus && matchesPub;
  });

  const openCreateModal = (prefill?: Partial<DiscoveredOpportunityRecord>) => {
    setEditingId(null);
    setOpportunityType(prefill?.opportunityType ?? 'scholarship');
    setTitle(prefill?.opportunityName ?? '');
    setDescription('');
    setProvider(prefill?.sourceName ?? '');
    setSchemeCategory(
      prefill?.opportunityType === 'scheme'
        ? 'Central Government Schemes'
        : 'Merit-Based'
    );
    setEducationRequirements(['Undergraduate']);
    setCourseRequirementsCsv('All Recognized Courses');
    setAcademicYearCsv('');
    setInstitutionRestrictionsCsv('');
    setCategoryRequirementsCsv('All Categories');
    setStateRestrictionsCsv('All States & UTs');
    setDistrictRestrictionsCsv('All Districts');
    setRequiredDocumentsCsv(
      'Aadhaar Identity Proof, Income Certificate, Previous Examination Marks Card'
    );
    setIncomeAuthorityReq('');
    setAnnualIncomeMax('250000');
    setMinAcademicPercentage('60');
    setMinAge('');
    setMaxAge('');
    setBenefits('');
    setOpeningDate('2026-11-01');
    setClosingDate(
      prefill?.confirmedDeadline &&
        /^\d{4}-\d{2}-\d{2}$/.test(prefill.confirmedDeadline)
        ? prefill.confirmedDeadline
        : '2027-01-31'
    );
    setOfficialApplicationUrl(prefill?.officialUrl ?? 'https://scholarships.gov.in/');
    setOfficialSourceUrl(prefill?.officialUrl ?? 'https://scholarships.gov.in/');
    setVerificationStatus('Draft');
    setPublicationStatus('draft');
    setRejectionReason('');
    setErrors({});
    setModalOpen(true);
  };

  const openEditModal = (item: Opportunity) => {
    setEditingId(item.opportunityId);
    setOpportunityType(item.opportunityType);
    setTitle(item.title);
    setDescription(item.description);
    setProvider(item.provider);
    setSchemeCategory(item.schemeCategory);
    setEducationRequirements(item.educationRequirements);
    setCourseRequirementsCsv(item.courseRequirements.join(', '));
    setAcademicYearCsv((item.academicYearRequirements ?? []).join(', '));
    setInstitutionRestrictionsCsv((item.institutionRestrictions ?? []).join(', '));
    setCategoryRequirementsCsv(item.categoryRequirements.join(', '));
    setStateRestrictionsCsv(item.stateRestrictions.join(', '));
    setDistrictRestrictionsCsv(item.districtRestrictions.join(', '));
    setRequiredDocumentsCsv(item.requiredDocuments.join(', '));
    setIncomeAuthorityReq(
      item.issuingAuthorityRequirements?.['Income Certificate'] ?? ''
    );
    setAnnualIncomeMax(String(item.annualIncomeMax));
    setMinAcademicPercentage(String(item.minAcademicPercentage));
    setMinAge(item.minAge ? String(item.minAge) : '');
    setMaxAge(item.maxAge ? String(item.maxAge) : '');
    setBenefits(item.benefits);
    setOpeningDate(item.openingDate);
    setClosingDate(item.closingDate);
    setOfficialApplicationUrl(item.officialApplicationUrl);
    setOfficialSourceUrl(item.officialSourceUrl);
    setVerificationStatus(item.verificationStatus);
    setPublicationStatus(item.publicationStatus);
    setRejectionReason(item.rejectionReason ?? '');
    setErrors({});
    setModalOpen(true);
  };

  const parseCsv = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const toggleEducation = (level: EducationLevel) => {
    setEducationRequirements((prev) =>
      prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level]
    );
  };

  const writeAuditLogSafe = async (
    params: Omit<Parameters<typeof buildAdminAuditLogRecord>[0], 'actorUid' | 'actorEmail' | 'actorRole'>
  ) => {
    if (!actorUid) return;
    await recordAdminAuditLog(
      buildAdminAuditLogRecord({
        actorUid,
        actorEmail,
        actorRole: effectiveRole,
        ...params,
      })
    ).catch(() => undefined);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setActionBanner('');
    setActionError('');

    const formErrors = validateAdminOpportunityFull({
      title,
      description,
      provider,
      schemeCategory,
      benefits,
      openingDate,
      closingDate,
      officialApplicationUrl,
      officialSourceUrl,
      annualIncomeMax,
      minAcademicPercentage,
    });
    if (verificationStatus === 'Rejected' && !rejectionReason.trim()) {
      formErrors.rejectionReason = 'Provide a reason when marking an entry as Rejected.';
    }
    setErrors(formErrors);
    if (Object.keys(formErrors).length > 0) return;

    setSaving(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const isNew = !editingId;
      const opportunityId =
        editingId ||
        `${opportunityType === 'scheme' ? 'scheme' : 'sch'}-${Date.now().toString(36)}`;
      const existing = items.find((i) => i.opportunityId === editingId);
      const deadlineChanged = Boolean(existing && existing.closingDate !== closingDate.trim());
      const historyNote = `${todayIso}: ${isNew ? 'Created' : 'Updated'} by ${actorEmail} (Verification: ${verificationStatus}, Publication: ${publicationStatus}).`;

      const parsedMinAge = Number(minAge);
      const parsedMaxAge = Number(maxAge);
      const academicYearReqs = parseCsv(academicYearCsv);
      const institutionReqs = parseCsv(institutionRestrictionsCsv);
      const authReqs = incomeAuthorityReq.trim()
        ? { 'Income Certificate': incomeAuthorityReq.trim() }
        : undefined;

      await saveOpportunityAsAdmin(
        {
          opportunityId,
          opportunityType,
          title,
          description,
          provider,
          schemeCategory,
          educationRequirements,
          courseRequirements: parseCsv(courseRequirementsCsv),
          annualIncomeMax: Number(annualIncomeMax) || 0,
          categoryRequirements: parseCsv(categoryRequirementsCsv),
          stateRestrictions: parseCsv(stateRestrictionsCsv),
          districtRestrictions: parseCsv(districtRestrictionsCsv),
          minAcademicPercentage: Number(minAcademicPercentage) || 0,
          requiredDocuments: parseCsv(requiredDocumentsCsv),
          benefits,
          openingDate,
          closingDate,
          officialApplicationUrl,
          officialSourceUrl,
          lastVerifiedDate: todayIso,
          verificationStatus,
          publicationStatus,
          verifiedBy:
            verificationStatus === 'Verified'
              ? actorEmail
              : existing?.verifiedBy,
          rejectionReason:
            verificationStatus === 'Rejected'
              ? rejectionReason.trim()
              : undefined,
          verificationHistory: [
            historyNote,
            ...(existing?.verificationHistory ?? []),
          ].slice(0, 20),
          minAge: parsedMinAge > 0 ? parsedMinAge : undefined,
          maxAge: parsedMaxAge > 0 ? parsedMaxAge : undefined,
          academicYearRequirements:
            academicYearReqs.length > 0 ? academicYearReqs : undefined,
          institutionRestrictions:
            institutionReqs.length > 0 ? institutionReqs : undefined,
          issuingAuthorityRequirements: authReqs,
        },
        isNew,
        actorEmail
      );

      await writeAuditLogSafe({
        action: deadlineChanged
          ? 'deadline_updated'
          : isNew
            ? 'opportunity_created'
            : 'opportunity_updated',
        targetType: 'opportunity',
        targetId: opportunityId,
        targetLabel: title,
        summary: deadlineChanged
          ? `Updated deadline from ${existing?.closingDate} to ${closingDate} (Verification: ${verificationStatus}, Publication: ${publicationStatus}).`
          : `${isNew ? 'Created' : 'Updated'} ${opportunityType} record (Verification: ${verificationStatus}, Publication: ${publicationStatus}).`,
      });

      setModalOpen(false);
      setActionBanner(
        `Saved "${title}" to Firestore /opportunities.${deadlineChanged ? ' Deadline version incremented for tracked student rescheduling.' : ''}`
      );
      await loadAdminItems();
      onOpportunitiesUpdated();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    setActionBanner('');
    setActionError('');
    try {
      const added = await seedDemonstrationRecordsAsAdmin();
      if (added > 0) {
        await writeAuditLogSafe({
          action: 'opportunity_created',
          targetType: 'opportunity',
          targetId: 'demo-seed',
          targetLabel: 'Demonstration Records',
          summary: `Seeded ${added} Demonstration Record(s) into /opportunities.`,
        });
      }
      setActionBanner(
        added > 0
          ? `Seeded ${added} Demonstration Record(s) into Firestore /opportunities.`
          : 'All Demonstration Records already exist in Firestore /opportunities.'
      );
      await loadAdminItems();
      onOpportunitiesUpdated();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleConfirmedCatalogAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmAction) return;
    const { item, action } = confirmAction;
    if (action === 'reject' && !rejectInput.trim()) {
      setActionError('Provide a reason before rejecting an opportunity.');
      return;
    }

    setConfirmBusy(true);
    setActionBanner('');
    setActionError('');
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      if (action === 'verify_publish') {
        await updateOpportunityStatusAsAdmin(
          item,
          'published',
          'Verified',
          `${todayIso}: ${actorEmail} verified official source and published entry.`,
          actorEmail
        );
        await writeAuditLogSafe({
          action: 'opportunity_published',
          targetType: 'opportunity',
          targetId: item.opportunityId,
          targetLabel: item.title,
          summary: `Verified official source (${item.officialSourceUrl}) and published "${item.title}".`,
        });
        setActionBanner(`Verified and published "${item.title}".`);
      } else if (action === 'suspend') {
        await updateOpportunityStatusAsAdmin(
          item,
          'suspended',
          item.verificationStatus,
          `${todayIso}: ${actorEmail} suspended publication.`
        );
        await writeAuditLogSafe({
          action: 'opportunity_suspended',
          targetType: 'opportunity',
          targetId: item.opportunityId,
          targetLabel: item.title,
          summary: `Suspended publication for "${item.title}" from student view.`,
        });
        setActionBanner(`Suspended "${item.title}".`);
      } else {
        await updateOpportunityStatusAsAdmin(
          item,
          'suspended',
          'Rejected',
          `${todayIso}: ${actorEmail} rejected entry (${rejectInput.trim()}).`,
          undefined,
          rejectInput.trim()
        );
        await writeAuditLogSafe({
          action: 'opportunity_rejected',
          targetType: 'opportunity',
          targetId: item.opportunityId,
          targetLabel: item.title,
          summary: `Rejected "${item.title}". Reason: ${rejectInput.trim()}`,
        });
        setActionBanner(`Marked "${item.title}" as Rejected.`);
      }
      setConfirmAction(null);
      setRejectInput('');
      await loadAdminItems();
      onOpportunitiesUpdated();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleProbeDiscovery = async (e: FormEvent) => {
    e.preventDefault();
    setActionBanner('');
    setActionError('');
    setProbing(true);
    try {
      const { candidate, reachability } = await probeOfficialSourceCandidate({
        opportunityName: probeName,
        officialUrl: probeUrl,
        opportunityType: probeType,
        confirmedDeadline: probeDeadline,
        notes: probeNotes,
      });
      await saveDiscoveredCandidateAsAdmin(candidate);
      setProbeName('');
      setProbeNotes('');
      setActionBanner(
        `Added candidate "${candidate.opportunityName}" as Unverified Discovery (${reachability.note}).`
      );
      await loadAdminItems();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : extractFriendlyFirestoreMessage(err)
      );
    } finally {
      setProbing(false);
    }
  };

  const handleRejectDiscovery = async (disc: DiscoveredOpportunityRecord) => {
    setActionBanner('');
    setActionError('');
    try {
      await updateDiscoveredStatusAsAdmin(
        disc.discoveryId,
        'Rejected Discovery',
        `Rejected during admin verification review by ${actorEmail}.`
      );
      await writeAuditLogSafe({
        action: 'discovery_rejected',
        targetType: 'discovery',
        targetId: disc.discoveryId,
        targetLabel: disc.opportunityName,
        summary: `Rejected discovery candidate from ${disc.sourceName}.`,
      });
      setActionBanner(`Marked "${disc.opportunityName}" as Rejected Discovery.`);
      await loadAdminItems();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    }
  };

  const handlePromoteDiscovery = async (disc: DiscoveredOpportunityRecord) => {
    setActionBanner('');
    setActionError('');
    try {
      const newOppId = `${disc.opportunityType === 'scheme' ? 'scheme' : 'sch'}-disc-${Date.now().toString(36)}`;
      const todayIso = new Date().toISOString().slice(0, 10);
      await saveOpportunityAsAdmin(
        {
          opportunityId: newOppId,
          opportunityType: disc.opportunityType,
          title: disc.opportunityName,
          description: `Official verified entry promoted from ${disc.sourceName}. Review official guidelines directly at ${disc.officialUrl}.`,
          provider: disc.sourceName,
          schemeCategory:
            disc.opportunityType === 'scheme'
              ? 'Central Government Schemes'
              : 'Merit-Based',
          educationRequirements: ['Undergraduate'],
          courseRequirements: ['All Recognized Courses'],
          annualIncomeMax: 0,
          categoryRequirements: ['All Categories'],
          stateRestrictions: ['All States & UTs'],
          districtRestrictions: ['All Districts'],
          minAcademicPercentage: 0,
          requiredDocuments: ['Aadhaar Identity Proof'],
          benefits: 'Official benefit details published on the verified source portal.',
          openingDate: todayIso,
          closingDate: /^\d{4}-\d{2}-\d{2}$/.test(disc.confirmedDeadline)
            ? disc.confirmedDeadline
            : 'Rolling',
          officialApplicationUrl: disc.officialUrl,
          officialSourceUrl: disc.officialUrl,
          lastVerifiedDate: todayIso,
          verificationStatus: 'Verified',
          publicationStatus: 'published',
          verifiedBy: actorEmail,
          verificationHistory: [
            `${todayIso}: Promoted & Verified from Discovery Queue by ${actorEmail}.`,
          ],
        },
        true,
        actorEmail
      );
      await updateDiscoveredStatusAsAdmin(
        disc.discoveryId,
        'Verified & Published',
        `Promoted and published to /opportunities as ${newOppId}.`,
        newOppId
      );
      await writeAuditLogSafe({
        action: 'discovery_verified',
        targetType: 'discovery',
        targetId: newOppId,
        targetLabel: disc.opportunityName,
        summary: `Promoted discovery candidate from ${disc.sourceName} and published to /opportunities.`,
      });
      setActionBanner(
        `Promoted "${disc.opportunityName}" to Verified & Published in /opportunities.`
      );
      await loadAdminItems();
      onOpportunitiesUpdated();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    }
  };

  const handleUpdateStudentStatus = async (params: {
    uid: string;
    email: string;
    nextStatus: StudentAccountStatus;
    reason: string;
  }) => {
    setActionBanner('');
    setActionError('');
    try {
      await setStudentAccountStatusAsAdmin({
        uid: params.uid,
        email: params.email,
        accountStatus: params.nextStatus,
        reason: params.reason,
        actor: { uid: actorUid, email: actorEmail, role: effectiveRole },
      });
      setActionBanner(
        `Student account ${params.email} marked as ${params.nextStatus}.`
      );
      await loadAdminItems();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    }
  };

  const handleAssignAdminRole = async (params: {
    targetEmail: string;
    role: AdminRole;
  }) => {
    await assignRoleViaBackend(params);
    await writeAuditLogSafe({
      action: 'admin_role_updated',
      targetType: 'admin_role',
      targetId: params.targetEmail,
      targetLabel: params.targetEmail,
      summary: `Assigned Firebase custom claim & role "${params.role}" to ${params.targetEmail}.`,
    });
    await loadAdminItems();
  };

  const handleSaveDocReq = async (
    config: Omit<DocumentRequirementConfig, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => {
    setActionBanner('');
    setActionError('');
    try {
      await saveDocumentRequirementAsAdmin({
        config,
        isNew,
        actor: { uid: actorUid, email: actorEmail, role: effectiveRole },
      });
      setActionBanner(
        `${isNew ? 'Added' : 'Updated'} centralized document rule "${config.documentType}".`
      );
      await loadAdminItems();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    }
  };

  const handleDeleteDocReq = async (config: DocumentRequirementConfig) => {
    setActionBanner('');
    setActionError('');
    try {
      await deleteDocumentRequirementAsAdmin({
        config,
        actor: { uid: actorUid, email: actorEmail, role: effectiveRole },
      });
      setActionBanner(`Removed document requirement rule "${config.documentType}".`);
      await loadAdminItems();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    }
  };

  const handleSeedStandardDocPolicies = async () => {
    setActionBanner('');
    setActionError('');
    try {
      const existingIds = new Set(documentReqs.map((r) => r.requirementId));
      let added = 0;
      for (const policy of STANDARD_DOCUMENT_POLICIES) {
        if (!existingIds.has(policy.requirementId)) {
          await saveDocumentRequirementAsAdmin({
            config: {
              ...policy,
              updatedBy: actorEmail,
              updatedAtIst: '',
            },
            isNew: true,
            actor: { uid: actorUid, email: actorEmail, role: effectiveRole },
          });
          added += 1;
        }
      }
      setActionBanner(
        added > 0
          ? `Loaded ${added} standard document requirement rule(s).`
          : 'All standard document policies are already configured.'
      );
      await loadAdminItems();
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    }
  };

  const handleRetryNotificationJob = async (job: NotificationJob) => {
    setActionBanner('');
    setActionError('');
    try {
      const result = await retryNotificationJobAsAdmin(job);
      setActionBanner(
        `Retried notification job (${result.job.channel}) -> status: ${result.job.status}.`
      );
      await loadAdminItems();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : extractFriendlyFirestoreMessage(err)
      );
    }
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Overview & Reports' },
    { id: 'catalog', label: `Scholarships & Schemes (${items.length})` },
    { id: 'discovery', label: `Discovery Queue (${discoveredList.length})` },
    { id: 'students', label: `Students & Roles (${students.length})` },
    { id: 'documents', label: `Document Rules (${documentReqs.length})` },
    { id: 'notifications', label: `Notifications (${notifJobs.length})` },
    { id: 'audit', label: `Audit Logs (${auditLogs.length})` },
  ];

  return (
    <PortalLayout
      currentRoute="/admin"
      pageTitle="Admin Governance & Management Portal"
      pageSubtitle="Role-verified administration across scholarships, government schemes, student privacy governance, document policies, notification retries, and immutable audit logs."
      onNavigate={onNavigate}
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={seeding}
            onClick={handleSeedDemo}
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            Seed Demo Records
          </Button>
          <Button size="sm" onClick={() => openCreateModal()}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Opportunity
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs text-slate-700 flex items-start gap-2.5">
          <ShieldCheck
            className="h-4 w-4 shrink-0 text-blue-700 mt-0.5"
            aria-hidden="true"
          />
          <p>
            Signed in as <span className="font-semibold text-slate-900">{actorEmail}</span>{' '}
            ({formatAdminRoleLabel(effectiveRole)}). Protected by Firestore{' '}
            <code className="font-mono">isAdmin()</code> /{' '}
            <code className="font-mono">isSuperAdmin()</code> rules and Firebase custom
            claims. Private student Document Vault certificates remain isolated to owners.
          </p>
        </div>

        {/* Phase 9 Tab Navigation */}
        <div
          role="tablist"
          aria-label="Admin portal modules"
          className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-blue-700 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {actionBanner && <PhaseNotice title="Updated" body={actionBanner} />}
        {actionError && (
          <PhaseNotice title="Action failed" body={actionError} tone="warning" />
        )}

        {loading && <LoadingRows rows={4} />}

        {!loading && loadError && (
          <ErrorState description={loadError} onRetry={loadAdminItems} />
        )}

        {!loading && !loadError && activeTab === 'overview' && (
          <AdminOverviewAnalyticsPanel
            students={students}
            accountStatuses={studentStatuses}
            opportunities={items}
            trackedApplications={trackedApps}
            notificationJobs={notifJobs}
            notificationLogs={notifLogs}
            auditLogs={auditLogs}
          />
        )}

        {!loading && !loadError && activeTab === 'catalog' && (
          <>
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <TextField
                  id="admin-search"
                  label="Search Catalog"
                  placeholder="Title, ministry/provider, or category..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <SelectField
                id="admin-type-filter"
                label="Type"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as 'All' | OpportunityType)
                }
                options={[
                  { value: 'All', label: 'All Types (Scholarships & Schemes)' },
                  { value: 'scholarship', label: 'Scholarships Only' },
                  { value: 'scheme', label: 'Government Schemes Only' },
                ]}
              />
              <SelectField
                id="admin-status-filter"
                label="Verification Status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'All' | OpportunityVerificationStatus
                  )
                }
                options={[
                  { value: 'All', label: 'All Verification Statuses' },
                  { value: 'Draft', label: 'Draft' },
                  { value: 'Pending Verification', label: 'Pending Verification' },
                  { value: 'Verified', label: 'Verified' },
                  { value: 'Demonstration Record', label: 'Demonstration Record' },
                  { value: 'Expired', label: 'Expired' },
                  { value: 'Rejected', label: 'Rejected' },
                ]}
              />
              <div className="sm:col-span-2">
                <SelectField
                  id="admin-pub-filter"
                  label="Publication State"
                  value={publicationFilter}
                  onChange={(e) =>
                    setPublicationFilter(e.target.value as 'All' | PublicationStatus)
                  }
                  options={[
                    { value: 'All', label: 'All Publication States' },
                    { value: 'published', label: 'Published (Live)' },
                    { value: 'draft', label: 'Draft (Hidden)' },
                    { value: 'suspended', label: 'Suspended' },
                  ]}
                />
              </div>
            </div>

            {items.length === 0 ? (
              <EmptyState
                title="No opportunities in Firestore yet"
                description="Seed the clearly labelled Demonstration Records or add your first verified scholarship or government scheme."
                actionLabel="Seed Demo Records"
                onAction={handleSeedDemo}
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                title="No opportunities match your filter"
                description="Clear the search keyword or verification/type filters."
                actionLabel="Clear Filters"
                onAction={() => {
                  setSearch('');
                  setTypeFilter('All');
                  setStatusFilter('All');
                  setPublicationFilter('All');
                }}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-5 py-3.5">Opportunity</th>
                      <th className="px-4 py-3.5">Type &amp; Category</th>
                      <th className="px-4 py-3.5">Closing (Ver)</th>
                      <th className="px-4 py-3.5">Lifecycle Status</th>
                      <th className="px-4 py-3.5">Verified By</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((item) => {
                      const lifecycle = resolveOpportunityLifecycleDisplay(item);
                      return (
                        <tr key={item.opportunityId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4 max-w-xs">
                            <button
                              type="button"
                              onClick={() => onOpenOpportunity(item.opportunityId)}
                              className="text-left font-semibold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer"
                            >
                              {item.title}
                            </button>
                            <p className="text-xs text-slate-500 truncate">
                              {item.provider}
                            </p>
                          </td>
                          <td className="px-4 py-4 text-xs text-slate-700">
                            <span className="capitalize font-medium">
                              {item.opportunityType}
                            </span>{' '}
                            · {item.schemeCategory}
                          </td>
                          <td className="px-4 py-4 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                            {item.closingDate} (v{item.deadlineVersion ?? 1})
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <StatusText
                              tone={
                                lifecycle === 'Suspended'
                                  ? 'warning'
                                  : getVerificationTone(item.verificationStatus)
                              }
                              label={lifecycle}
                            />
                          </td>
                          <td className="px-4 py-4 text-xs text-slate-600">
                            <p>{item.verifiedBy || 'Unassigned'}</p>
                            <p className="font-mono text-[11px] text-slate-400">
                              {item.lastVerifiedDate}
                            </p>
                          </td>
                          <td className="px-5 py-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setHistoryItem(item)}
                              >
                                <History className="h-3.5 w-3.5" aria-hidden="true" />
                                History
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditModal(item)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                              {(item.verificationStatus !== 'Verified' ||
                                item.publicationStatus !== 'published') && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    setConfirmAction({
                                      item,
                                      action: 'verify_publish',
                                    })
                                  }
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 text-emerald-700"
                                    aria-hidden="true"
                                  />
                                  Verify &amp; Publish
                                </Button>
                              )}
                              {item.publicationStatus === 'published' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setConfirmAction({ item, action: 'suspend' })
                                  }
                                >
                                  Suspend
                                </Button>
                              )}
                              {item.verificationStatus !== 'Rejected' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setRejectInput('');
                                    setConfirmAction({ item, action: 'reject' });
                                  }}
                                >
                                  <XCircle
                                    className="h-3.5 w-3.5 text-red-700"
                                    aria-hidden="true"
                                  />
                                  Reject
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* Phase 6 + 9: Official Discovery Sources & Verification Queue */}
        {!loading && !loadError && activeTab === 'discovery' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Approved Official Discovery Sources (Allowlist Only)
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                Only approved HTTPS government &amp; statutory portals are permitted.
                CommunityConnect does not scrape restricted websites and never
                auto-publishes unverified entries to students.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {officialSources.map((src) => (
                  <div
                    key={src.sourceId}
                    className="rounded-lg border border-slate-200 p-3.5 text-xs space-y-1"
                  >
                    <p className="font-semibold text-slate-900">{src.sourceName}</p>
                    <p className="text-slate-600">
                      {src.sourceType} · {src.region}
                    </p>
                    <button
                      type="button"
                      onClick={() => setProbeUrl(src.officialUrl)}
                      className="font-mono text-blue-700 hover:underline cursor-pointer"
                    >
                      {src.officialUrl}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Probe Candidate Form */}
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold text-slate-900">
                Check Official Portal &amp; Queue Candidate for Verification
              </h2>
              <form
                onSubmit={handleProbeDiscovery}
                className="mt-4 grid gap-4 sm:grid-cols-2"
              >
                <TextField
                  id="disc-name"
                  label="Candidate Opportunity Name"
                  placeholder="e.g. NSP Central Sector Merit Scheme 2026-27"
                  value={probeName}
                  onChange={(e) => setProbeName(e.target.value)}
                  required
                />
                <TextField
                  id="disc-url"
                  label="Official HTTPS Source URL (Allowlisted)"
                  value={probeUrl}
                  onChange={(e) => setProbeUrl(e.target.value)}
                  required
                />
                <SelectField
                  id="disc-type"
                  label="Candidate Type"
                  value={probeType}
                  onChange={(e) =>
                    setProbeType(e.target.value as OpportunityType)
                  }
                  options={[
                    { value: 'scholarship', label: 'Scholarship' },
                    { value: 'scheme', label: 'Government Scheme' },
                  ]}
                />
                <TextField
                  id="disc-deadline"
                  label="Confirmed Deadline (or Pending Official Confirmation)"
                  value={probeDeadline}
                  onChange={(e) => setProbeDeadline(e.target.value)}
                />
                <div className="sm:col-span-2">
                  <TextField
                    id="disc-notes"
                    label="Circular Reference / Verification Notes"
                    placeholder="Official notice number or verification observation"
                    value={probeNotes}
                    onChange={(e) => setProbeNotes(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <Button type="submit" loading={probing}>
                    <SearchCheck className="h-4 w-4" aria-hidden="true" />
                    Check Official Source &amp; Queue
                  </Button>
                </div>
              </form>
            </section>

            {/* Discovered Queue Table */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Discovered Opportunity Verification Queue
                </h2>
              </div>
              {discoveredList.length === 0 ? (
                <div className="p-6 text-sm text-slate-600">
                  No candidate discoveries queued yet. Use the form above to check an
                  official portal URL.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Candidate Name</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Last Checked</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Review Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {discoveredList.map((disc) => (
                      <tr key={disc.discoveryId}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {disc.opportunityName}
                          </p>
                          <p className="text-slate-500">{disc.notes}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {disc.sourceName}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                          {disc.lastCheckedDate}
                        </td>
                        <td className="px-4 py-3">
                          <StatusText
                            tone={
                              disc.verificationStatus === 'Verified & Published'
                                ? 'success'
                                : disc.verificationStatus === 'Rejected Discovery'
                                  ? 'danger'
                                  : 'warning'
                            }
                            label={disc.verificationStatus}
                          />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {disc.verificationStatus === 'Unverified Discovery' && (
                            <div className="inline-flex items-center gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handlePromoteDiscovery(disc)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                                Verify &amp; Publish
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleRejectDiscovery(disc)}
                              >
                                <XCircle className="h-3.5 w-3.5 text-red-700" />
                                Reject
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}

        {!loading && !loadError && activeTab === 'students' && (
          <AdminStudentsRolesPanel
            students={students}
            accountStatuses={studentStatuses}
            adminMembers={adminMembers}
            callerRole={effectiveRole}
            callerEmail={actorEmail}
            onUpdateStudentStatus={handleUpdateStudentStatus}
            onAssignAdminRole={handleAssignAdminRole}
          />
        )}

        {!loading && !loadError && activeTab === 'documents' && (
          <AdminDocumentRequirementsPanel
            requirements={documentReqs}
            onSaveRequirement={handleSaveDocReq}
            onDeleteRequirement={handleDeleteDocReq}
            onSeedStandardPolicies={handleSeedStandardDocPolicies}
          />
        )}

        {!loading && !loadError && activeTab === 'notifications' && (
          <AdminNotificationsMonitor
            jobs={notifJobs}
            logs={notifLogs}
            onRetryJob={handleRetryNotificationJob}
          />
        )}

        {!loading && !loadError && activeTab === 'audit' && (
          <AdminAuditLogsPanel logs={auditLogs} />
        )}
      </div>

      {/* Add / Edit Opportunity Modal */}
      <DetailModal
        open={modalOpen}
        title={editingId ? 'Edit Opportunity Record' : 'Add Opportunity Record'}
        subtitle="Writes structured eligibility rules, required documents, deadlines, and official URLs to Firestore /opportunities."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="adm-type"
              label="Opportunity Type"
              value={opportunityType}
              onChange={(e) => {
                const nextType = e.target.value as OpportunityType;
                setOpportunityType(nextType);
                setSchemeCategory(
                  nextType === 'scheme'
                    ? 'Central Government Schemes'
                    : 'Merit-Based'
                );
              }}
              options={[
                { value: 'scholarship', label: 'Scholarship' },
                { value: 'scheme', label: 'Government Scheme' },
              ]}
            />
            <SelectField
              id="adm-category"
              label="Category"
              value={schemeCategory}
              onChange={(e) => setSchemeCategory(e.target.value)}
              options={(opportunityType === 'scheme'
                ? SCHEME_CATEGORIES
                : SCHOLARSHIP_CATEGORIES
              ).map((c) => ({ value: c, label: c }))}
            />
          </div>

          <TextField
            id="adm-title"
            label="Opportunity Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            error={errors.title}
            required
          />

          <TextField
            id="adm-provider"
            label="Sponsor / Ministry / Department"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            error={errors.provider}
            required
          />

          <div>
            <label
              htmlFor="adm-desc"
              className="block text-sm font-medium text-slate-800"
            >
              Description
            </label>
            <textarea
              id="adm-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {errors.description && (
              <p className="mt-1 text-xs font-medium text-red-600">
                {errors.description}
              </p>
            )}
          </div>

          <TextField
            id="adm-benefits"
            label="Benefits Summary"
            value={benefits}
            onChange={(e) => setBenefits(e.target.value)}
            error={errors.benefits}
            required
          />

          <div>
            <p className="text-sm font-medium text-slate-800">
              Education Requirements
            </p>
            <div className="mt-2 flex flex-wrap gap-3">
              {EDUCATION_OPTIONS.map((lvl) => (
                <label
                  key={lvl}
                  className="inline-flex items-center gap-2 text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={educationRequirements.includes(lvl)}
                    onChange={() => toggleEducation(lvl)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>{lvl}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="adm-states"
              label="State Restrictions (comma-separated)"
              value={stateRestrictionsCsv}
              onChange={(e) => setStateRestrictionsCsv(e.target.value)}
            />
            <TextField
              id="adm-districts"
              label="District Restrictions (comma-separated)"
              value={districtRestrictionsCsv}
              onChange={(e) => setDistrictRestrictionsCsv(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="adm-courses"
              label="Course Requirements (comma-separated)"
              value={courseRequirementsCsv}
              onChange={(e) => setCourseRequirementsCsv(e.target.value)}
            />
            <TextField
              id="adm-categories"
              label="Category Requirements (comma-separated)"
              value={categoryRequirementsCsv}
              onChange={(e) => setCategoryRequirementsCsv(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="adm-years"
              label="Eligible Academic Years (optional, comma-separated)"
              placeholder="e.g. 1st Year, 2nd Year"
              value={academicYearCsv}
              onChange={(e) => setAcademicYearCsv(e.target.value)}
            />
            <TextField
              id="adm-inst"
              label="Institution Restrictions (optional, comma-separated)"
              placeholder="e.g. AICTE Approved, Government"
              value={institutionRestrictionsCsv}
              onChange={(e) => setInstitutionRestrictionsCsv(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="adm-docs"
              label="Required Documents (comma-separated)"
              value={requiredDocumentsCsv}
              onChange={(e) => setRequiredDocumentsCsv(e.target.value)}
            />
            <TextField
              id="adm-income-auth"
              label="Required Income Cert Authority (optional)"
              placeholder="e.g. Tahsildar"
              value={incomeAuthorityReq}
              onChange={(e) => setIncomeAuthorityReq(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <TextField
              id="adm-income"
              label="Max Income (₹)"
              type="number"
              value={annualIncomeMax}
              onChange={(e) => setAnnualIncomeMax(e.target.value)}
              error={errors.annualIncomeMax}
            />
            <TextField
              id="adm-pct"
              label="Min Marks (%)"
              type="number"
              value={minAcademicPercentage}
              onChange={(e) => setMinAcademicPercentage(e.target.value)}
              error={errors.minAcademicPercentage}
            />
            <TextField
              id="adm-min-age"
              label="Min Age (opt)"
              type="number"
              value={minAge}
              onChange={(e) => setMinAge(e.target.value)}
            />
            <TextField
              id="adm-max-age"
              label="Max Age (opt)"
              type="number"
              value={maxAge}
              onChange={(e) => setMaxAge(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="adm-open"
              label="Opening Date"
              type="date"
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
            />
            <TextField
              id="adm-close"
              label="Closing Date (or Rolling)"
              value={closingDate}
              onChange={(e) => setClosingDate(e.target.value)}
              error={errors.closingDate}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="adm-apply-url"
              label="Official Application URL"
              value={officialApplicationUrl}
              onChange={(e) => setOfficialApplicationUrl(e.target.value)}
              error={errors.officialApplicationUrl}
            />
            <TextField
              id="adm-source-url"
              label="Official Source URL"
              value={officialSourceUrl}
              onChange={(e) => setOfficialSourceUrl(e.target.value)}
              error={errors.officialSourceUrl}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="adm-verif"
              label="Verification Status"
              value={verificationStatus}
              onChange={(e) =>
                setVerificationStatus(e.target.value as OpportunityVerificationStatus)
              }
              options={[
                { value: 'Draft', label: 'Draft' },
                { value: 'Pending Verification', label: 'Pending Verification' },
                { value: 'Verified', label: 'Verified' },
                { value: 'Demonstration Record', label: 'Demonstration Record' },
                { value: 'Expired', label: 'Expired' },
                { value: 'Rejected', label: 'Rejected' },
              ]}
            />
            <SelectField
              id="adm-pub"
              label="Publication Status"
              value={publicationStatus}
              onChange={(e) =>
                setPublicationStatus(e.target.value as PublicationStatus)
              }
              options={[
                { value: 'draft', label: 'Draft (Admin Only)' },
                { value: 'published', label: 'Published (Visible to Students)' },
                { value: 'suspended', label: 'Suspended' },
              ]}
            />
          </div>

          {verificationStatus === 'Rejected' && (
            <TextField
              id="adm-reject-reason"
              label="Rejection Reason"
              placeholder="e.g. Official portal circular withdrawn"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              error={errors.rejectionReason}
              required
            />
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save to Firestore
            </Button>
          </div>
        </form>
      </DetailModal>

      {/* Opportunity Verification & Deadline Change History Modal */}
      <DetailModal
        open={Boolean(historyItem)}
        title="Opportunity Verification & Deadline History"
        subtitle={historyItem?.title}
        onClose={() => setHistoryItem(null)}
      >
        {historyItem && (
          <div className="space-y-5 text-xs">
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
              <div>
                <p className="text-slate-500">Current Lifecycle</p>
                <p className="font-semibold text-slate-900">
                  {resolveOpportunityLifecycleDisplay(historyItem)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Verified By / Date</p>
                <p className="font-semibold text-slate-900">
                  {historyItem.verifiedBy || 'Unassigned'} ({historyItem.lastVerifiedDate})
                </p>
              </div>
              {historyItem.rejectionReason && (
                <div className="sm:col-span-2">
                  <p className="text-slate-500">Rejection Reason</p>
                  <p className="font-medium text-red-700">{historyItem.rejectionReason}</p>
                </div>
              )}
            </div>

            <div>
              <h4 className="font-semibold text-slate-900 mb-2">
                Verification &amp; Status Change Log
              </h4>
              {historyItem.verificationHistory.length === 0 ? (
                <p className="text-slate-500">No verification entries recorded.</p>
              ) : (
                <ul className="space-y-1.5 list-disc pl-4 text-slate-700">
                  {historyItem.verificationHistory.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="font-semibold text-slate-900 mb-2">
                Deadline Revision Log (Current Version: v{historyItem.deadlineVersion ?? 1})
              </h4>
              {(historyItem.deadlineHistory ?? []).length === 0 ? (
                <p className="text-slate-500">No deadline changes recorded.</p>
              ) : (
                <ul className="space-y-1.5 list-disc pl-4 text-slate-700">
                  {(historyItem.deadlineHistory ?? []).map((entry, idx) => (
                    <li key={idx}>
                      {entry.changedAtIst} · {entry.changedBy}: {entry.previousClosingDate}{' '}
                      {'->'} {entry.newClosingDate} (v{entry.deadlineVersion})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DetailModal>

      {/* Catalog Quick-Action Confirmation Modal */}
      <DetailModal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.action === 'verify_publish'
            ? 'Confirm Verify & Publish'
            : confirmAction?.action === 'suspend'
              ? 'Confirm Suspend Publication'
              : 'Confirm Reject Opportunity'
        }
        subtitle={confirmAction?.item.title}
        onClose={() => setConfirmAction(null)}
      >
        <form onSubmit={handleConfirmedCatalogAction} className="space-y-4">
          <p className="text-sm text-slate-600">
            {confirmAction?.action === 'verify_publish'
              ? `Publishing confirms that "${confirmAction.item.title}" has been verified against ${confirmAction.item.officialSourceUrl} by ${actorEmail}.`
              : confirmAction?.action === 'suspend'
                ? 'Suspending removes this opportunity from public student listings while retaining tracked history.'
                : 'Rejecting marks this record Rejected and suspends public visibility.'}
          </p>
          {confirmAction?.action === 'reject' && (
            <TextField
              id="adm-confirm-reject-reason"
              label="Rejection Reason (Required)"
              placeholder="e.g. Official portal source could not be verified"
              value={rejectInput}
              onChange={(e) => setRejectInput(e.target.value)}
              required
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmAction(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={confirmBusy}>
              Confirm Action
            </Button>
          </div>
        </form>
      </DetailModal>
    </PortalLayout>
  );
}
