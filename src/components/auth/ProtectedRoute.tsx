import { useState, type ReactNode } from 'react';
import { Lock, MailCheck, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AppRoute } from '../../types';
import { useAuth } from '../../firebase';
import { Button } from '../ui/Button';
import { LoadingRows, PhaseNotice } from '../ui/StateDisplay';
import { PublicNavbar } from '../layout/PublicNavbar';
import { PublicFooter } from '../layout/PublicFooter';
import { PortalLayout } from '../layout/PortalLayout';

interface ProtectedRouteProps {
  currentRoute: AppRoute;
  pageTitle: string;
  requireAdmin?: boolean;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

export function ProtectedRoute({
  currentRoute,
  pageTitle,
  requireAdmin = false,
  onNavigate,
  children,
}: ProtectedRouteProps) {
  const {
    user,
    authReady,
    emailVerified,
    adminRole,
    isAdmin,
    adminCheckLoading,
    accountStatusRecord,
    logout,
    refreshUserStatus,
    sendVerification,
  } = useAuth();

  const [verifyMsg, setVerifyMsg] = useState<string>('');
  const [verifyErr, setVerifyErr] = useState<string>('');
  const [busy, setBusy] = useState(false);

  if (!authReady || (user && adminCheckLoading)) {
    return (
      <PortalLayout
        currentRoute={currentRoute}
        pageTitle={pageTitle}
        pageSubtitle="Checking authentication and permissions..."
        onNavigate={onNavigate}
      >
        <LoadingRows rows={3} />
      </PortalLayout>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50/70 text-slate-900 flex flex-col">
        <PublicNavbar currentRoute={currentRoute} onNavigate={onNavigate} />
        <main className="flex-1 px-4 py-14 sm:px-6">
          <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold text-slate-900">
              Sign in required for {pageTitle}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {requireAdmin
                ? 'This route is protected by Firebase Authentication and administrator role verification. Sign in with an authorized Content Administrator or Super Administrator account to access governance tools.'
                : 'This route is protected by Firebase Authentication. Sign in with your student account or create a new account to access your private profile, onboarding wizard, and Document Vault.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button onClick={() => onNavigate('/login')}>Sign In</Button>
              {!requireAdmin && (
                <Button variant="secondary" onClick={() => onNavigate('/register')}>
                  Create Student Account
                </Button>
              )}
            </div>
          </div>
        </main>
        <PublicFooter onNavigate={onNavigate} />
      </div>
    );
  }

  if (!requireAdmin && accountStatusRecord?.accountStatus === 'suspended') {
    return (
      <PortalLayout
        currentRoute={currentRoute}
        pageTitle="Account Suspended"
        pageSubtitle="Administrator review active on this student account."
        onNavigate={onNavigate}
      >
        <div className="rounded-xl border border-red-200 bg-white p-7 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Student Account Temporarily Suspended
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Account <span className="font-medium text-slate-900">{user.email}</span> is
                currently suspended by an administrator.
                {accountStatusRecord.reason ? ` Reason: ${accountStatusRecord.reason}` : ''}
              </p>
              <p className="text-xs text-slate-500">
                Last updated: {accountStatusRecord.updatedAtIst || 'Recently'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="secondary" onClick={() => void logout()}>
              Sign Out
            </Button>
            <Button variant="secondary" onClick={() => onNavigate('/scholarships')}>
              Browse Public Catalog
            </Button>
          </div>
        </div>
      </PortalLayout>
    );
  }

  if (requireAdmin && !isAdmin) {
    return (
      <PortalLayout
        currentRoute={currentRoute}
        pageTitle={pageTitle}
        pageSubtitle="Administrator verification required."
        onNavigate={onNavigate}
      >
        <div className="rounded-xl border border-amber-200 bg-white p-7 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Administrator Authorization Required
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Signed-in account <span className="font-medium text-slate-900">{user.email}</span>{' '}
                currently holds role <span className="font-semibold text-slate-900">{adminRole}</span>{' '}
                and does not have verified administrator privileges. CommunityConnect never allows
                client-side role elevation; Content Administrator and Super Administrator roles are
                enforced via Firebase Custom Claims, backend endpoints, and Firestore Security Rules.
              </p>
            </div>
          </div>

          <PhaseNotice
            title="Role-Based Access Control (Student · Content Admin · Super Admin)"
            body="Only a verified Super Administrator executing the authorized backend custom-claims endpoint (assignAdminRole) can assign or revoke administrator permissions."
          />

          <div className="pt-2">
            <Button variant="secondary" onClick={() => onNavigate('/dashboard')}>
              Return to Student Dashboard
            </Button>
          </div>
        </div>
      </PortalLayout>
    );
  }

  const handleResend = async () => {
    setVerifyMsg('');
    setVerifyErr('');
    setBusy(true);
    try {
      await sendVerification();
      setVerifyMsg(`Verification email sent to ${user.email}. Check your inbox and spam folder.`);
    } catch (err) {
      setVerifyErr(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setVerifyMsg('');
    setVerifyErr('');
    setBusy(true);
    try {
      const ok = await refreshUserStatus();
      if (ok) {
        setVerifyMsg('Email verified. Full Firestore and Storage write access is now active.');
      } else {
        setVerifyErr('Email is not marked verified yet. Click the link in your inbox first.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!emailVerified && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <div className="mx-auto flex max-w-6xl flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Verify your email ({user.email}) to enable profile and Document Vault saves
                </p>
                <p className="text-xs text-amber-900">
                  Firestore security rules require a verified email before saving personal records.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button size="sm" variant="secondary" loading={busy} onClick={handleResend}>
                Resend Verification
              </Button>
              <Button size="sm" loading={busy} onClick={handleRefresh}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                I&apos;ve Verified
              </Button>
            </div>
          </div>
          {(verifyMsg || verifyErr) && (
            <div className="mx-auto mt-2 max-w-6xl text-xs font-medium">
              {verifyMsg && <p className="text-emerald-800">{verifyMsg}</p>}
              {verifyErr && <p className="text-red-700">{verifyErr}</p>}
            </div>
          )}
        </div>
      )}
      {children}
    </>
  );
}
