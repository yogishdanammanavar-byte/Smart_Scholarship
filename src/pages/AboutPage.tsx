import { useState } from 'react';
import { ArrowRight, Compass, Eye, GraduationCap, Target } from 'lucide-react';
import type { AppRoute } from '../types';
import { PublicNavbar } from '../components/layout/PublicNavbar';
import { PublicFooter } from '../components/layout/PublicFooter';
import { Button } from '../components/ui/Button';
import { PhaseNotice } from '../components/ui/StateDisplay';

interface AboutPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function AboutPage({ onNavigate }: AboutPageProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <PublicNavbar currentRoute="/about" onNavigate={onNavigate} />

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="grid items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-semibold text-blue-700">About CommunityConnect</p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] sm:text-4xl">
              Closing the information gap between students and public financial aid.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Every academic year, thousands of eligible students miss scholarships and
              government welfare schemes—not because they lack merit, but because rules
              are fragmented across dozens of ministry websites, PDF circulars, and
              overlapping deadlines.
            </p>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              CommunityConnect brings those opportunities into one structured, plain-language
              tracker so students and college counselors can verify eligibility early and
              prepare documents before portals close.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button onClick={() => onNavigate('/scholarships')}>
                Browse Scholarships
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button variant="secondary" onClick={() => onNavigate('/dashboard')}>
                Inspect Student Dashboard
              </Button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-200 bg-blue-50">
              {!imgError ? (
                <img
                  src="/src/assets/images/about_community_hub_1797500019968.jpg"
                  alt="Students visiting an academic advising and public scholarship resource hub"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
                  <GraduationCap className="h-10 w-10 text-blue-700" aria-hidden="true" />
                  <p className="mt-3 font-display text-base font-semibold text-slate-900">
                    Student Advising &amp; Resource Hub
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mission and Vision */}
        <section className="mt-14 grid gap-6 border-t border-slate-200 pt-12 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Target className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
              Our Mission
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              To make every national, state, and institutional scholarship transparent and
              actionable for students from every socioeconomic background—by pairing clear
              eligibility rules with proactive document checklists and deadline tracking.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Eye className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
              Our Vision
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              A future where no learner drops out or takes on avoidable debt simply because a
              tuition waiver, hostel stipend, or merit grant went unnoticed until after the
              submission window closed.
            </p>
          </div>
        </section>

        {/* How the Platform Helps Students */}
        <section className="mt-14 border-t border-slate-200 pt-12">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-blue-700">Student Impact</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900">
              How CommunityConnect helps students succeed
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6">
              <Compass className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                Personalized Eligibility Clarity
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Instead of reading 40-page government notifications, students see clear
                income caps, minimum marks, and domicile requirements side by side.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6">
              <GraduationCap className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                Zero Last-Minute Document Scrambling
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                The Document Vault highlights missing or expiring records such as annual
                income or EWS certificates weeks before portals lock.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6">
              <Target className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                Structured Application Tracking
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Students keep a single prioritized shortlist of scholarships and state
                schemes sorted by closing date.
              </p>
            </div>
          </div>
        </section>

        <div className="mt-12">
          <PhaseNotice
            title="Phase 1 Frontend Foundation Scope"
            body="This release delivers the complete blue-and-white user interface, client-side validation, filtering previews, and Firebase-ready module architecture. Live authentication, cloud file uploads, and Firestore database operations will be activated in Phase 2."
          />
        </div>
      </main>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
