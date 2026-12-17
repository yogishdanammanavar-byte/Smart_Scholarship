import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AppRoute,
  EducationLevel,
  EducationRecord,
  StudentProfileDoc,
  ValidationErrors,
} from '../types';
import {
  validateOnboardingStep1,
  validateOnboardingStep2,
  validateOnboardingStep3,
  validateOnboardingStep5,
} from '../utils/validation';
import { calculateOnboardingCompleteness } from '../utils/profileCompleteness';
import { COMMON_DOCUMENT_TYPES } from '../utils/documentReuse';
import {
  extractFriendlyFirestoreMessage,
  saveStudentProfile,
  useAuth,
} from '../firebase';
import { PortalLayout } from '../components/layout/PortalLayout';
import { CheckboxField, SelectField, TextField } from '../components/ui/FormField';
import { Button } from '../components/ui/Button';
import { PhaseNotice } from '../components/ui/StateDisplay';

interface OnboardingWizardPageProps {
  profile: StudentProfileDoc;
  onUpdateProfile: (next: StudentProfileDoc) => void;
  onProfileSaved?: (saved: StudentProfileDoc) => void;
  onNavigate: (route: AppRoute) => void;
}

const STEP_LABELS = [
  '01. Personal',
  '02. Education',
  '03. Eligibility',
  '04. Documents',
  '05. Family',
  '06. Review & Save',
];

export function OnboardingWizardPage({
  profile,
  onUpdateProfile,
  onProfileSaved,
  onNavigate,
}: OnboardingWizardPageProps) {
  const { user } = useAuth();
  const [step, setStep] = useState<number>(1);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  // Local draft for adding additional past educational records
  const [newRecord, setNewRecord] = useState<Omit<EducationRecord, 'id'>>({
    qualification: '',
    level: 'High School',
    course: '',
    institution: '',
    universityOrBoard: '',
    academicYear: '',
    marksPercentage: '',
  });
  const [recordError, setRecordError] = useState('');

  const completeness = calculateOnboardingCompleteness(profile);

  const validateCurrentStep = (targetStep: number): boolean => {
    let nextErrors: ValidationErrors = {};
    if (targetStep === 1) nextErrors = validateOnboardingStep1(profile.personal);
    if (targetStep === 2) nextErrors = validateOnboardingStep2(profile.education);
    if (targetStep === 3) nextErrors = validateOnboardingStep3(profile.eligibility);
    if (targetStep === 5) nextErrors = validateOnboardingStep5(profile.family);

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNext = () => {
    setSaveError('');
    setSaveMessage('');
    if (!validateCurrentStep(step)) return;
    setStep((s) => Math.min(6, s + 1));
  };

  const handleAddRecord = () => {
    if (!newRecord.qualification.trim() || !newRecord.institution.trim()) {
      setRecordError('Enter qualification name and school/college before adding.');
      return;
    }
    setRecordError('');
    const record: EducationRecord = {
      ...newRecord,
      id: `edu_${Date.now()}`,
    };
    onUpdateProfile({
      ...profile,
      education: {
        ...profile.education,
        records: [...profile.education.records, record],
      },
    });
    setNewRecord({
      qualification: '',
      level: 'High School',
      course: '',
      institution: '',
      universityOrBoard: '',
      academicYear: '',
      marksPercentage: '',
    });
  };

  const handleRemoveRecord = (id: string) => {
    onUpdateProfile({
      ...profile,
      education: {
        ...profile.education,
        records: profile.education.records.filter((r) => r.id !== id),
      },
    });
  };

  const toggleChecklistDoc = (docType: string) => {
    const exists = profile.documentChecklist.includes(docType);
    onUpdateProfile({
      ...profile,
      documentChecklist: exists
        ? profile.documentChecklist.filter((d) => d !== docType)
        : [...profile.documentChecklist, docType],
    });
  };

  const handleSaveToFirestore = async (goToDashboard = false) => {
    if (!user) {
      setSaveError('You must be signed in to save your onboarding profile.');
      return;
    }
    setSaving(true);
    setSaveError('');
    setSaveMessage('');
    try {
      const saved = await saveStudentProfile(user.uid, profile);
      onUpdateProfile(saved);
      onProfileSaved?.(saved);
      setSaveMessage(
        `Profile saved to Cloud Firestore (${saved.completionPercentage}% complete · status: ${saved.completionStatus}). Eligibility and recommendations updated.`
      );
      if (goToDashboard) {
        onNavigate('/dashboard');
      }
    } catch (err) {
      setSaveError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalLayout
      currentRoute="/onboarding"
      pageTitle="Student Onboarding Wizard"
      pageSubtitle="Complete your profile across six structured steps. Save at any point to continue incomplete sections later."
      onNavigate={onNavigate}
      headerAction={
        <Button
          size="sm"
          variant="secondary"
          loading={saving}
          onClick={() => handleSaveToFirestore(false)}
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          Save &amp; Continue Later
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Progress & Step Stepper */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                Step {step} of 6 · {STEP_LABELS[step - 1]}
              </p>
              <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
                Overall profile completeness: {completeness.percentage}% ({completeness.completedCount}/
                {completeness.totalCount} items)
              </p>
            </div>
            <span className="font-mono text-lg font-bold text-blue-700 tabular-nums">
              {completeness.percentage}%
            </span>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-blue-700 transition-all duration-200"
              style={{ width: `${completeness.percentage}%` }}
            />
          </div>

          <nav
            aria-label="Onboarding steps"
            className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
          >
            {STEP_LABELS.map((label, idx) => {
              const stepNum = idx + 1;
              const active = step === stepNum;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setErrors({});
                    setStep(stepNum);
                  }}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-700 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        </section>

        {/* Step Content Container */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Step 1 — Personal Information
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Used to verify state domicile eligibility and keep your contact details
                  current.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <TextField
                  id="ob-fullname"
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
                  id="ob-dob"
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
                <SelectField
                  id="ob-gender"
                  label="Gender (where relevant)"
                  value={profile.personal.gender}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      personal: { ...profile.personal, gender: e.target.value },
                    })
                  }
                  options={[
                    { value: '', label: 'Prefer not to specify' },
                    { value: 'Female', label: 'Female' },
                    { value: 'Male', label: 'Male' },
                    { value: 'Non-Binary / Other', label: 'Non-Binary / Other' },
                  ]}
                />
                <TextField
                  id="ob-email"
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
                  id="ob-mobile"
                  label="Mobile Number"
                  type="tel"
                  placeholder="9876543210"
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
                <SelectField
                  id="ob-lang"
                  label="Preferred Language"
                  value={profile.personal.preferredLanguage}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      personal: { ...profile.personal, preferredLanguage: e.target.value },
                    })
                  }
                  options={[
                    { value: 'English', label: 'English' },
                    { value: 'Kannada', label: 'Kannada' },
                    { value: 'Hindi', label: 'Hindi' },
                    { value: 'Marathi', label: 'Marathi' },
                    { value: 'Tamil', label: 'Tamil' },
                    { value: 'Telugu', label: 'Telugu' },
                  ]}
                  error={errors.preferredLanguage}
                />
                <TextField
                  id="ob-state"
                  label="State / Union Territory"
                  placeholder="e.g. Karnataka"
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
                  id="ob-district"
                  label="District"
                  placeholder="e.g. Bengaluru Urban"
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
                <TextField
                  id="ob-address"
                  label="Residential Address (optional)"
                  placeholder="Only when needed for local schemes"
                  value={profile.personal.address}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      personal: { ...profile.personal, address: e.target.value },
                    })
                  }
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Step 2 — Educational Information
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Enter your current study details and add previous academic records for
                  merit verification.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <TextField
                  id="ob-qual"
                  label="Highest Completed Qualification"
                  placeholder="e.g. Class 12 / PUC"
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
                  id="ob-level"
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
                  id="ob-course"
                  label="Current Course / Stream"
                  placeholder="e.g. B.E. Computer Science"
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
                  id="ob-year-sem"
                  label="Current Year / Semester"
                  placeholder="e.g. 2nd Year / Sem 4"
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
                  id="ob-acad-year"
                  label="Academic Year"
                  placeholder="2026-27"
                  value={profile.education.academicYear}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      education: { ...profile.education, academicYear: e.target.value },
                    })
                  }
                />
                <TextField
                  id="ob-marks"
                  label="Previous Exam Marks (%)"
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
                  id="ob-inst"
                  label="College or Institution"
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
                  id="ob-board"
                  label="University or Board"
                  placeholder="e.g. VTU / CBSE / State Board"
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
              </div>

              {/* Multiple Previous Educational Records */}
              <div className="border-t border-slate-200 pt-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Previous Educational Records ({profile.education.records.length})
                </h3>

                {profile.education.records.length > 0 && (
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                    {profile.education.records.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {rec.qualification} {rec.course ? `— ${rec.course}` : ''}
                          </p>
                          <p className="text-xs text-slate-600 tabular-nums">
                            {rec.institution}
                            {rec.universityOrBoard ? ` · ${rec.universityOrBoard}` : ''}
                            {rec.academicYear ? ` · ${rec.academicYear}` : ''}
                            {rec.marksPercentage ? ` · ${rec.marksPercentage}%` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRecord(rec.id)}
                          aria-label={`Remove ${rec.qualification}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <TextField
                    id="rec-qual"
                    label="Qualification"
                    placeholder="Class 10 / PUC"
                    value={newRecord.qualification}
                    onChange={(e) =>
                      setNewRecord((prev) => ({ ...prev, qualification: e.target.value }))
                    }
                  />
                  <TextField
                    id="rec-inst"
                    label="School / College"
                    placeholder="Institution name"
                    value={newRecord.institution}
                    onChange={(e) =>
                      setNewRecord((prev) => ({ ...prev, institution: e.target.value }))
                    }
                  />
                  <TextField
                    id="rec-year"
                    label="Passing Year"
                    placeholder="2024"
                    value={newRecord.academicYear}
                    onChange={(e) =>
                      setNewRecord((prev) => ({ ...prev, academicYear: e.target.value }))
                    }
                  />
                  <TextField
                    id="rec-pct"
                    label="Percentage (%)"
                    placeholder="85"
                    value={newRecord.marksPercentage}
                    onChange={(e) =>
                      setNewRecord((prev) => ({ ...prev, marksPercentage: e.target.value }))
                    }
                  />
                  <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-between gap-3">
                    {recordError ? (
                      <p className="text-xs font-medium text-red-600">{recordError}</p>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Add past academic records (Class 10, Class 12, Diploma, etc.).
                      </span>
                    )}
                    <Button variant="secondary" size="sm" onClick={handleAddRecord}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Academic Record
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Step 3 — Category and Eligibility
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Sensitive attributes such as minority or disability status are completely
                  voluntary and only used if you wish to match targeted schemes.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectField
                  id="ob-cat"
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
                <TextField
                  id="ob-subcat"
                  label="Subcategory (optional)"
                  placeholder="Where applicable"
                  value={profile.eligibility.subcategory}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      eligibility: { ...profile.eligibility, subcategory: e.target.value },
                    })
                  }
                />
                <TextField
                  id="ob-income"
                  label="Annual Family Income (INR)"
                  type="number"
                  placeholder="250000"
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
                  id="ob-minority"
                  label="Minority Status (voluntary)"
                  value={profile.eligibility.minorityStatus}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      eligibility: {
                        ...profile.eligibility,
                        minorityStatus: e.target.value,
                      },
                    })
                  }
                  options={[
                    { value: '', label: 'Not specified / Not applicable' },
                    { value: 'Notified Minority Community', label: 'Notified Minority Community' },
                  ]}
                />
                <SelectField
                  id="ob-disability"
                  label="Disability Status (voluntary)"
                  value={profile.eligibility.disabilityStatus}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      eligibility: {
                        ...profile.eligibility,
                        disabilityStatus: e.target.value,
                      },
                    })
                  }
                  options={[
                    { value: '', label: 'Not specified / Not applicable' },
                    { value: 'Benchmark Disability (40%+)', label: 'Benchmark Disability (40%+)' },
                  ]}
                />
                <TextField
                  id="ob-occupation"
                  label="Parent / Guardian Occupation"
                  placeholder="Optional"
                  value={profile.eligibility.guardianOccupation}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      eligibility: {
                        ...profile.eligibility,
                        guardianOccupation: e.target.value,
                      },
                    })
                  }
                />
              </div>

              <div className="pt-1 space-y-3">
                <CheckboxField
                  id="ob-firstgen"
                  label="I am a first-generation learner in higher education."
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
                <TextField
                  id="ob-other-elig"
                  label="Other Eligibility Notes (optional)"
                  placeholder="e.g. Hostel resident, single-girl child, ex-serviceman ward"
                  value={profile.eligibility.otherInfo}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      eligibility: { ...profile.eligibility, otherInfo: e.target.value },
                    })
                  }
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Step 4 — Document Information
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Select the certificates you already possess. You can upload and manage
                  private copies once in <strong>My Document Vault</strong>.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {COMMON_DOCUMENT_TYPES.map((item) => {
                  const checked = profile.documentChecklist.includes(item.type);
                  return (
                    <div
                      key={item.type}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      <CheckboxField
                        id={`doc-chk-${item.type}`}
                        label={`${item.type} (${item.category})`}
                        checked={checked}
                        onChange={() => toggleChecklistDoc(item.type)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Step 5 — Family and Financial Information
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Collects only household size and DBT readiness details needed for scheme
                  screening.
                </p>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex items-start gap-3 text-sm">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
                <p className="text-slate-700">
                  <strong>Security Guarantee:</strong> CommunityConnect never requests bank
                  account PINs, ATM numbers, net-banking passwords, or OTPs.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  id="ob-household"
                  label="Household Members Count"
                  type="number"
                  placeholder="4"
                  value={profile.family.householdSize}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      family: { ...profile.family, householdSize: e.target.value },
                    })
                  }
                  error={errors.householdSize}
                />
                <TextField
                  id="ob-earners"
                  label="Earning Members in Household"
                  type="number"
                  placeholder="1"
                  value={profile.family.earningMembers}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      family: { ...profile.family, earningMembers: e.target.value },
                    })
                  }
                  error={errors.earningMembers}
                />
              </div>

              <CheckboxField
                id="ob-dbt"
                label="Student bank account is Aadhaar-seeded for Direct Benefit Transfer (DBT)."
                checked={profile.family.bankAccountSeeded}
                onChange={(checked) =>
                  onUpdateProfile({
                    ...profile,
                    family: { ...profile.family, bankAccountSeeded: checked },
                  })
                }
              />

              <TextField
                id="ob-fam-notes"
                label="Additional Household Context (optional)"
                placeholder="Any relevant context for means-tested schemes"
                value={profile.family.notes}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    family: { ...profile.family, notes: e.target.value },
                  })
                }
              />
            </div>
          )}

          {step === 6 && (
            <div className="space-y-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Step 6 — Profile Review &amp; Save
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Review your details below. Click Edit on any section or save directly to
                    Cloud Firestore.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 tabular-nums">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {completeness.percentage}% Complete
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-slate-900">01. Personal</h3>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="text-slate-700">{profile.personal.fullName || 'Not entered'}</p>
                  <p className="text-xs text-slate-600">
                    {profile.personal.email} · {profile.personal.mobile || 'No mobile'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {profile.personal.district || 'District missing'},{' '}
                    {profile.personal.state || 'State missing'} · DOB:{' '}
                    {profile.personal.dateOfBirth || 'Not set'}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-slate-900">02. Education</h3>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="text-slate-700">
                    {profile.education.currentLevel} · {profile.education.course || 'No course'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {profile.education.institution || 'Institution missing'} (
                    {profile.education.universityOrBoard || 'Board missing'})
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Previous Marks: {profile.education.previousMarks || '—'}% · Past records:{' '}
                    {profile.education.records.length}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-slate-900">03. Eligibility</h3>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="text-slate-700">
                    Category: {profile.eligibility.category || 'Not selected'}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Annual Income: ₹{profile.eligibility.annualFamilyIncome || 'Not specified'}
                  </p>
                  <p className="text-xs text-slate-600">
                    First-Gen: {profile.eligibility.firstGenerationLearner ? 'Yes' : 'No'}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-slate-900">
                      04 &amp; 05. Documents &amp; Family
                    </h3>
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="text-slate-700 tabular-nums">
                    Self-checked documents: {profile.documentChecklist.length}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Household Size: {profile.family.householdSize || 'Not set'} · DBT Seeded:{' '}
                    {profile.family.bankAccountSeeded ? 'Yes' : 'No'}
                  </p>
                </div>
              </div>

              {completeness.missingFields.length > 0 && (
                <PhaseNotice
                  tone="warning"
                  title="Incomplete optional or required fields"
                  body={`Remaining items: ${completeness.missingFields.join(', ')}. You can still save progress now and finish later.`}
                />
              )}
            </div>
          )}

          {/* Footer Wizard Navigation */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
            <Button
              variant="secondary"
              disabled={step === 1}
              onClick={() => {
                setErrors({});
                setStep((s) => Math.max(1, s - 1));
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>

            <div className="flex flex-wrap gap-2.5">
              {step < 6 ? (
                <Button onClick={handleNext}>
                  Next Step
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    loading={saving}
                    onClick={() => handleSaveToFirestore(false)}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save Profile
                  </Button>
                  <Button loading={saving} onClick={() => handleSaveToFirestore(true)}>
                    Save &amp; Go to Dashboard
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </section>

        {saveError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
          >
            {saveError}
          </div>
        )}

        {saveMessage && (
          <PhaseNotice title="Saved to Cloud Firestore" body={saveMessage} tone="info" />
        )}
      </div>
    </PortalLayout>
  );
}
