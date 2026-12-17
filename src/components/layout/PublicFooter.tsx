import type { AppRoute } from '../../types';
import { Logo } from '../ui/Logo';

interface PublicFooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function PublicFooter({ onNavigate }: PublicFooterProps) {
  const linkClick = (route: AppRoute) => (e: React.MouseEvent) => {
    e.preventDefault();
    onNavigate(route);
  };

  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="space-y-3">
            <Logo />
            <p className="text-sm leading-relaxed text-slate-600">
              Smart Scholarship &amp; Government Scheme Tracker designed to help students
              discover aid, manage private documents, and stay ahead of deadlines.
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Discovery
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <a href="/" onClick={linkClick('/')} className="hover:text-blue-700">
                  Home
                </a>
              </li>
              <li>
                <a
                  href="/scholarships"
                  onClick={linkClick('/scholarships')}
                  className="hover:text-blue-700"
                >
                  Scholarship Finder
                </a>
              </li>
              <li>
                <a
                  href="/schemes"
                  onClick={linkClick('/schemes')}
                  className="hover:text-blue-700"
                >
                  Government Scheme Finder
                </a>
              </li>
              <li>
                <a href="/about" onClick={linkClick('/about')} className="hover:text-blue-700">
                  About CommunityConnect
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Student Workspace
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <a
                  href="/dashboard"
                  onClick={linkClick('/dashboard')}
                  className="hover:text-blue-700"
                >
                  Student Dashboard
                </a>
              </li>
              <li>
                <a
                  href="/onboarding"
                  onClick={linkClick('/onboarding')}
                  className="hover:text-blue-700"
                >
                  Onboarding Wizard
                </a>
              </li>
              <li>
                <a
                  href="/profile"
                  onClick={linkClick('/profile')}
                  className="hover:text-blue-700"
                >
                  Student Profile
                </a>
              </li>
              <li>
                <a href="/vault" onClick={linkClick('/vault')} className="hover:text-blue-700">
                  My Document Vault
                </a>
              </li>
              <li>
                <a href="/admin" onClick={linkClick('/admin')} className="hover:text-blue-700">
                  Admin Console
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Account Access
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <a href="/login" onClick={linkClick('/login')} className="hover:text-blue-700">
                  Student Login
                </a>
              </li>
              <li>
                <a
                  href="/register"
                  onClick={linkClick('/register')}
                  className="hover:text-blue-700"
                >
                  Create Account
                </a>
              </li>
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Connected to Firebase Authentication, Cloud Firestore, and private Firebase
              Storage security rules.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© 2026 CommunityConnect. Built for equitable student access.</p>
          <p>Firebase Authentication · Firestore · Private Document Vault</p>
        </div>
      </div>
    </footer>
  );
}
