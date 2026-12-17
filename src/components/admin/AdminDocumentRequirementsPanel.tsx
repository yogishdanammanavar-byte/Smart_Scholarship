import { useState, type FormEvent } from 'react';
import { Edit3, FileCheck2, Plus, Trash2 } from 'lucide-react';
import type { DocumentRequirementConfig, VaultCategory } from '../../types';
import { VAULT_CATEGORIES } from '../../utils/documentReuse';
import { Button } from '../ui/Button';
import { SelectField, TextField } from '../ui/FormField';
import { EmptyState, PhaseNotice } from '../ui/StateDisplay';
import { StatusText } from '../ui/StatusText';
import { DetailModal } from '../ui/DetailModal';

interface AdminDocumentRequirementsPanelProps {
  requirements: DocumentRequirementConfig[];
  onSaveRequirement: (
    config: Omit<DocumentRequirementConfig, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => Promise<void>;
  onDeleteRequirement: (config: DocumentRequirementConfig) => Promise<void>;
  onSeedStandardPolicies: () => Promise<void>;
}

export function AdminDocumentRequirementsPanel({
  requirements,
  onSaveRequirement,
  onDeleteRequirement,
  onSeedStandardPolicies,
}: AdminDocumentRequirementsPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DocumentRequirementConfig | null>(null);

  const [documentType, setDocumentType] = useState('');
  const [vaultCategory, setVaultCategory] = useState<VaultCategory>('Income Certificates');
  const [acceptedCsv, setAcceptedCsv] = useState('');
  const [defaultAuthority, setDefaultAuthority] = useState('');
  const [expiryRequired, setExpiryRequired] = useState(false);
  const [maxValidityMonths, setMaxValidityMonths] = useState('0');
  const [validityNote, setValidityNote] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const openNew = () => {
    setEditingId(null);
    setDocumentType('');
    setVaultCategory('Income Certificates');
    setAcceptedCsv('');
    setDefaultAuthority('');
    setExpiryRequired(false);
    setMaxValidityMonths('0');
    setValidityNote('');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (cfg: DocumentRequirementConfig) => {
    setEditingId(cfg.requirementId);
    setDocumentType(cfg.documentType);
    setVaultCategory(cfg.vaultCategory);
    setAcceptedCsv(cfg.acceptedDocumentTypes.join(', '));
    setDefaultAuthority(cfg.defaultIssuingAuthority);
    setExpiryRequired(cfg.expiryRequired);
    setMaxValidityMonths(String(cfg.maxValidityMonths));
    setValidityNote(cfg.validityNote);
    setActive(cfg.active);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!documentType.trim()) return;
    setSaving(true);
    try {
      const requirementId =
        editingId ||
        `docreq-${documentType
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48)}-${Date.now().toString(36)}`;
      const isNew = !editingId;
      await onSaveRequirement(
        {
          requirementId,
          documentType: documentType.trim(),
          vaultCategory,
          acceptedDocumentTypes: acceptedCsv
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          defaultIssuingAuthority: defaultAuthority.trim(),
          expiryRequired,
          maxValidityMonths: Math.max(0, Number(maxValidityMonths) || 0),
          validityNote: validityNote.trim(),
          active,
          updatedBy: '',
          updatedAtIst: '',
        },
        isNew
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedStandardPolicies();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Centralized Document Requirements &amp; Validity Policies
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Changes here automatically sync with the Document Reuse lookup and Deterministic
            Eligibility Engine across all scholarships and schemes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" loading={seeding} onClick={handleSeed}>
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            Load Standard Policies
          </Button>
          <Button size="sm" onClick={openNew}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Requirement Rule
          </Button>
        </div>
      </div>

      <PhaseNotice
        title="Live Integration With Eligibility & Document Vault"
        body="Accepted document aliases allow existing student certificates (e.g., 'Family Income Certificate' matching 'Income Certificate') to be reused safely while enforcing required issuing authorities and maximum validity windows."
      />

      {requirements.length === 0 ? (
        <EmptyState
          title="No centralized document requirement rules yet"
          description="Load the standard Indian document policies or add your first requirement rule."
          actionLabel="Load Standard Policies"
          onAction={handleSeed}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3.5">Document Type</th>
                <th className="px-4 py-3.5">Accepted Aliases</th>
                <th className="px-4 py-3.5">Default Authority</th>
                <th className="px-4 py-3.5">Validity Rule</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requirements.map((cfg) => (
                <tr key={cfg.requirementId} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-900">{cfg.documentType}</p>
                    <p className="text-xs text-slate-500">{cfg.vaultCategory}</p>
                  </td>
                  <td className="px-4 py-4 text-xs text-slate-700 max-w-xs">
                    {cfg.acceptedDocumentTypes.length > 0
                      ? cfg.acceptedDocumentTypes.join(', ')
                      : 'Exact match only'}
                  </td>
                  <td className="px-4 py-4 text-xs text-slate-700">
                    {cfg.defaultIssuingAuthority || 'Any recognized authority'}
                  </td>
                  <td className="px-4 py-4 text-xs text-slate-700">
                    <p>
                      {cfg.expiryRequired ? 'Expiry required' : 'Optional expiry'}
                      {cfg.maxValidityMonths > 0
                        ? ` · Max ${cfg.maxValidityMonths}m`
                        : ''}
                    </p>
                    {cfg.validityNote && (
                      <p className="text-slate-500 mt-0.5">{cfg.validityNote}</p>
                    )}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    <StatusText
                      tone={cfg.active ? 'success' : 'info'}
                      label={cfg.active ? 'Active' : 'Inactive'}
                    />
                  </td>
                  <td className="px-5 py-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(cfg)}>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDelete(cfg)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Modal */}
      <DetailModal
        open={modalOpen}
        title={editingId ? 'Edit Document Requirement Rule' : 'Add Document Requirement Rule'}
        subtitle="Configures accepted document types, required issuing authority, and validity windows."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="docreq-type"
              label="Primary Document Type Name"
              placeholder="e.g. Income Certificate"
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              required
            />
            <SelectField
              id="docreq-cat"
              label="Vault Category"
              value={vaultCategory}
              onChange={(e) => setVaultCategory(e.target.value as VaultCategory)}
              options={VAULT_CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
          </div>

          <TextField
            id="docreq-aliases"
            label="Accepted Alias Types (comma-separated)"
            placeholder="e.g. Family Income Certificate, Tahsildar Income Proof"
            value={acceptedCsv}
            onChange={(e) => setAcceptedCsv(e.target.value)}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="docreq-auth"
              label="Default Required Issuing Authority (optional)"
              placeholder="e.g. Tahsildar"
              value={defaultAuthority}
              onChange={(e) => setDefaultAuthority(e.target.value)}
            />
            <TextField
              id="docreq-months"
              label="Max Validity Months (0 = no fixed limit)"
              type="number"
              value={maxValidityMonths}
              onChange={(e) => setMaxValidityMonths(e.target.value)}
            />
          </div>

          <TextField
            id="docreq-note"
            label="Validity & Verification Note"
            placeholder="e.g. Income certificates valid for 1 financial year from issue date"
            value={validityNote}
            onChange={(e) => setValidityNote(e.target.value)}
          />

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={expiryRequired}
                onChange={(e) => setExpiryRequired(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Require Expiry Date on Vault Upload</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Policy Active</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Requirement Rule
            </Button>
          </div>
        </form>
      </DetailModal>

      {/* Delete Confirmation */}
      <DetailModal
        open={Boolean(confirmDelete)}
        title="Delete Document Requirement Rule"
        subtitle={confirmDelete?.documentType}
        onClose={() => setConfirmDelete(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Removing this rule stops enforcing its custom alias list and validity policy during
            new eligibility evaluations. Existing uploaded documents remain intact.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (!confirmDelete) return;
                await onDeleteRequirement(confirmDelete);
                setConfirmDelete(null);
              }}
            >
              Confirm Delete
            </Button>
          </div>
        </div>
      </DetailModal>
    </div>
  );
}
