import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import type {
  AdminMemberRecord,
  AdminRole,
  StudentAccountStatus,
  StudentAccountStatusRecord,
  StudentProfileDoc,
} from '../../types';
import { canManageAdminRoles, formatAdminRoleLabel } from '../../utils/adminEngine';
import { Button } from '../ui/Button';
import { SelectField, TextField } from '../ui/FormField';
import { EmptyState, PhaseNotice } from '../ui/StateDisplay';
import { StatusText } from '../ui/StatusText';
import { DetailModal } from '../ui/DetailModal';

interface AdminStudentsRolesPanelProps {
  students: StudentProfileDoc[];
  accountStatuses: StudentAccountStatusRecord[];
  adminMembers: AdminMemberRecord[];
  callerRole: AdminRole;
  callerEmail: string;
  onUpdateStudentStatus: (params: {
    uid: string;
    email: string;
    nextStatus: StudentAccountStatus;
    reason: string;
  }) => Promise<void>;
  onAssignAdminRole: (params: {
    targetEmail: string;
    role: AdminRole;
  }) => Promise<void>;
}

export function AdminStudentsRolesPanel({
  students,
  accountStatuses,
  adminMembers,
  callerRole,
  callerEmail,
  onUpdateStudentStatus,
  onAssignAdminRole,
}: AdminStudentsRolesPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StudentAccountStatus>('all');
  const [completionFilter, setCompletionFilter] = useState<'all' | 'complete' | 'incomplete'>('all');

  const [confirmTarget, setConfirmTarget] = useState<{
    student: StudentProfileDoc;
    nextStatus: StudentAccountStatus;
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Role assignment form (Super Admin only)
  const [roleEmail, setRoleEmail] = useState('');
  const [roleTarget, setRoleTarget] = useState<AdminRole>('content_admin');
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleFeedback, setRoleFeedback] = useState('');
  const [roleError, setRoleError] = useState('');

  const statusMap = new Map(accountStatuses.map((s) => [s.uid, s]));
  const isSuper = canManageAdminRoles(callerRole);

  const filteredStudents = students.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchText =
      !q ||
      s.personal.fullName.toLowerCase().includes(q) ||
      s.personal.email.toLowerCase().includes(q) ||
      s.personal.state.toLowerCase().includes(q) ||
      s.education.course.toLowerCase().includes(q);
    const currentStatus = statusMap.get(s.uid)?.accountStatus ?? 'active';
    const matchStatus = statusFilter === 'all' || currentStatus === statusFilter;
    const matchCompletion =
      completionFilter === 'all' ||
      (completionFilter === 'complete'
        ? s.completionPercentage === 100
        : s.completionPercentage < 100);
    return matchText && matchStatus && matchCompletion;
  });

  const handleConfirmStatusChange = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    setUpdatingStatus(true);
    try {
      await onUpdateStudentStatus({
        uid: confirmTarget.student.uid,
        email: confirmTarget.student.personal.email,
        nextStatus: confirmTarget.nextStatus,
        reason: statusReason,
      });
      setConfirmTarget(null);
      setStatusReason('');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRoleAssign = async (e: FormEvent) => {
    e.preventDefault();
    setRoleFeedback('');
    setRoleError('');
    if (!roleEmail.trim()) {
      setRoleError('Enter the registered user email address.');
      return;
    }
    setRoleBusy(true);
    try {
      await onAssignAdminRole({
        targetEmail: roleEmail.trim().toLowerCase(),
        role: roleTarget,
      });
      setRoleFeedback(
        `Updated custom claims & /admins role to "${formatAdminRoleLabel(roleTarget)}" for ${roleEmail.trim()}.`
      );
      setRoleEmail('');
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Unable to assign role.');
    } finally {
      setRoleBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PhaseNotice
        title="Student Privacy & Private Certificate Isolation Enforced"
        body="Administrators can inspect basic profile completion and manage account active/suspended status here. Private Document Vault files and uploaded student certificates remain strictly isolated to each owning student via Storage and Firestore security rules."
      />

      {/* Search & Filters */}
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <TextField
            id="adm-student-search"
            label="Search Students"
            placeholder="Name, email, state, or course..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <SelectField
          id="adm-student-status"
          label="Account Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | StudentAccountStatus)}
          options={[
            { value: 'all', label: 'All Accounts' },
            { value: 'active', label: 'Active Only' },
            { value: 'suspended', label: 'Suspended Only' },
          ]}
        />
        <SelectField
          id="adm-student-completion"
          label="Profile Completion"
          value={completionFilter}
          onChange={(e) =>
            setCompletionFilter(e.target.value as 'all' | 'complete' | 'incomplete')
          }
          options={[
            { value: 'all', label: 'All Completion Levels' },
            { value: 'complete', label: '100% Complete' },
            { value: 'incomplete', label: 'In Progress (<100%)' },
          ]}
        />
      </div>

      {/* Student Management Directory Table */}
      {filteredStudents.length === 0 ? (
        <EmptyState
          title="No student profiles match your filter"
          description="Registered students appear once their profile is initialized during onboarding."
          actionLabel="Clear Filters"
          onAction={() => {
            setSearch('');
            setStatusFilter('all');
            setCompletionFilter('all');
          }}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3.5">Student Account</th>
                <th className="px-4 py-3.5">Location &amp; Education</th>
                <th className="px-4 py-3.5">Profile Completion</th>
                <th className="px-4 py-3.5">Self-Declared Docs</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Governance Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((student) => {
                const statusRec = statusMap.get(student.uid);
                const accStatus: StudentAccountStatus =
                  statusRec?.accountStatus ?? 'active';
                return (
                  <tr key={student.uid} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">
                        {student.personal.fullName || 'Unnamed Student'}
                      </p>
                      <p className="text-xs text-slate-500">{student.personal.email}</p>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-700">
                      <p>{student.personal.state || 'State not set'}</p>
                      <p className="text-slate-500">
                        {student.education.currentLevel || 'Level not set'}
                        {student.education.course ? ` · ${student.education.course}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2.5">
                        <div className="h-2 w-24 overflow-hidden rounded bg-slate-100">
                          <div
                            className="h-full rounded bg-blue-700"
                            style={{ width: `${student.completionPercentage}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                          {student.completionPercentage}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4 font-mono text-xs text-slate-600 tabular-nums">
                      {(student.documentChecklist ?? []).length} types listed
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <StatusText
                        tone={accStatus === 'active' ? 'success' : 'danger'}
                        label={accStatus === 'active' ? 'Active' : 'Suspended'}
                      />
                    </td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      {accStatus === 'active' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setStatusReason('');
                            setConfirmTarget({ student, nextStatus: 'suspended' });
                          }}
                        >
                          <UserX className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setStatusReason('Re-activated after review');
                            setConfirmTarget({ student, nextStatus: 'active' });
                          }}
                        >
                          <UserCheck
                            className="h-3.5 w-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          Activate
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Three-Role RBAC Management (Super Administrator Only) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-blue-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Administrator Role Assignments (Firebase Custom Claims)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Signed in as <span className="font-semibold text-slate-900">{callerEmail}</span> ·
                Role: <span className="font-semibold text-blue-700">{formatAdminRoleLabel(callerRole)}</span>.
                Client-side role self-promotion is blocked; roles are assigned solely through
                authenticated backend custom-claim endpoints.
              </p>
            </div>
          </div>
        </div>

        {/* Active Admin Allowlist Directory */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="px-4 py-2.5">Administrator Email</th>
                <th className="px-4 py-2.5">Assigned Role</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Assigned By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adminMembers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-slate-500">
                    Bootstrap Super Administrator active ({callerEmail}). Additional delegated
                    Content Admins assigned via Cloud Functions appear here.
                  </td>
                </tr>
              ) : (
                adminMembers.map((member) => (
                  <tr key={member.uid}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {member.email || member.uid}
                    </td>
                    <td className="px-4 py-2.5 text-blue-700 font-semibold">
                      {formatAdminRoleLabel(member.role)}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusText
                        tone={member.status === 'active' ? 'success' : 'danger'}
                        label={member.status}
                      />
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {member.assignedBy || 'System Bootstrap'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {isSuper ? (
          <form onSubmit={handleRoleAssign} className="grid gap-4 sm:grid-cols-4 sm:items-end">
            <div className="sm:col-span-2">
              <TextField
                id="role-target-email"
                label="Target User Email (must have Firebase account)"
                type="email"
                placeholder="admin.coordinator@college.edu"
                value={roleEmail}
                onChange={(e) => setRoleEmail(e.target.value)}
                required
              />
            </div>
            <SelectField
              id="role-target-value"
              label="Role to Assign"
              value={roleTarget}
              onChange={(e) => setRoleTarget(e.target.value as AdminRole)}
              options={[
                { value: 'content_admin', label: 'Content Administrator' },
                { value: 'super_admin', label: 'Super Administrator' },
                { value: 'student', label: 'Student (Revoke Admin)' },
              ]}
            />
            <Button type="submit" loading={roleBusy}>
              Assign Role (Backend)
            </Button>
          </form>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <Lock className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
            <span>
              Content Administrators can manage catalog content, students, and retries, while
              assigning or revoking administrator roles is restricted to Super Administrators.
            </span>
          </div>
        )}

        {roleFeedback && <PhaseNotice title="Role Updated" body={roleFeedback} />}
        {roleError && <PhaseNotice title="Backend Role Update Notice" body={roleError} tone="warning" />}
      </section>

      {/* Confirmation Modal for Student Account Status */}
      <DetailModal
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.nextStatus === 'suspended'
            ? 'Confirm Student Account Suspension'
            : 'Confirm Student Account Reactivation'
        }
        subtitle={
          confirmTarget
            ? `${confirmTarget.student.personal.fullName} (${confirmTarget.student.personal.email})`
            : ''
        }
        onClose={() => setConfirmTarget(null)}
      >
        <form onSubmit={handleConfirmStatusChange} className="space-y-4">
          <p className="text-sm text-slate-600">
            {confirmTarget?.nextStatus === 'suspended'
              ? 'Suspending this account prevents protected student portal mutations until reactivated by an administrator. This action is recorded in /adminAuditLogs.'
              : 'Reactivating this account restores standard student portal access and records the event in /adminAuditLogs.'}
          </p>
          <TextField
            id="adm-status-reason"
            label="Audit Reason / Note"
            placeholder="e.g. Policy compliance review"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={updatingStatus}>
              {confirmTarget?.nextStatus === 'suspended'
                ? 'Confirm Suspend'
                : 'Confirm Activate'}
            </Button>
          </div>
        </form>
      </DetailModal>
    </div>
  );
}
