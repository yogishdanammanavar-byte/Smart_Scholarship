import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppRoute } from '../../types';
import { useAuth } from '../../firebase';
import { Logo } from '../ui/Logo';
import { Button } from '../ui/Button';

interface PublicNavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function PublicNavbar({ currentRoute, onNavigate }: PublicNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();

  const links: Array<{ route: AppRoute; label: string }> = [
    { route: '/scholarships', label: 'Scholarships' },
    { route: '/schemes', label: 'Schemes' },
    { route: '/about', label: 'About' },
    { route: '/dashboard', label: 'Dashboard' },
    ...(user ? [] : [{ route: '/login' as AppRoute, label: 'Sign In' }]),
  ];

  const handleNav = (route: AppRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    onNavigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 rounded-md"
        >
          <Logo />
        </a>

        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          {links.map((item) => {
            const active = currentRoute === item.route;
            return (
              <a
                key={item.route}
                href={item.route}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.route);
                }}
                className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 ${
                  active
                    ? 'text-blue-700 underline underline-offset-8 decoration-2'
                    : 'text-slate-600'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          {user ? (
            <Button size="sm" variant="secondary" onClick={handleLogout}>
              Log Out
            </Button>
          ) : (
            <Button size="sm" onClick={() => handleNav('/register')}>
              Get Started
            </Button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 md:hidden cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                handleNav('/');
              }}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Home
            </a>
            {links.map((item) => (
              <a
                key={item.route}
                href={item.route}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.route);
                }}
                className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
                  currentRoute === item.route
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2">
              {user ? (
                <Button className="w-full" variant="secondary" onClick={handleLogout}>
                  Log Out
                </Button>
              ) : (
                <Button className="w-full" onClick={() => handleNav('/register')}>
                  Get Started
                </Button>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
