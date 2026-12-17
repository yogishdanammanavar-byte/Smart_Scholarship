import { useState, type FormEvent } from 'react';
import { ClipboardList, Save } from 'lucide-react';
import type {
  AppRoute,
  EducationLevel,
  StudentProfileDoc,
  ValidationErrors,
} from '../types';
import { calculateOnboardingCompleteness } from '../utils/profileCompleteness';
import { validateOnboardingStep1, validateOnboardingStep2, validateOnboardingStep3 } from '../utils/validation';
import {
  extractFriendlyFirestoreMessage,
  saveStudentProfile,
  useAuth,
} from '../firebase';
import { PortalLayout } from '../components/layout/PortalLayout';
import { CheckboxField, SelectField, TextField } from '../components/ui/FormField';
import { Button } from '../components/ui/Button';
import { PhaseNotice } from '../components/ui/StateDisplay';

interface StudentProfilePageProps {
  profile: StudentProfileDoc;
  onUpdateProfile: (next: StudentProfileDoc) => void;
  onProfileSaved?: (saved: StudentProfileDoc) => void;
  onNavigate: (route: AppRoute) => void;
}

export function StudentProfilePage({
  profile,
  onUpdateProfile,
  onProfileSaved,
  onNavigate,
}: StudentProfilePageProps) {
  const { user } = useAuth();
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const completeness = calculateOnboardingCompleteness(profile);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError('');
    setSaveMessage('');

    const combinedErrors: ValidationErrors = {
      ...validateOnboardingStep1(profile.personal),
      ...validateOnboardingStep2(profile.education),
      ...validateOnboardingStep3(profile.eligibility),
    };
    setErrors(combinedErrors);
    if (Object.keys(combinedErrors).length > 0) return;

    if (!user) {
      setSaveError('Sign in required to persist profile updates to Firestore.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveStudentProfile(user.uid, profile);
      onUpdateProfile(saved);
      onProfileSaved?.(saved);
      setSaveMessage(
        `Profile updated in Cloud Firestore (${saved.completionPercentage}% complete · Last updated ${saved.lastUpdatedDisplay || 'today'}). Matching and checklists recalculated.`
      );
    } catch (err) {
      setSaveError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalLayout
      currentRoute="/profile"
      pageTitle="Student Profile"
      pageSubtitle="View and edit your Firestore-backed student profile or launch the 6-step Onboarding Wizard."
      onNavigate={onNavigate}
      headerAction={
        <Button size="sm" variant="secondary" onClick={() => onNavigate('/onboarding')}>
          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
          Open Onboarding Wizard
        </Button>
      }
    >
      <div className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Profile Completion · {profile.completionStatus}
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {completeness.missingFields.length === 0
                  ? 'All core onboarding fields are completed.'
                  : `Incomplete fields: ${completeness.missingFields.join(', ')}`}
              </p>
            </div>
            <span className="font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {completeness.percentage}%
            </span>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-blue-700 transition-all duration-200"
              style={{ width: `${completeness.percentage}%` }}
            />
          </div>
        </section>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Personal &amp; Location Details
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <TextField
                id="profile-fullname"
                label="Full Name"
                value={profile.personal.fullName}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    personal: { ...profile.personal, fullName: e.target.value },
                  })
                }
                error={errors.fullName}
                required
              />
              <TextField
                id="profile-email"
                label="Email Address"
                type="email"
                value={profile.personal.email}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    personal: { ...profile.personal, email: e.target.value },
                  })
                }
                error={errors.email}
                required
              />
              <TextField
                id="profile-mobile"
                label="Mobile Number"
                type="tel"
                value={profile.personal.mobile}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    personal: { ...profile.personal, mobile: e.target.value },
                  })
                }
                error={errors.mobile}
                required
              />
              <TextField
                id="profile-dob"
                label="Date of Birth"
                type="date"
                value={profile.personal.dateOfBirth}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    personal: { ...profile.personal, dateOfBirth: e.target.value },
                  })
                }
                error={errors.dateOfBirth}
                required
              />
              <TextField
                id="profile-state"
                label="State / UT"
                value={profile.personal.state}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    personal: { ...profile.personal, state: e.target.value },
                  })
                }
                error={errors.state}
                required
              />
              <TextField
                id="profile-district"
                label="District"
                value={profile.personal.district}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    personal: { ...profile.personal, district: e.target.value },
                  })
                }
                error={errors.district}
                required
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6">
            <h2 className="font-display text-base font-bold text-slate-900">
              Academic &amp; Eligibility Details
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <TextField
                id="profile-qual"
                label="Highest Qualification"
                value={profile.education.highestQualification}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: {
                      ...profile.education,
                      highestQualification: e.target.value,
                    },
                  })
                }
                error={errors.highestQualification}
                required
              />
              <SelectField
                id="profile-level"
                label="Current Education Level"
                value={profile.education.currentLevel}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: {
                      ...profile.education,
                      currentLevel: e.target.value as EducationLevel,
                    },
                  })
                }
                options={[
                  { value: 'High School', label: 'High School (Class 9–12)' },
                  { value: 'Undergraduate', label: 'Undergraduate' },
                  { value: 'Postgraduate', label: 'Postgraduate' },
                  { value: 'Diploma / ITI', label: 'Diploma / ITI' },
                ]}
              />
              <TextField
                id="profile-course"
                label="Course / Stream"
                value={profile.education.course}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: { ...profile.education, course: e.target.value },
                  })
                }
                error={errors.course}
                required
              />
              <TextField
                id="profile-year-sem"
                label="Current Year / Semester"
                value={profile.education.currentYearOrSemester}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: {
                      ...profile.education,
                      currentYearOrSemester: e.target.value,
                    },
                  })
                }
                error={errors.currentYearOrSemester}
                required
              />
              <TextField
                id="profile-institution"
                label="Institution Name"
                value={profile.education.institution}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: { ...profile.education, institution: e.target.value },
                  })
                }
                error={errors.institution}
                required
              />
              <TextField
                id="profile-board"
                label="University / Board"
                value={profile.education.universityOrBoard}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: {
                      ...profile.education,
                      universityOrBoard: e.target.value,
                    },
                  })
                }
                error={errors.universityOrBoard}
                required
              />
              <TextField
                id="profile-marks"
                label="Previous Marks (%)"
                type="number"
                step="0.1"
                value={profile.education.previousMarks}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    education: { ...profile.education, previousMarks: e.target.value },
                  })
                }
                error={errors.previousMarks}
                required
              />
              <TextField
                id="profile-income"
                label="Annual Family Income (INR)"
                type="number"
                value={profile.eligibility.annualFamilyIncome}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    eligibility: {
                      ...profile.eligibility,
                      annualFamilyIncome: e.target.value,
                    },
                  })
                }
                error={errors.annualFamilyIncome}
                required
              />
              <SelectField
                id="profile-category"
                label="Category"
                value={profile.eligibility.category}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    eligibility: { ...profile.eligibility, category: e.target.value },
                  })
                }
                options={[
                  { value: '', label: 'Select category' },
                  { value: 'General', label: 'General' },
                  { value: 'General (EWS)', label: 'General (EWS)' },
                  { value: 'OBC', label: 'OBC' },
                  { value: 'SC', label: 'SC' },
                  { value: 'ST', label: 'ST' },
                ]}
                error={errors.category}
              />
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <CheckboxField
                id="profile-firstgen"
                label="First-generation learner in higher education"
                checked={profile.eligibility.firstGenerationLearner}
                onChange={(checked) =>
                  onUpdateProfile({
                    ...profile,
                    eligibility: {
                      ...profile.eligibility,
                      firstGenerationLearner: checked,
                    },
                  })
                }
              />
              <CheckboxField
                id="profile-dbt"
                label="Bank account is Aadhaar-seeded for Direct Benefit Transfer (DBT)"
                checked={profile.family.bankAccountSeeded}
                onChange={(checked) =>
                  onUpdateProfile({
                    ...profile,
                    family: { ...profile.family, bankAccountSeeded: checked },
                  })
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
            <span className="text-xs text-slate-500">
              UID: <span className="font-mono">{user?.uid || 'Not signed in'}</span>
              {profile.lastUpdatedDisplay ? ` · Last updated ${profile.lastUpdatedDisplay}` : ''}
            </span>
            <Button type="submit" loading={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save Profile to Firestore
            </Button>
          </div>
        </form>

        {saveError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
          >
            {saveError}
          </div>
        )}

        {saveMessage && (
          <PhaseNotice title="Profile Saved" body={saveMessage} tone="info" />
        )}
      </div>
    </PortalLayout>
  );
}
