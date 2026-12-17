import { useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import type { AppRoute, StudentProfileDoc, ValidationErrors } from '../types';
import { validateRegistrationForm } from '../utils/validation';
import { createEmptyStudentProfile } from '../utils/profileCompleteness';
import { loginWithGoogle, registerWithEmail } from '../firebase';
import { PublicNavbar } from '../components/layout/PublicNavbar';
import { PublicFooter } from '../components/layout/PublicFooter';
import { CheckboxField, TextField } from '../components/ui/FormField';
import { Button } from '../components/ui/Button';
import { PhaseNotice } from '../components/ui/StateDisplay';

interface RegistrationPageProps {
  onBootstrapProfile: (draft: StudentProfileDoc) => void;
  onNavigate: (route: AppRoute) => void;
}

export function RegistrationPage({
  onBootstrapProfile,
  onNavigate,
}: RegistrationPageProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const clearFieldError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setSuccessMsg('');

    const nextErrors = validateRegistrationForm({
      fullName,
      email,
      mobile,
      password,
      confirmPassword,
      termsAccepted,
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const user = await registerWithEmail({ fullName, email, password });
      const initialProfile = createEmptyStudentProfile(
        user.uid,
        fullName.trim(),
        email.trim(),
        mobile.replace(/[\s-]/g, '')
      );
      initialProfile.consent = {
        termsAccepted: true,
        privacyAccepted: true,
        consentTimestamp: new Date().toISOString(),
      };
      onBootstrapProfile(initialProfile);
      setSuccessMsg(
        `Account created and verification email sent to ${email.trim()}. Verify your email via the link in your inbox, then complete your onboarding profile.`
      );
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Could not complete registration.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRegister = async () => {
    setAuthError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const user = await loginWithGoogle();
      const initialProfile = createEmptyStudentProfile(
        user.uid,
        user.displayName || '',
        user.email || '',
        ''
      );
      onBootstrapProfile(initialProfile);
      onNavigate('/onboarding');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 flex flex-col">
      <PublicNavbar currentRoute="/register" onNavigate={onNavigate} />

      <main className="flex-1 px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-7 sm:p-8">
          <div>
            <p className="text-xs font-semibold text-blue-700">Student Registration</p>
            <h1 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
              Create your CommunityConnect account
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Passwords are handled exclusively by Firebase Authentication and never stored
              in Firestore.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <TextField
              id="reg-fullname"
              label="Full Name"
              type="text"
              autoComplete="name"
              placeholder="Ananya Deshmukh"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                clearFieldError('fullName');
              }}
              error={errors.fullName}
              required
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="reg-email"
                label="Email Address"
                type="email"
                autoComplete="email"
                placeholder="ananya@college.edu"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError('email');
                }}
                error={errors.email}
                required
              />

              <TextField
                id="reg-mobile"
                label="Mobile Number"
                type="tel"
                autoComplete="tel"
                placeholder="9876543210"
                value={mobile}
                onChange={(e) => {
                  setMobile(e.target.value);
                  clearFieldError('mobile');
                }}
                error={errors.mobile}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="reg-password"
                label="Password"
                type="password"
                autoComplete="new-password"
                placeholder="8+ chars, 1 uppercase, 1 digit"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                error={errors.password}
                required
              />

              <TextField
                id="reg-confirm-password"
                label="Confirm Password"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearFieldError('confirmPassword');
                }}
                error={errors.confirmPassword}
                required
              />
            </div>

            <div className="pt-1">
              <CheckboxField
                id="reg-terms"
                label="I agree to the CommunityConnect Terms of Service and Privacy Consent for processing scholarship eligibility details."
                checked={termsAccepted}
                onChange={(checked) => {
                  setTermsAccepted(checked);
                  clearFieldError('termsAccepted');
                }}
                error={errors.termsAccepted}
              />
            </div>

            <Button type="submit" loading={submitting} className="w-full mt-2">
              Create Student Account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-500">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <Button
            variant="secondary"
            className="w-full"
            loading={submitting}
            onClick={handleGoogleRegister}
          >
            Sign up with Google
          </Button>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800 leading-relaxed"
            >
              {authError}
            </div>
          )}

          {successMsg && (
            <div className="mt-4 space-y-3">
              <PhaseNotice title="Registration Successful" body={successMsg} tone="info" />
              <Button className="w-full" onClick={() => onNavigate('/onboarding')}>
                Continue to Student Onboarding
              </Button>
            </div>
          )}

          <div className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
            Already registered?{' '}
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/login');
              }}
              className="font-semibold text-blue-700 hover:underline"
            >
              Sign in here
            </a>
          </div>
        </div>
      </main>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
