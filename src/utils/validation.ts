import type { StudentProfileDoc, VaultCategory, ValidationErrors } from '../types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegistrationInput {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
}

export interface VaultUploadInput {
  documentName: string;
  vaultCategory: VaultCategory | '';
  documentType: string;
  issueDate: string;
  expiryDate: string;
  file: { name: string; size: number; type: string } | null;
}

export interface AdminOpportunityFormInput {
  title: string;
  description: string;
  provider: string;
  schemeCategory: string;
  benefits: string;
  openingDate: string;
  closingDate: string;
  officialApplicationUrl: string;
  officialSourceUrl: string;
  annualIncomeMax: string;
  minAcademicPercentage: string;
}

export function validateEmail(email: string): string {
  const trimmed = email.trim();
  if (!trimmed) return 'Email address is required.';
  if (!EMAIL_REGEX.test(trimmed)) return 'Enter a valid email address (e.g. student@university.edu).';
  return '';
}

export function validateLoginForm(input: LoginInput): ValidationErrors {
  const errors: ValidationErrors = {};
  const emailError = validateEmail(input.email);
  if (emailError) errors.email = emailError;

  if (!input.password) {
    errors.password = 'Password is required.';
  } else if (input.password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }

  return errors;
}

export function validateRegistrationForm(input: RegistrationInput): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!input.fullName.trim()) {
    errors.fullName = 'Full name is required.';
  } else if (input.fullName.trim().length < 3) {
    errors.fullName = 'Full name must be at least 3 characters.';
  }

  const emailError = validateEmail(input.email);
  if (emailError) errors.email = emailError;

  const digits = input.mobile.replace(/[\s-]/g, '');
  if (!digits) {
    errors.mobile = 'Mobile number is required.';
  } else if (!MOBILE_REGEX.test(digits)) {
    errors.mobile = 'Enter a valid 10-digit mobile number starting with 6–9.';
  }

  if (!input.password) {
    errors.password = 'Password is required.';
  } else if (input.password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  } else if (!/[A-Z]/.test(input.password) || !/\d/.test(input.password)) {
    errors.password = 'Include at least 1 uppercase letter and 1 number.';
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.';
  } else if (input.confirmPassword !== input.password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  if (!input.termsAccepted) {
    errors.termsAccepted = 'You must accept the Terms of Service and Privacy Consent.';
  }

  return errors;
}

export function validateOnboardingStep1(personal: StudentProfileDoc['personal']): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!personal.fullName.trim() || personal.fullName.trim().length < 2) {
    errors.fullName = 'Full name is required.';
  }
  const emailErr = validateEmail(personal.email);
  if (emailErr) errors.email = emailErr;

  const digits = personal.mobile.replace(/[\s-]/g, '');
  if (!digits || !MOBILE_REGEX.test(digits)) {
    errors.mobile = 'Enter a valid 10-digit mobile number starting with 6–9.';
  }
  if (!personal.dateOfBirth.trim()) {
    errors.dateOfBirth = 'Date of birth is required.';
  }
  if (!personal.state.trim()) {
    errors.state = 'State or Union Territory is required.';
  }
  if (!personal.district.trim()) {
    errors.district = 'District is required.';
  }
  if (!personal.preferredLanguage.trim()) {
    errors.preferredLanguage = 'Preferred language is required.';
  }
  return errors;
}

export function validateOnboardingStep2(education: StudentProfileDoc['education']): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!education.highestQualification.trim()) {
    errors.highestQualification = 'Highest qualification is required.';
  }
  if (!education.course.trim()) {
    errors.course = 'Current course or stream is required.';
  }
  if (!education.currentYearOrSemester.trim()) {
    errors.currentYearOrSemester = 'Current year or semester is required.';
  }
  if (!education.institution.trim()) {
    errors.institution = 'College or institution name is required.';
  }
  if (!education.universityOrBoard.trim()) {
    errors.universityOrBoard = 'University or board name is required.';
  }
  const marks = Number(education.previousMarks);
  if (!education.previousMarks.trim() || Number.isNaN(marks) || marks < 0 || marks > 100) {
    errors.previousMarks = 'Enter previous examination marks between 0 and 100.';
  }
  return errors;
}

export function validateOnboardingStep3(
  eligibility: StudentProfileDoc['eligibility']
): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!eligibility.category.trim()) {
    errors.category = 'Category selection is required.';
  }
  const inc = Number(eligibility.annualFamilyIncome);
  if (!eligibility.annualFamilyIncome.trim() || Number.isNaN(inc) || inc < 0) {
    errors.annualFamilyIncome = 'Enter a valid non-negative annual family income.';
  }
  return errors;
}

export function validateOnboardingStep5(family: StudentProfileDoc['family']): ValidationErrors {
  const errors: ValidationErrors = {};
  if (family.householdSize.trim()) {
    const size = Number(family.householdSize);
    if (Number.isNaN(size) || size < 1 || size > 30) {
      errors.householdSize = 'Enter a realistic household size (1–30).';
    }
  }
  if (family.earningMembers.trim()) {
    const earners = Number(family.earningMembers);
    if (Number.isNaN(earners) || earners < 0 || earners > 20) {
      errors.earningMembers = 'Enter a valid count of earning members (0–20).';
    }
  }
  return errors;
}

export function validateDocumentFile(
  file: { name: string; size: number; type?: string },
  maxSizeMb = 5
): string {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowedExts = ['pdf', 'jpg', 'jpeg', 'png'];
  const allowedMimes = ['application/pdf', 'image/jpeg', 'image/png'];

  if (!allowedExts.includes(ext)) {
    return 'Unsupported file extension. Allowed: PDF, JPG, JPEG, PNG.';
  }
  if (file.type && !allowedMimes.includes(file.type)) {
    return 'Unsupported MIME type. Allowed: application/pdf, image/jpeg, image/png.';
  }
  if (file.size <= 0) {
    return 'Selected file is empty.';
  }
  const maxBytes = maxSizeMb * 1024 * 1024;
  if (file.size > maxBytes) {
    return `File size exceeds the ${maxSizeMb} MB limit.`;
  }
  return '';
}

export function validateVaultUpload(input: VaultUploadInput, requireFile = true): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!input.documentName.trim() || input.documentName.trim().length < 3) {
    errors.documentName = 'Document title must be at least 3 characters.';
  }
  if (!input.vaultCategory) {
    errors.vaultCategory = 'Select a Document Vault category.';
  }
  if (!input.documentType.trim()) {
    errors.documentType = 'Select or enter a document type.';
  }
  if (input.issueDate && input.expiryDate && input.expiryDate < input.issueDate) {
    errors.expiryDate = 'Expiry date cannot be earlier than issue date.';
  }
  if (requireFile) {
    if (!input.file) {
      errors.file = 'Select a PDF, JPG, JPEG, or PNG file to upload.';
    } else {
      const fileErr = validateDocumentFile(input.file, 5);
      if (fileErr) errors.file = fileErr;
    }
  }
  return errors;
}

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw.trim()) return true;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateAdminOpportunityFull(
  input: AdminOpportunityFormInput
): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!input.title.trim() || input.title.trim().length < 5) {
    errors.title = 'Title must be at least 5 characters.';
  }
  if (!input.description.trim() || input.description.trim().length < 15) {
    errors.description = 'Provide a clear description (at least 15 characters).';
  }
  if (!input.provider.trim()) {
    errors.provider = 'Provider or ministry is required.';
  }
  if (!input.schemeCategory.trim()) {
    errors.schemeCategory = 'Category is required.';
  }
  if (!input.benefits.trim()) {
    errors.benefits = 'Benefits summary is required.';
  }
  if (!input.closingDate.trim()) {
    errors.closingDate = 'Closing date (or "Rolling") is required.';
  }
  if (
    input.openingDate.trim() &&
    input.closingDate.trim() &&
    input.closingDate.toLowerCase() !== 'rolling' &&
    input.closingDate < input.openingDate
  ) {
    errors.closingDate = 'Closing date cannot precede opening date.';
  }
  if (!isSafeHttpUrl(input.officialApplicationUrl)) {
    errors.officialApplicationUrl = 'Enter a valid http:// or https:// URL.';
  }
  if (!isSafeHttpUrl(input.officialSourceUrl)) {
    errors.officialSourceUrl = 'Enter a valid http:// or https:// URL.';
  }
  const inc = Number(input.annualIncomeMax);
  if (input.annualIncomeMax.trim() && (Number.isNaN(inc) || inc < 0)) {
    errors.annualIncomeMax = 'Income ceiling must be a non-negative number.';
  }
  const pct = Number(input.minAcademicPercentage);
  if (
    input.minAcademicPercentage.trim() &&
    (Number.isNaN(pct) || pct < 0 || pct > 100)
  ) {
    errors.minAcademicPercentage = 'Minimum academic percentage must be 0–100.';
  }
  return errors;
}
