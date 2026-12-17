import { useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound } from 'lucide-react';
import type { AppRoute, ValidationErrors } from '../types';
import { validateEmail, validateLoginForm } from '../utils/validation';
import {
  loginWithEmail,
  loginWithGoogle,
  sendResetPassword,
  useAuth,
} from '../firebase';
import { PublicNavbar } from '../components/layout/PublicNavbar';
import { PublicFooter } from '../components/layout/PublicFooter';
import { TextField } from '../components/ui/FormField';
import { Button } from '../components/ui/Button';
import { PhaseNotice } from '../components/ui/StateDisplay';

interface LoginPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function LoginPage({ onNavigate }: LoginPageProps) {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [showResetBox, setShowResetBox] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setStatusMessage('');

    const nextErrors = validateLoginForm({ email, password });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await loginWithEmail(email, password);
      onNavigate('/dashboard');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setStatusMessage('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
      onNavigate('/dashboard');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetRequest = async () => {
    setAuthError('');
    setStatusMessage('');
    const err = validateEmail(resetEmail);
    setResetError(err);
    if (err) return;

    setSubmitting(true);
    try {
      await sendResetPassword(resetEmail);
      setStatusMessage(
        `Password reset email sent to ${resetEmail.trim()}. Check your inbox to set a new password.`
      );
      setShowResetBox(false);
    } catch (errObj) {
      setResetError(
        errObj instanceof Error ? errObj.message : 'Unable to send reset email.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 flex flex-col">
      <PublicNavbar currentRoute="/login" onNavigate={onNavigate} />

      <main className="flex-1 px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-7 sm:p-8">
          <div>
            <p className="text-xs font-semibold text-blue-700">Student &amp; Coordinator Access</p>
            <h1 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
              Sign in to CommunityConnect
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Access your saved profile, private Document Vault, and tracked deadlines.
            </p>
          </div>

          {user && (
            <div className="mt-5">
              <PhaseNotice
                title={`Signed in as ${user.email}`}
                body="Your session is active. Continue directly to your Student Dashboard."
              />
              <Button className="mt-3 w-full" onClick={() => onNavigate('/dashboard')}>
                Go to Student Dashboard
              </Button>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <TextField
              id="login-email"
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="student@university.edu"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
              }}
              error={errors.email}
              required
            />

            <TextField
              id="login-password"
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
              }}
              error={errors.password}
              required
            />

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowResetBox((prev) => !prev);
                  setResetEmail(email);
                  setResetError('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Forgot password?
              </button>

              <a
                href="/register"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/register');
                }}
                className="text-xs font-medium text-slate-600 hover:text-blue-700 hover:underline"
              >
                Need an account? Register
              </a>
            </div>

            {showResetBox && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                <p className="text-xs font-semibold text-slate-800">
                  Reset Password via Firebase Authentication
                </p>
                <TextField
                  id="reset-email"
                  label="Registered Email"
                  type="email"
                  placeholder="student@university.edu"
                  value={resetEmail}
                  onChange={(e) => {
                    setResetEmail(e.target.value);
                    if (resetError) setResetError('');
                  }}
                  error={resetError}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  loading={submitting}
                  onClick={handleResetRequest}
                >
                  Send Password Reset Email
                </Button>
              </div>
            )}

            <Button type="submit" loading={submitting} className="w-full mt-2">
              Login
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
            onClick={handleGoogleSignIn}
          >
            Continue with Google
          </Button>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800 leading-relaxed"
            >
              {authError}
            </div>
          )}

          {statusMessage && (
            <div className="mt-4">
              <PhaseNotice title="Email Sent" body={statusMessage} tone="info" />
            </div>
          )}

          <div className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
            New to CommunityConnect?{' '}
            <a
              href="/register"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/register');
              }}
              className="font-semibold text-blue-700 hover:underline"
            >
              Create a student account
            </a>
          </div>
        </div>
      </main>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
