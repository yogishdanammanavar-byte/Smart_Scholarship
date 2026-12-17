import { useState, type FormEvent } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FolderLock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AppRoute,
  ValidationErrors,
  VaultCategory,
  VaultDocument,
} from '../types';
import {
  COMMON_DOCUMENT_TYPES,
  computeEffectiveDocumentStatus,
  summarizeVaultMetrics,
  VAULT_CATEGORIES,
} from '../utils/documentReuse';
import { validateVaultUpload } from '../utils/validation';
import {
  deleteVaultDocument,
  extractFriendlyFirestoreMessage,
  getPrivateDocumentDownloadUrl,
  updateVaultDocumentMetadata,
  uploadVaultDocument,
  useAuth,
} from '../firebase';
import { PortalLayout } from '../components/layout/PortalLayout';
import { Button } from '../components/ui/Button';
import { SelectField, TextField } from '../components/ui/FormField';
import { EmptyState, LoadingRows, PhaseNotice } from '../components/ui/StateDisplay';
import { StatusText } from '../components/ui/StatusText';
import { DetailModal } from '../components/ui/DetailModal';

interface DocumentVaultPageProps {
  documents: VaultDocument[];
  loading: boolean;
  onDocumentsChange: (next: VaultDocument[]) => void;
  onNavigate: (route: AppRoute) => void;
}

export function DocumentVaultPage({
  documents,
  loading,
  onDocumentsChange,
  onNavigate,
}: DocumentVaultPageProps) {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<'All' | VaultCategory>('All');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [replacingDoc, setReplacingDoc] = useState<VaultDocument | null>(null);
  const [editingDoc, setEditingDoc] = useState<VaultDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    doc: VaultDocument;
    url: string;
  } | null>(null);

  // Upload / Edit Form State
  const [documentName, setDocumentName] = useState('');
  const [vaultCategory, setVaultCategory] = useState<VaultCategory>('Income Certificates');
  const [documentType, setDocumentType] = useState('Income Certificate');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [issuingAuthority, setIssuingAuthority] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  const metrics = summarizeVaultMetrics(documents);
  const latestDocs = documents.filter((d) => d.isLatestVersion);
  const visibleDocs = latestDocs.filter(
    (d) => selectedCategory === 'All' || d.vaultCategory === selectedCategory
  );

  const openUploadModal = (replaceTarget: VaultDocument | null = null) => {
    setActionError('');
    setErrors({});
    setSelectedFile(null);
    setReplacingDoc(replaceTarget);
    if (replaceTarget) {
      setDocumentName(replaceTarget.documentName);
      setVaultCategory(replaceTarget.vaultCategory);
      setDocumentType(replaceTarget.documentType);
      setReferenceNumber(replaceTarget.referenceNumber);
      setIssuingAuthority(replaceTarget.issuingAuthority);
      setIssueDate(replaceTarget.issueDate);
      setExpiryDate(replaceTarget.expiryDate);
    } else {
      setDocumentName('');
      setVaultCategory('Income Certificates');
      setDocumentType('Income Certificate');
      setReferenceNumber('');
      setIssuingAuthority('');
      setIssueDate('');
      setExpiryDate('');
    }
    setShowUploadModal(true);
  };

  const openEditModal = (docItem: VaultDocument) => {
    setActionError('');
    setErrors({});
    setEditingDoc(docItem);
    setDocumentName(docItem.documentName);
    setVaultCategory(docItem.vaultCategory);
    setDocumentType(docItem.documentType);
    setReferenceNumber(docItem.referenceNumber);
    setIssuingAuthority(docItem.issuingAuthority);
    setIssueDate(docItem.issueDate);
    setExpiryDate(docItem.expiryDate);
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setActionError('');
    setActionNotice('');

    const nextErrors = validateVaultUpload(
      {
        documentName,
        vaultCategory,
        documentType,
        issueDate,
        expiryDate,
        file: selectedFile
          ? {
              name: selectedFile.name,
              size: selectedFile.size,
              type: selectedFile.type,
            }
          : null,
      },
      true
    );
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !selectedFile) return;

    if (!user) {
      setActionError('Sign in required to upload private documents.');
      return;
    }

    setBusy(true);
    try {
      const uploaded = await uploadVaultDocument({
        uid: user.uid,
        file: selectedFile,
        documentName,
        vaultCategory,
        documentType,
        referenceNumber,
        issuingAuthority,
        issueDate,
        expiryDate,
        previousDoc: replacingDoc,
      });

      const nextList = replacingDoc
        ? [
            uploaded,
            ...documents.map((d) =>
              d.documentId === replacingDoc.documentId
                ? { ...d, isLatestVersion: false }
                : d
            ),
          ]
        : [uploaded, ...documents];

      onDocumentsChange(nextList);
      setShowUploadModal(false);
      setActionNotice(
        `Uploaded "${uploaded.documentName}" (v${uploaded.version}) with status "Needs Verification". Uploading never automatically marks a certificate as officially verified.`
      );
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEditMetadataSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !user) return;
    const nextErrors = validateVaultUpload(
      {
        documentName,
        vaultCategory,
        documentType,
        issueDate,
        expiryDate,
        file: null,
      },
      false
    );
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    setActionError('');
    try {
      await updateVaultDocumentMetadata(user.uid, editingDoc.documentId, {
        documentName,
        referenceNumber,
        issuingAuthority,
        issueDate,
        expiryDate,
      });

      onDocumentsChange(
        documents.map((d) =>
          d.documentId === editingDoc.documentId
            ? {
                ...d,
                documentName: documentName.trim(),
                referenceNumber: referenceNumber.trim(),
                issuingAuthority: issuingAuthority.trim(),
                issueDate,
                expiryDate,
              }
            : d
        )
      );
      setEditingDoc(null);
      setActionNotice(`Updated metadata for "${documentName.trim()}".`);
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async (docItem: VaultDocument) => {
    setActionError('');
    try {
      const url = await getPrivateDocumentDownloadUrl(docItem.storagePath);
      setPreviewDoc({ doc: docItem, url });
    } catch (err) {
      setActionError(
        `Unable to fetch private Storage preview URL: ${extractFriendlyFirestoreMessage(err)}`
      );
    }
  };

  const handleDownload = async (docItem: VaultDocument) => {
    setActionError('');
    try {
      const url = await getPrivateDocumentDownloadUrl(docItem.storagePath);
      const a = document.createElement('a');
      a.href = url;
      a.download = docItem.fileName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setActionError(
        `Unable to download private file: ${extractFriendlyFirestoreMessage(err)}`
      );
    }
  };

  const handleDelete = async (docItem: VaultDocument) => {
    if (!user) return;
    setActionError('');
    setBusy(true);
    try {
      await deleteVaultDocument(user.uid, docItem);
      onDocumentsChange(documents.filter((d) => d.documentId !== docItem.documentId));
      setActionNotice(`Removed "${docItem.documentName}" (v${docItem.version}) from vault.`);
    } catch (err) {
      setActionError(extractFriendlyFirestoreMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalLayout
      currentRoute="/vault"
      pageTitle="MY DOCUMENT VAULT"
      pageSubtitle="Upload certificates once into your private Firebase Storage vault and reuse valid records automatically across scholarships and schemes."
      onNavigate={onNavigate}
      headerAction={
        <Button size="sm" onClick={() => openUploadModal(null)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Upload Document
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Privacy & Verification Guarantee */}
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex items-start gap-3 text-sm">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold text-slate-900">
              Private Access &amp; Official Verification Separation
            </p>
            <p className="text-slate-700">
              Files are stored under private per-UID Firebase Storage paths with no public
              URLs. Uploaded files start as <strong>Needs Verification</strong> and are
              never automatically marked as officially <strong>Verified</strong>.
            </p>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Total Uploaded</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.totalUploaded}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Available for Reuse</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {metrics.availableCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Expiring Soon</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
              {metrics.expiringSoonCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Expired / Core Missing</p>
            <p className="mt-1 font-mono text-2xl font-bold text-red-700 tabular-nums">
              {metrics.expiredCount} exp · {metrics.missingCount} miss
            </p>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
          >
            {actionError}
          </div>
        )}

        {actionNotice && (
          <PhaseNotice title="Document Vault Updated" body={actionNotice} tone="info" />
        )}

        {/* 9-Category Filter */}
        <section
          aria-label="Document vault categories"
          className="rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('All')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                selectedCategory === 'All'
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Categories ({latestDocs.length})
            </button>
            {VAULT_CATEGORIES.map((cat) => {
              const count = latestDocs.filter((d) => d.vaultCategory === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        </section>

        {loading ? (
          <LoadingRows rows={3} />
        ) : visibleDocs.length === 0 ? (
          <EmptyState
            title={
              selectedCategory === 'All'
                ? 'Your Document Vault is empty'
                : `No documents uploaded under ${selectedCategory}`
            }
            description="Upload PDF, JPG, JPEG, or PNG certificates (up to 5 MB) once and reuse them automatically across matching scholarships and schemes."
            actionLabel="Upload Document"
            onAction={() => openUploadModal(null)}
          />
        ) : (
          <div className="space-y-3">
            {visibleDocs.map((docItem) => {
              const effectiveStatus = computeEffectiveDocumentStatus(docItem);
              const tone =
                effectiveStatus === 'Verified'
                  ? 'success'
                  : effectiveStatus === 'Expired' || effectiveStatus === 'Rejected'
                    ? 'danger'
                    : effectiveStatus === 'Expiring Soon' ||
                        effectiveStatus === 'Replacement Required'
                      ? 'warning'
                      : 'info';

              return (
                <article
                  key={docItem.documentId}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <FolderLock className="h-4 w-4 text-blue-700" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-slate-900">
                        {docItem.documentName}
                      </h2>
                      <StatusText tone={tone} label={effectiveStatus} />
                    </div>

                    <p className="text-xs text-slate-600">
                      <span>{docItem.vaultCategory}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Type: {docItem.documentType}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">v{docItem.version}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">
                        {(docItem.fileSizeBytes / 1024).toFixed(0)} KB ({docItem.fileName})
                      </span>
                    </p>

                    <p className="text-xs text-slate-500 tabular-nums">
                      {docItem.referenceNumber
                        ? `Ref: ${docItem.referenceNumber} · `
                        : ''}
                      {docItem.issuingAuthority
                        ? `Issued by ${docItem.issuingAuthority} · `
                        : ''}
                      {docItem.issueDate ? `Issue: ${docItem.issueDate} · ` : ''}
                      {docItem.expiryDate
                        ? `Expiry: ${docItem.expiryDate}`
                        : 'No expiry date'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handlePreview(docItem)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleDownload(docItem)}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openEditModal(docItem)}
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Info
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openUploadModal(docItem)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Replace
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => handleDelete(docItem)}
                      aria-label={`Delete ${docItem.documentName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Upload / Replace Document Modal */}
      <DetailModal
        open={showUploadModal}
        title={replacingDoc ? `Replace "${replacingDoc.documentName}" (New Version)` : 'Upload New Document'}
        subtitle="Supported formats: PDF, JPG, JPEG, PNG (max 5 MB)"
        onClose={() => setShowUploadModal(false)}
      >
        <form onSubmit={handleUploadSubmit} noValidate className="space-y-4">
          <TextField
            id="vault-doc-name"
            label="Document Title"
            placeholder="e.g. Family Income Certificate FY 2026-27"
            value={documentName}
            onChange={(e) => setDocumentName(e.target.value)}
            error={errors.documentName}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="vault-doc-cat"
              label="Vault Category"
              value={vaultCategory}
              onChange={(e) => setVaultCategory(e.target.value as VaultCategory)}
              options={VAULT_CATEGORIES.map((c) => ({ value: c, label: c }))}
              error={errors.vaultCategory}
              disabled={Boolean(replacingDoc)}
            />

            <SelectField
              id="vault-doc-type"
              label="Document Type (for Reuse Matching)"
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              options={COMMON_DOCUMENT_TYPES.map((t) => ({
                value: t.type,
                label: t.type,
              }))}
              error={errors.documentType}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="vault-ref-no"
              label="Reference / Certificate Number"
              placeholder="Optional"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
            />
            <TextField
              id="vault-authority"
              label="Issuing Authority"
              placeholder="e.g. Tahsildar / University Registrar"
              value={issuingAuthority}
              onChange={(e) => setIssuingAuthority(e.target.value)}
            />
            <TextField
              id="vault-issue-date"
              label="Issue Date"
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
            />
            <TextField
              id="vault-expiry-date"
              label="Expiry Date (if applicable)"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              error={errors.expiryDate}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="vault-file-input" className="block text-sm font-medium text-slate-800">
              Select Certificate File <span className="text-blue-700">*</span>
            </label>
            <input
              id="vault-file-input"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                if (errors.file) setErrors((prev) => ({ ...prev, file: '' }));
              }}
              className="block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-700 file:mr-4 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-blue-700"
            />
            {errors.file && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {errors.file}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setShowUploadModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              {replacingDoc ? 'Upload Replacement Version' : 'Upload to Private Vault'}
            </Button>
          </div>
        </form>
      </DetailModal>

      {/* Edit Metadata Modal */}
      <DetailModal
        open={Boolean(editingDoc)}
        title={`Update Metadata — ${editingDoc?.documentName ?? ''}`}
        subtitle="Update reference number, issuing authority, or validity dates"
        onClose={() => setEditingDoc(null)}
      >
        <form onSubmit={handleEditMetadataSubmit} noValidate className="space-y-4">
          <TextField
            id="edit-doc-name"
            label="Document Title"
            value={documentName}
            onChange={(e) => setDocumentName(e.target.value)}
            error={errors.documentName}
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="edit-ref-no"
              label="Reference Number"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
            />
            <TextField
              id="edit-authority"
              label="Issuing Authority"
              value={issuingAuthority}
              onChange={(e) => setIssuingAuthority(e.target.value)}
            />
            <TextField
              id="edit-issue-date"
              label="Issue Date"
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
            />
            <TextField
              id="edit-expiry-date"
              label="Expiry Date"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              error={errors.expiryDate}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setEditingDoc(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save Metadata
            </Button>
          </div>
        </form>
      </DetailModal>

      {/* Private Document Preview Modal */}
      <DetailModal
        open={Boolean(previewDoc)}
        title={previewDoc?.doc.documentName ?? ''}
        subtitle={
          previewDoc
            ? `Private Storage Preview · ${previewDoc.doc.fileName} (v${previewDoc.doc.version})`
            : undefined
        }
        onClose={() => setPreviewDoc(null)}
      >
        {previewDoc && (
          <div className="space-y-4">
            {previewDoc.doc.mimeType === 'application/pdf' ? (
              <iframe
                src={previewDoc.url}
                title={previewDoc.doc.documentName}
                className="h-[460px] w-full rounded-lg border border-slate-200"
              />
            ) : (
              <img
                src={previewDoc.url}
                alt={previewDoc.doc.documentName}
                className="max-h-[460px] w-full rounded-lg border border-slate-200 object-contain"
              />
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => handleDownload(previewDoc.doc)}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Download File
              </Button>
            </div>
          </div>
        )}
      </DetailModal>
    </PortalLayout>
  );
}
