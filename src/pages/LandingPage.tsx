import { useState } from 'react';
import {
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  FolderCheck,
  GraduationCap,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import type { AppRoute, Opportunity } from '../types';
import { formatDeadlineLabel } from '../utils/filtering';
import { Button } from '../components/ui/Button';
import { StatusText } from '../components/ui/StatusText';
import { PublicNavbar } from '../components/layout/PublicNavbar';
import { PublicFooter } from '../components/layout/PublicFooter';

interface LandingPageProps {
  opportunities: Opportunity[];
  onOpenOpportunity: (opportunityId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

export function LandingPage({
  opportunities,
  onOpenOpportunity,
  onNavigate,
}: LandingPageProps) {
  const [heroImgError, setHeroImgError] = useState(false);

  const previewScholarships = opportunities
    .filter(
      (o) => o.publicationStatus === 'published' && o.opportunityType === 'scholarship'
    )
    .slice(0, 3);

  const previewSchemes = opportunities
    .filter(
      (o) => o.publicationStatus === 'published' && o.opportunityType === 'scheme'
    )
    .slice(0, 3);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <PublicNavbar currentRoute="/" onNavigate={onNavigate} />

      <main>
        {/* Hero Section */}
        <section className="border-b border-slate-200 bg-gradient-to-b from-blue-50/50 via-white to-white">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <div className="grid items-stretch gap-10 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-xs font-semibold tracking-wide text-blue-700">
                  CommunityConnect · Smart Scholarship &amp; Scheme Tracker
                </p>
                <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] sm:text-5xl">
                  Every eligible scholarship and student scheme in one clear tracker.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                  Stop missing deadlines across scattered portals. Build your student
                  profile once, store reusable certificates in a private Document Vault,
                  and filter scholarships and central or state schemes accurately.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <Button size="lg" onClick={() => onNavigate('/register')}>
                    Get Started
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => onNavigate('/dashboard')}
                  >
                    Open Student Dashboard
                  </Button>
                </div>

                <p className="mt-4 text-xs text-slate-500">
                  No clutter · Built for high school, undergraduate, diploma, and
                  postgraduate students
                </p>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-200 bg-blue-50">
                  {!heroImgError ? (
                    <img
                      src="/src/assets/images/hero_student_campus_1797500017689.jpg"
                      alt="College students reviewing scholarship timelines together in a sunlit university library"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-gradient-to-br from-blue-50 to-slate-100 p-8 text-center">
                      <GraduationCap className="h-10 w-10 text-blue-700" aria-hidden="true" />
                      <p className="mt-3 font-display text-base font-semibold text-slate-900">
                        Student Scholarship &amp; Scheme Workspace
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Organized eligibility discovery and private document reuse.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 4-column Summary Strip below Hero */}
            <div className="mt-12 grid gap-4 border-t border-slate-200 pt-8 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="font-mono text-2xl font-bold text-blue-700 tabular-nums">6 Steps</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  Student Onboarding
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Personal, multi-record education, eligibility, documents, and consent.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="font-mono text-2xl font-bold text-blue-700 tabular-nums">8 Types</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  Government Schemes
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Central, Karnataka State, education, welfare, and employment schemes.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="font-mono text-2xl font-bold text-blue-700 tabular-nums">9 Vaults</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  Private Document Reuse
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Upload certificates once and reuse valid records across applications.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="font-mono text-2xl font-bold text-blue-700 tabular-nums">100%</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  Verification Clarity
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Clear verification status, official portal URLs, and expiry alerts.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Scholarship Finder Preview */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold text-blue-700">Scholarship Finder Preview</p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Filter scholarships by level, state, income, and deadline
              </h2>
            </div>
            <Button variant="secondary" onClick={() => onNavigate('/scholarships')}>
              Open Full Scholarship Finder
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {previewScholarships.map((item) => (
              <article
                key={item.opportunityId}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 truncate">
                      <span>{item.schemeCategory}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.educationRequirements[0] ?? 'All Levels'}</span>
                    </p>
                    <StatusText
                      tone={item.verificationStatus === 'Verified' ? 'success' : 'info'}
                      label={item.verificationStatus}
                    />
                  </div>
                  <h3 className="mt-2 font-display text-base font-bold text-slate-900 leading-snug">
                    <button
                      type="button"
                      onClick={() => onOpenOpportunity(item.opportunityId)}
                      className="text-left hover:text-blue-700 hover:underline cursor-pointer"
                    >
                      {item.title}
                    </button>
                  </h3>
                  <p className="mt-1 text-xs font-medium text-blue-700">{item.provider}</p>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 line-clamp-3">
                    {item.description}
                  </p>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {item.minAcademicPercentage > 0
                        ? `Min ${item.minAcademicPercentage}%`
                        : 'Open merit'}
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {formatDeadlineLabel(item.closingDate)}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Government Scheme Finder Preview */}
        <section className="border-y border-slate-200 bg-slate-50/70">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold text-blue-700">
                  Government Scheme Finder Preview
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Central and state welfare benefits made readable
                </h2>
              </div>
              <Button variant="secondary" onClick={() => onNavigate('/schemes')}>
                Explore Government Schemes
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {previewSchemes.map((scheme) => (
                <article
                  key={scheme.opportunityId}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 truncate">
                        <span>{scheme.schemeCategory}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{scheme.stateRestrictions[0] ?? 'All States'}</span>
                      </p>
                      <StatusText
                        tone={scheme.verificationStatus === 'Verified' ? 'success' : 'info'}
                        label={scheme.verificationStatus}
                      />
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-slate-900 leading-snug">
                      <button
                        type="button"
                        onClick={() => onOpenOpportunity(scheme.opportunityId)}
                        className="text-left hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        {scheme.title}
                      </button>
                    </h3>
                    <p className="mt-1 text-xs font-medium text-blue-700">
                      {scheme.provider}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 line-clamp-3">
                      {scheme.description}
                    </p>
                  </div>

                  <div className="mt-5 border-t border-slate-100 pt-4 text-xs">
                    <p className="font-semibold text-slate-900 line-clamp-1">{scheme.benefits}</p>
                    <p className="mt-1 font-mono text-slate-600 tabular-nums">
                      {formatDeadlineLabel(scheme.closingDate)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-blue-700">How It Works</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Four structured steps from onboarding to document reuse
            </h2>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-700">01</p>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">
                Complete Student Onboarding
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Enter your personal profile, multiple education records, state domicile,
                and eligibility details once.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-700">02</p>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">
                Store Certificates Privately
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Upload Aadhaar, income, caste, marks, and bank proofs to your private
                9-category Document Vault.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-700">03</p>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">
                Reuse Valid Records
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Open any scholarship or scheme detail page to see which vault documents are
                ready to reuse vs. expired or missing.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <p className="font-mono text-xs font-semibold text-blue-700">04</p>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">
                Track Verified Portals
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Bookmark priority opportunities in Firestore and jump straight to official
                government application portals.
              </p>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section className="border-t border-slate-200 bg-blue-50/40">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold text-blue-700">Platform Capabilities</p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Built to replace guesswork and repeated document uploads
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  CommunityConnect connects Firebase Authentication, structured Firestore
                  profiles, and private Storage vaults into one calm blue-and-white workspace.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button onClick={() => onNavigate('/about')}>Learn About Our Mission</Button>
                  <Button variant="secondary" onClick={() => onNavigate('/admin')}>
                    View Admin Console
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <Award className="h-5 w-5 text-blue-700" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                    Unified Scholarship Directory
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Search across merit, means-cum-merit, and STEM grants with clear income
                    caps, states, and percentage cutoffs.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <Landmark className="h-5 w-5 text-blue-700" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                    Central &amp; State Scheme Filters
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Filter across 8 scheme categories including Central Government and
                    Karnataka State SSP welfare programs.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <FolderCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                    Smart Document Reuse Lookup
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Automatically checks uploaded vault files for expiry, version, and
                    issuing authority so you never re-upload valid files.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <CalendarClock className="h-5 w-5 text-blue-700" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                    Deadline &amp; Match Dashboard
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">
                    See profile completion, expiring certificates, tracked opportunities, and
                    upcoming cutoffs synced to your account.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 sm:col-span-2">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <ShieldCheck
                        className="mt-0.5 h-5 w-5 shrink-0 text-blue-700"
                        aria-hidden="true"
                      />
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          Role-Enforced Admin Verification Queue
                        </h3>
                        <p className="mt-1 text-sm text-slate-600">
                          Authorized administrators manage official URLs, eligibility rules,
                          publication status, and verification audit history in Firestore.
                        </p>
                      </div>
                    </div>
                    <CheckCircle2
                      className="hidden h-5 w-5 shrink-0 text-emerald-700 sm:block"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
