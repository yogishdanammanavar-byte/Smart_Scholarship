import { useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  BookmarkCheck,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FolderLock,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserCircle,
  X,
} from 'lucide-react';
import type { AppRoute } from '../../types';
import { useAuth } from '../../firebase';
import { Logo } from '../ui/Logo';

interface PortalLayoutProps {
  currentRoute: AppRoute;
  pageTitle: string;
  pageSubtitle: string;
  onNavigate: (route: AppRoute) => void;
  headerAction?: ReactNode;
  children: ReactNode;
}

const PORTAL_NAV: Array<{
  route: AppRoute;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { route: '/dashboard', label: 'Student Dashboard', icon: LayoutDashboard },
  { route: '/eligibility', label: 'Eligibility Checker', icon: ClipboardCheck },
  { route: '/tracked', label: 'My Tracked', icon: BookmarkCheck },
  { route: '/calendar', label: 'Deadline Calendar', icon: CalendarClock },
  { route: '/onboarding', label: 'Onboarding Wizard', icon: ClipboardList },
  { route: '/scholarships', label: 'Scholarship Finder', icon: Award },
  { route: '/schemes', label: 'Government Schemes', icon: Landmark },
  { route: '/profile', label: 'Student Profile', icon: UserCircle },
  { route: '/vault', label: 'My Document Vault', icon: FolderLock },
  { route: '/notifications', label: 'Notification Centre', icon: Bell },
  { route: '/admin', label: 'Admin Console', icon: ShieldCheck },
];

export function PortalLayout({
  currentRoute,
  pageTitle,
  pageSubtitle,
  onNavigate,
  headerAction,
  children,
}: PortalLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, isAdmin, logout } = useAuth();

  const go = (route: AppRoute) => {
    setSidebarOpen(false);
    onNavigate(route);
  };

  const handleLogout = async () => {
    setSidebarOpen(false);
    await logout();
    onNavigate('/');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              go('/');
            }}
            className="focus-visible:outline-2 focus-visible:outline-blue-700 rounded-md"
          >
            <Logo />
          </a>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close portal menu"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3" aria-label="Portal navigation">
          {PORTAL_NAV.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.route;
            return (
              <a
                key={item.route}
                href={item.route}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.route);
                }}
                className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-4 space-y-3">
        {user ? (
          <div className="space-y-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">
                {user.displayName || 'Signed-in Student'}
              </p>
              <p className="truncate text-xs text-slate-500">
                {user.email}
                {isAdmin ? ' · Admin' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log Out
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                go('/login');
              }}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-center font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign In
            </a>
            <a
              href="/register"
              onClick={(e) => {
                e.preventDefault();
                go('/register');
              }}
              className="rounded-md bg-blue-700 px-2.5 py-1.5 text-center font-medium text-white hover:bg-blue-800"
            >
              Register
            </a>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50/70 lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Portal navigation drawer"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open portal navigation"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500">
                CommunityConnect / {pageTitle}
              </p>
              <h1 className="truncate font-display text-base font-bold text-slate-900 sm:text-lg">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerAction}
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                go('/');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Public Home
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <p className="mb-6 text-sm text-slate-600">{pageSubtitle}</p>
          {children}
        </main>
      </div>
    </div>
  );
}
