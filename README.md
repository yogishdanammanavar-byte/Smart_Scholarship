# CommunityConnect — Smart Scholarship & Government Scheme Tracker

**Batch 2 Complete: Phase 5 (Smart Eligibility & Document Matching), Phase 6 (Smart Recommendation & Official Discovery), and Phase 7 (Save & Track, Application Management & IST Deadline Calendar)** — building on Phases 1–4.

CommunityConnect helps students maintain a single verified profile and private Document Vault, evaluate deterministic eligibility against scholarships and government schemes, receive transparent recommendations without fabricated results, and manage applications end-to-end with an Asia/Kolkata (IST) deadline calendar.

---

## Implemented Architecture (Phases 1–7)

### Batch 1 (Phases 1–4)
- **Firebase Auth & 6-Step Onboarding** (`/login`, `/register`, `/onboarding`, `/profile`) backed by `/studentProfiles/{uid}`.
- **Private Document Vault & Reuse** (`/vault`) organized across 9 categories in Firebase Storage (`/student-documents/{uid}/{documentId}/{fileName}`) with 8 explicit statuses (uploads default to `Needs Verification` / `Uploaded` and are never auto-verified).
- **Scholarship & Government Scheme Finders** (`/scholarships`, `/schemes`, `/opportunity`, `/admin`) with multi-filter search, official portal links, and admin verification workflows.

### Batch 2 (Phases 5–7)
- **Phase 5 — Deterministic Eligibility & Document Matching (`/eligibility`, `src/utils/eligibilityEngine.ts`)**:
  - Uses saved Firestore profile and Document Vault without re-asking stored details or assuming missing criteria.
  - Evaluates age (`minAge`/`maxAge`), education level, course stream, academic year/semester, minimum marks, maximum family income, category/minority overlap, state, district, institution restrictions, mandatory/optional/alternative conditions, and issuing authority requirements.
  - Produces `LIKELY ELIGIBLE`, `NOT ELIGIBLE`, or `MORE INFORMATION REQUIRED` with matched/failed/missing breakdowns, preliminary disclaimer (never guarantees approval), and per-document Vault status + view/upload actions.
- **Phase 6 — Backend Recommendation Engine & Official Discovery (`server.ts`, `/admin`)**:
  - Express backend (`server.ts`) exposes `POST /api/matching/evaluate`, `GET /api/discovery/sources`, and SSRF-allowlisted `POST /api/discovery/check-source` (restricting probes strictly to official portals: NSP, Karnataka SSP, Seva Sindhu, India.gov.in, AICTE).
  - Classifies opportunities into `STRONG POTENTIAL MATCH`, `POSSIBLE MATCH – MORE INFORMATION REQUIRED`, and `NOT MATCHING CURRENT PROFILE` (confirmed ineligible opportunities are never positively recommended).
  - Supports recommendation dismissal while preserving historical records, notification-readiness metadata (`dedupeKey`, `notificationEventType`), and Admin verification queue (`/discoveredOpportunities`) before any record is published.
- **Phase 7 — Save & Track & IST Deadline Calendar (`/tracked`, `/calendar`, `/dashboard`)**:
  - Prominent `SAVE & TRACK` workflow across Finders, Recommendations, Eligibility Checker, and Opportunity Details with duplicate prevention.
  - Dedicated **My Tracked Opportunities** (`/tracked`) managing 8 application statuses (`Interested`, `Preparing Documents`, `Ready to Apply`, `Applied`, `Under Review`, `Approved`, `Rejected`, `Withdrawn`), timestamped IST history, personal notes, important dates, Vault-linked Preparation Checklists, `Open Official Portal` routing, and audit-preserving soft removal (`trackingState: 'removed'`, `reminderStatus: 'cancelled'`).
  - **Deadline Calendar** (`/calendar`) in `Asia/Kolkata (IST)` with Monthly, Weekly, and List views across openings, closings, 7-day reminders, Vault document expiries, and personal milestones.
  - Admin deadline edits increment `deadlineVersion`, record `deadlineHistory`, and synchronize tracked records (`reminderStatus: 'needs-reschedule'`).

### Phase 8 — Automatic Notification System
- **Notification Centre (`/notifications`, `src/pages/NotificationCentrePage.tsx`)**:
  - Manage channel toggles (`Email Notifications` via Resend, `SMS Notifications` via MSG91), alert categories (`Scholarship Alerts`, `Government Scheme Alerts`, `Deadline Reminders`, `Document Expiry Alerts`), and student consent.
  - Inspect scheduled jobs (`15 / 5 / 1 days` before tracked deadlines; `30 / 15 / 7 days` before Document Vault expiries) and filterable delivery history logs (`notificationLogs`).
  - Never reports or simulates successful delivery without real provider confirmation; unconfigured providers log `skipped_unconfigured` with setup details.
- **Firebase Cloud Functions Gen 2 (`/functions/src/index.ts`)**:
  - `scheduledReminderDispatcher`: Hourly Cloud Scheduler (`Asia/Kolkata`) generating 15/5/1d and 30/15/7d jobs, cancelling obsolete reminders when items are removed/submitted/updated, dispatching due emails/SMS, and handling exponential backoff retries (`5m`, `30m`, `120m`).
  - `onStudentProfileCreated` & `onRecommendationWritten`: Firestore triggers sending deduplicated welcome emails and matching opportunity alerts.
  - `resendWebhook` & `msg91Webhook`: HTTPS endpoints with Svix HMAC-SHA256 and MSG91 HMAC/token signature verification updating `notificationJobs` and `notificationLogs`.
- **Express Backend Endpoints (`server.ts`)**:
  - `GET /api/notifications/provider-status`, `POST /api/notifications/sync-plan`, `POST /api/notifications/dispatch` (Firebase ID-token verified), `POST /api/notifications/webhooks/resend`, and `POST /api/notifications/webhooks/msg91`.

### Phase 9 — Admin Dashboard & Management System (`/admin`)
- **Three-Role RBAC & Firebase Custom Claims**:
  - Distinct roles: `student`, `content_admin` (Content Administrator), and `super_admin` (Super Administrator).
  - Admin assignment/revocation runs exclusively through authorized backend processes (`assignAdminRole` Cloud Function Gen 2 using `firebase-admin/auth` `setCustomUserClaims`, proxied by `POST /api/admin/roles/assign`). Client-side self-promotion is blocked in Firestore rules (`allow write: if false;` on `/admins`).
- **7-Tab Admin Governance Workspace**:
  - **Overview & Reports**: Live 9-KPI summary (students, active students, scholarships, schemes, verified, pending, tracked applications, pending notifications, failed notifications), distribution analytics charts, and CSV exports protected against formula injection.
  - **Scholarships & Schemes**: Separate/combined filters, 7 lifecycle statuses (`Draft`, `Pending Verification`, `Verified`, `Published`, `Suspended`, `Expired`, `Rejected`), deadline versioning (`deadlineVersion`), official URL tracking, confirmation dialogs, and verification/deadline change history modal.
  - **Discovery Queue**: Allowlisted official-source probing & promotion to `/opportunities`.
  - **Students & Roles**: Search students by profile completion and active/suspended status (`/studentAccountStatuses/{uid}`), while enforcing strict privacy isolation on student Vault certificates (`/studentProfiles/{uid}/documents` remains owner-only).
  - **Document Rules**: Manage centralized `/documentRequirements/{requirementId}` policies (accepted aliases, default issuing authority, max validity months) synced live into `documentReuse` and `eligibilityEngine`.
  - **Notifications Monitor & Retries**: Filter pending, accepted, delivered, and failed jobs and trigger backend retries (`POST /api/admin/notifications/retry` / `retryFailedNotification`).
  - **Immutable Audit Logs (`/adminAuditLogs`)**: Append-only change history recording actor UID/role, target, IST timestamp, and action summary.

---

## Firestore Database & Security Architecture

Defined in `/firebase-blueprint.json`, `/firestore.rules` (deployed to `dependable-goal-07c1c`), and `/firestore.indexes.json`:

- `/studentProfiles/{uid}`
- `/studentProfiles/{uid}/documents/{documentId}` (**Owner-only**; private student certificates are blocked from admin access)
- `/studentProfiles/{uid}/eligibilityResults/{opportunityId}`
- `/studentProfiles/{uid}/recommendations/{opportunityId}`
- `/studentProfiles/{uid}/trackedOpportunities/{opportunityId}`
- `/opportunities/{opportunityId}`
- `/discoveredOpportunities/{discoveryId}` (Admin-only discovery verification queue)
- `/admins/{uid}` (Role metadata synced by backend Custom Claims functions; client writes blocked)
- `/studentAccountStatuses/{uid}` (Admin-managed account active/suspended governance status)
- `/documentRequirements/{requirementId}` (Centralized document alias, authority, and validity policies)
- `/adminAuditLogs/{logId}` (Immutable administrator governance audit log)
- `/userNotificationPreferences/{uid}` (Owner-scoped channel, category, and consent preferences)
- `/notificationJobs/{jobId}` (Deduplicated scheduled/retrying/cancelled reminder jobs)
- `/notificationLogs/{logId}` (Owner-readable, client-immutable delivery audit trail)

---

## Notification & Admin Backend Configuration (Backend-Only)

Configure these secrets in `.env` (Express backend) or Google Cloud Secret Manager (`firebase functions:secrets:set ...` for Cloud Functions Gen 2). **Never** expose them in frontend `VITE_*` variables:

- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_WEBHOOK_SECRET`
- `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_TEMPLATE_ID`, `MSG91_WEBHOOK_SECRET`
- `ADMIN_ROLE_FUNCTION_URL`, `ADMIN_RETRY_FUNCTION_URL` (Deployed Gen 2 Cloud Function URLs for `assignAdminRole` / `retryFailedNotification`)

---

## Verification & Testing Commands

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Run Phase 2–9 deterministic unit tests**:
   ```bash
   npx --yes tsx --test src/utils/logic.test.ts
   ```
3. **Lint Firestore security rules**:
   ```bash
   npx eslint firestore.rules
   ```
4. **Type-check & build frontend**:
   ```bash
   npm run lint
   npm run build
   ```
5. **Run full-stack Express + Vite server (port `3000`)**:
   ```bash
   npm run dev
   ```

