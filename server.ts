import 'dotenv/config';
import express from 'express';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import type {
  AdminRole,
  DiscoveredOpportunityRecord,
  DiscoverySource,
  DocumentRequirementConfig,
  NotificationDeliveryStatus,
  NotificationJob,
  NotificationLog,
  NotificationProviderConfigStatus,
  Opportunity,
  RecommendationRecord,
  StudentProfileDoc,
  TrackedOpportunity,
  UserNotificationPreferences,
  VaultDocument,
} from './src/types/index.ts';
import { evaluateEligibility } from './src/utils/eligibilityEngine.ts';
import { generateRecommendationsForStudent } from './src/utils/recommendationEngine.ts';
import { formatIstDateTime, getIstTodayIso } from './src/utils/dateIst.ts';
import {
  buildAdminAuditLogRecord,
  isNotificationJobRetryEligible,
} from './src/utils/adminEngine.ts';
import {
  applyDispatchFailureWithRetry,
  buildMsg91SmsPayload,
  buildNotificationLogFromOutcome,
  buildResendEmailPayload,
  buildStudentNotificationPlan,
  isChannelAllowedForStudent,
} from './src/utils/notificationEngine.ts';
import {
  verifyMsg91WebhookSignature,
  verifyResendSvixSignature,
} from './src/utils/webhookSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'yogishdanammanavar@gmail.com';

let firebaseWebApiKey = process.env.VITE_FIREBASE_API_KEY || '';
let firebaseProjectId = process.env.VITE_FIREBASE_PROJECT_ID || '';
let firebaseDatabaseId = process.env.VITE_FIREBASE_DATABASE_ID || '(default)';
try {
  const cfg = JSON.parse(
    readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
  ) as { apiKey?: string; projectId?: string; firestoreDatabaseId?: string };
  if (!firebaseWebApiKey && cfg.apiKey) firebaseWebApiKey = cfg.apiKey;
  if (!firebaseProjectId && cfg.projectId) firebaseProjectId = cfg.projectId;
  if (cfg.firestoreDatabaseId) firebaseDatabaseId = cfg.firestoreDatabaseId;
} catch {
  // Optional config lookup
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: AdminRole;
}

async function lookupFirestoreAdminDocRole(
  uid: string,
  idToken: string
): Promise<AdminRole | null> {
  if (!firebaseProjectId) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/admins/${encodeURIComponent(uid)}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return null;
    const docData = (await resp.json()) as {
      fields?: {
        role?: { stringValue?: string };
        status?: { stringValue?: string };
      };
    };
    const status = docData.fields?.status?.stringValue || 'active';
    if (status === 'suspended') return 'student';
    const rawRole = docData.fields?.role?.stringValue || 'content_admin';
    if (rawRole === 'super_admin') return 'super_admin';
    if (rawRole === 'content_admin') return 'content_admin';
    return 'student';
  } catch {
    return null;
  }
}

async function verifyFirebaseBearerToken(
  authHeader: string | undefined
): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseWebApiKey) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        customAttributes?: string;
      }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;

    const email = u.email || '';
    const emailVerified = Boolean(u.emailVerified);
    let claims: { role?: string; admin?: boolean } = {};
    if (u.customAttributes) {
      try {
        claims = JSON.parse(u.customAttributes) as { role?: string; admin?: boolean };
      } catch {
        claims = {};
      }
    }

    let role: AdminRole = 'student';
    if (emailVerified && email.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL) {
      role = 'super_admin';
    } else if (emailVerified && claims.role === 'super_admin') {
      role = 'super_admin';
    } else if (emailVerified && (claims.role === 'content_admin' || claims.admin === true)) {
      role = 'content_admin';
    } else if (emailVerified) {
      const firestoreRole = await lookupFirestoreAdminDocRole(u.localId, idToken);
      if (firestoreRole) role = firestoreRole;
    }

    return {
      uid: u.localId,
      email,
      emailVerified,
      role,
    };
  } catch {
    return null;
  }
}

function getProviderConfigStatus(): NotificationProviderConfigStatus {
  const resendConfigured = Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim()
  );
  const msg91Configured = Boolean(
    process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_TEMPLATE_ID?.trim()
  );
  const resendWebhookConfigured = Boolean(process.env.RESEND_WEBHOOK_SECRET?.trim());
  const msg91WebhookConfigured = Boolean(process.env.MSG91_WEBHOOK_SECRET?.trim());

  const setupNotes: string[] = [];
  if (!resendConfigured) {
    setupNotes.push(
      'Resend email delivery is not configured (set RESEND_API_KEY and RESEND_FROM_EMAIL in backend secrets).'
    );
  }
  if (!msg91Configured) {
    setupNotes.push(
      'MSG91 SMS delivery is not configured (set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID in backend secrets).'
    );
  }
  if (!resendWebhookConfigured || !msg91WebhookConfigured) {
    setupNotes.push(
      'Configure RESEND_WEBHOOK_SECRET / MSG91_WEBHOOK_SECRET so delivery confirmations verify cryptographically.'
    );
  }
  if (resendConfigured && msg91Configured) {
    setupNotes.push('Both Resend email and MSG91 SMS providers are configured on backend.');
  }

  return {
    resendConfigured,
    msg91Configured,
    resendWebhookConfigured,
    msg91WebhookConfigured,
    checkedAtIst: formatIstDateTime(),
    setupNotes,
  };
}

const OFFICIAL_DISCOVERY_SOURCES: DiscoverySource[] = [
  {
    sourceId: 'src-nsp',
    sourceName: 'National Scholarship Portal (NSP)',
    sourceType: 'National Portal',
    officialUrl: 'https://scholarships.gov.in',
    region: 'All India',
    checkMethod: 'Official portal status & scheme notice verification',
  },
  {
    sourceId: 'src-karnataka-ssp',
    sourceName: 'Karnataka State Scholarship Portal (SSP)',
    sourceType: 'State Portal',
    officialUrl: 'https://ssp.postmatric.karnataka.gov.in',
    region: 'Karnataka',
    checkMethod: 'State higher education & welfare department notice check',
  },
  {
    sourceId: 'src-seva-sindhu',
    sourceName: 'Seva Sindhu Guarantee & Citizen Portal',
    sourceType: 'State Portal',
    officialUrl: 'https://sevasindhuservices.karnataka.gov.in',
    region: 'Karnataka',
    checkMethod: 'Official Karnataka citizen scheme portal check',
  },
  {
    sourceId: 'src-india-gov',
    sourceName: 'National Portal of India — Schemes Directory',
    sourceType: 'Department Portal',
    officialUrl: 'https://www.india.gov.in',
    region: 'All India',
    checkMethod: 'Central ministry public directory check',
  },
  {
    sourceId: 'src-aicte',
    sourceName: 'AICTE Pragati & Saksham Scholarship Portal',
    sourceType: 'Regulatory Portal',
    officialUrl: 'https://www.aicte-india.org',
    region: 'All India',
    checkMethod: 'AICTE official technical education circular check',
  },
];

const ALLOWLISTED_HOSTNAMES = new Set([
  'scholarships.gov.in',
  'ssp.postmatric.karnataka.gov.in',
  'sevasindhuservices.karnataka.gov.in',
  'www.india.gov.in',
  'services.india.gov.in',
  'www.aicte-india.org',
]);

async function checkOfficialPortalReachability(
  targetUrl: string
): Promise<{ reachable: boolean; httpStatus: number | null; note: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(targetUrl, {
      method: 'HEAD',
      redirect: 'manual',
      signal: controller.signal,
    });
    return {
      reachable: res.status >= 200 && res.status < 400,
      httpStatus: res.status,
      note: `Official host responded with HTTP ${res.status}. Ready for human verification.`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Connection timeout';
    return {
      reachable: false,
      httpStatus: null,
      note: `Live network check did not complete (${reason}). Admin must verify URL manually before publishing.`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

type RawBodyRequest = express.Request & { rawBody?: string };

async function startServer() {
  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf.toString('utf8');
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'communityconnect-backend',
      timezone: 'Asia/Kolkata',
      timestampIst: formatIstDateTime(),
      todayIst: getIstTodayIso(),
    });
  });

  app.post('/api/matching/evaluate', (req, res) => {
    const body = req.body as {
      profile?: StudentProfileDoc;
      opportunities?: Opportunity[];
      documents?: VaultDocument[];
      documentRequirements?: DocumentRequirementConfig[];
      existingRecommendations?: Array<{ opportunityId: string; dismissed: boolean }>;
      tracked?: TrackedOpportunity[];
    };

    if (!body?.profile || !Array.isArray(body.opportunities)) {
      res.status(400).json({
        error: 'Student profile and published opportunities array are required.',
      });
      return;
    }

    const profile = body.profile;
    const opportunities = body.opportunities.slice(0, 150);
    const documents = Array.isArray(body.documents) ? body.documents.slice(0, 100) : [];
    const documentRequirements = Array.isArray(body.documentRequirements)
      ? body.documentRequirements.slice(0, 60)
      : [];
    const tracked = Array.isArray(body.tracked) ? body.tracked.slice(0, 100) : [];
    const existingRecs = Array.isArray(body.existingRecommendations)
      ? body.existingRecommendations.map((r) => ({
          opportunityId: r.opportunityId,
          dismissed: Boolean(r.dismissed),
        }))
      : [];

    const todayIst = getIstTodayIso();
    const eligibilityResults = opportunities
      .filter((o) => o.publicationStatus === 'published')
      .map((opp) =>
        evaluateEligibility(profile, opp, documents, todayIst, documentRequirements)
      );

    const recommendations = generateRecommendationsForStudent(
      profile,
      opportunities,
      documents,
      existingRecs as never,
      tracked,
      'backend-matcher',
      todayIst,
      documentRequirements
    );

    res.json({
      todayIst,
      generatedAtIst: formatIstDateTime(),
      eligibilityResults,
      recommendations,
    });
  });

  app.get('/api/discovery/sources', (_req, res) => {
    res.json({
      sources: OFFICIAL_DISCOVERY_SOURCES,
      policy:
        'Official portal allowlist only. Discovered records remain Unverified Discovery until reviewed and approved by an Admin.',
    });
  });

  app.post('/api/discovery/check-source', async (req, res) => {
    const body = req.body as {
      sourceId?: string;
      opportunityName?: string;
      officialUrl?: string;
      opportunityType?: 'scholarship' | 'scheme';
      confirmedDeadline?: string;
      notes?: string;
    };

    const rawUrl = (body.officialUrl || '').trim();
    const name = (body.opportunityName || '').trim();

    if (!name || name.length < 3) {
      res.status(400).json({ error: 'Candidate opportunity name must be at least 3 characters.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Please provide a valid HTTPS official portal URL.' });
      return;
    }

    if (parsed.protocol !== 'https:' || !ALLOWLISTED_HOSTNAMES.has(parsed.hostname)) {
      res.status(400).json({
        error:
          'URL host is outside the approved official portal allowlist (NSP, Karnataka SSP, Seva Sindhu, India.gov.in, AICTE).',
      });
      return;
    }

    const matchedSource =
      OFFICIAL_DISCOVERY_SOURCES.find((s) => {
        try {
          return new URL(s.officialUrl).hostname === parsed.hostname;
        } catch {
          return false;
        }
      }) ?? OFFICIAL_DISCOVERY_SOURCES[0];

    const reachability = await checkOfficialPortalReachability(parsed.toString());
    const todayIst = getIstTodayIso();
    const discoveryId = `disc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const candidate: DiscoveredOpportunityRecord = {
      discoveryId,
      opportunityName: name.slice(0, 200),
      officialUrl: parsed.toString().slice(0, 300),
      sourceName: matchedSource.sourceName,
      sourceType: matchedSource.sourceType,
      discoveryDate: todayIst,
      lastCheckedDate: todayIst,
      verificationStatus: 'Unverified Discovery',
      confirmedDeadline: (body.confirmedDeadline || 'Pending Official Confirmation').slice(0, 30),
      opportunityType: body.opportunityType === 'scheme' ? 'scheme' : 'scholarship',
      notes: `${reachability.note}${body.notes ? ` · ${body.notes.trim()}` : ''}`.slice(0, 500),
    };

    res.json({
      reachability,
      candidate,
    });
  });

  // ── Phase 8: Automatic Notification System Backend Endpoints ─────────────

  /**
   * Returns boolean configuration status for Resend & MSG91 (never exposes API keys).
   */
  app.get('/api/notifications/provider-status', (_req, res) => {
    res.json(getProviderConfigStatus());
  });

  /**
   * Authenticated backend scheduler plan computation (15/5/1d deadlines, 30/15/7d doc expiries,
   * recommendation alerts, dedupeKeys, and obsolete job cancellations).
   */
  app.post('/api/notifications/sync-plan', async (req, res) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Valid Firebase authentication token required.' });
      return;
    }

    const body = req.body as {
      profile?: StudentProfileDoc;
      preferences?: UserNotificationPreferences;
      tracked?: TrackedOpportunity[];
      documents?: VaultDocument[];
      recommendations?: RecommendationRecord[];
      existingJobs?: NotificationJob[];
    };

    if (!body?.profile || !body?.preferences) {
      res.status(400).json({ error: 'Student profile and notification preferences are required.' });
      return;
    }

    if (body.preferences.uid && body.preferences.uid !== verifiedUser.uid) {
      res.status(403).json({ error: 'Cannot generate notification plan for another user.' });
      return;
    }

    const plan = buildStudentNotificationPlan({
      uid: verifiedUser.uid,
      profile: body.profile,
      preferences: { ...body.preferences, uid: verifiedUser.uid },
      tracked: Array.isArray(body.tracked) ? body.tracked.slice(0, 100) : [],
      documents: Array.isArray(body.documents) ? body.documents.slice(0, 100) : [],
      recommendations: Array.isArray(body.recommendations)
        ? body.recommendations.slice(0, 120)
        : [],
      existingJobs: Array.isArray(body.existingJobs) ? body.existingJobs.slice(0, 300) : [],
    });

    res.json({
      ...plan,
      generatedAtIst: formatIstDateTime(),
      todayIst: getIstTodayIso(),
    });
  });

  async function executeRealProviderDispatch(params: {
    job: NotificationJob;
    studentName: string;
  }): Promise<{ job: NotificationJob; log: NotificationLog }> {
    const { job, studentName } = params;
    let provider: 'resend' | 'msg91' | 'none' = 'none';
    let deliveryStatus: NotificationDeliveryStatus = 'skipped_unconfigured';
    let providerMessageId = '';
    let summary = '';

    if (job.channel === 'email') {
      const apiKey = (process.env.RESEND_API_KEY || '').trim();
      const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();

      if (!apiKey || !fromEmail) {
        deliveryStatus = 'skipped_unconfigured';
        summary =
          'RESEND_API_KEY and RESEND_FROM_EMAIL are not configured on backend. Email delivery was skipped (not simulated).';
      } else {
        provider = 'resend';
        const appUrl = (process.env.APP_URL || '').trim();
        const emailPayload = buildResendEmailPayload({
          fromEmail,
          toEmail: job.recipient,
          subject: job.subject,
          studentName,
          category: job.category,
          headline: job.subject,
          bodyLines: [job.bodyPreview],
          actionLabel: appUrl ? 'Open CommunityConnect' : undefined,
          actionUrl: appUrl ? `${appUrl.replace(/\/+$/, '')}/notifications` : undefined,
        });

        try {
          const resp = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(emailPayload),
          });
          const data = (await resp.json().catch(() => ({}))) as {
            id?: string;
            message?: string;
            name?: string;
          };
          if (!resp.ok || !data.id) {
            deliveryStatus = 'failed';
            summary = `Resend API error (HTTP ${resp.status}): ${data.message || data.name || 'Rejected'}`;
          } else {
            deliveryStatus = 'sent_to_provider';
            providerMessageId = data.id;
            summary = `Accepted by Resend (id: ${data.id}). Delivery confirmation awaits webhook.`;
          }
        } catch (err) {
          deliveryStatus = 'failed';
          summary = `Resend network error: ${err instanceof Error ? err.message : 'Request failed'}`;
        }
      }
    } else {
      const authKey = (process.env.MSG91_AUTH_KEY || '').trim();
      const templateId = (process.env.MSG91_TEMPLATE_ID || '').trim();
      const senderId = (process.env.MSG91_SENDER_ID || '').trim();

      if (!authKey || !templateId) {
        deliveryStatus = 'skipped_unconfigured';
        summary =
          'MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are not configured on backend. SMS delivery was skipped (not simulated).';
      } else {
        provider = 'msg91';
        const smsPayload = buildMsg91SmsPayload({
          templateId,
          senderId,
          mobile: job.recipient,
          studentName,
          category: job.category,
          title: job.templateParams?.title || job.subject,
          dueDate: job.templateParams?.dueDate || job.scheduledForIso,
          summary: job.bodyPreview,
        });

        try {
          const resp = await fetch('https://control.msg91.com/api/v5/flow', {
            method: 'POST',
            headers: {
              authkey: authKey,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(smsPayload),
          });
          const data = (await resp.json().catch(() => ({}))) as {
            type?: string;
            message?: string;
            request_id?: string;
          };
          const requestId = data.request_id || (data.type === 'success' ? data.message || '' : '');
          if (!resp.ok || data.type === 'error' || !requestId) {
            deliveryStatus = 'failed';
            summary = `MSG91 API error (HTTP ${resp.status}): ${data.message || 'Rejected'}`;
          } else {
            deliveryStatus = 'sent_to_provider';
            providerMessageId = requestId;
            summary = `Accepted by MSG91 (request id: ${requestId}). Delivery report awaits webhook.`;
          }
        } catch (err) {
          deliveryStatus = 'failed';
          summary = `MSG91 network error: ${err instanceof Error ? err.message : 'Request failed'}`;
        }
      }
    }

    const updatedJob: NotificationJob =
      deliveryStatus === 'failed'
        ? applyDispatchFailureWithRetry(job, summary)
        : {
            ...job,
            status: deliveryStatus,
            providerMessageId,
            lastError: deliveryStatus === 'skipped_unconfigured' ? summary.slice(0, 300) : '',
            updatedAtIst: formatIstDateTime(),
          };

    const logEntry = buildNotificationLogFromOutcome({
      job: updatedJob,
      deliveryStatus: updatedJob.status,
      provider,
      providerMessageId,
      providerResponseSummary: summary,
      webhookVerified: false,
    });

    return { job: updatedJob, log: logEntry };
  }

  /**
   * Authenticated real dispatch endpoint via Resend (email) or MSG91 (SMS).
   * Strictly checks verification, ownership, consent, and preferences.
   * NEVER reports success without real provider confirmation.
   */
  app.post('/api/notifications/dispatch', async (req, res) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Valid Firebase authentication token required.' });
      return;
    }
    if (!verifiedUser.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before dispatching notifications.' });
      return;
    }

    const body = req.body as {
      job?: NotificationJob;
      preferences?: UserNotificationPreferences;
      profile?: StudentProfileDoc;
    };

    if (!body?.job || !body?.preferences) {
      res.status(400).json({ error: 'Notification job and student preferences are required.' });
      return;
    }

    const job = body.job;
    if (job.ownerUid !== verifiedUser.uid) {
      res.status(403).json({ error: 'Cannot dispatch notification job for another user.' });
      return;
    }

    const prefs: UserNotificationPreferences = {
      ...body.preferences,
      uid: verifiedUser.uid,
    };
    const gate = isChannelAllowedForStudent(
      job.channel,
      job.category,
      prefs,
      job.recipient
    );

    if (!gate.allowed) {
      const updatedJob: NotificationJob = {
        ...job,
        status: 'blocked_by_preference',
        cancelReason: gate.reason,
        updatedAtIst: formatIstDateTime(),
      };
      const logEntry = buildNotificationLogFromOutcome({
        job: updatedJob,
        deliveryStatus: 'blocked_by_preference',
        provider: 'none',
        providerResponseSummary: gate.reason,
      });
      res.json({ job: updatedJob, log: logEntry });
      return;
    }

    const studentName = body.profile?.personal.fullName || 'Student';
    const outcome = await executeRealProviderDispatch({ job, studentName });
    res.json(outcome);
  });

  // ── Phase 9: Admin RBAC Role Assignment & Notification Retry Endpoints ───

  app.post('/api/admin/roles/assign', async (req, res) => {
    const verifiedCaller = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedCaller) {
      res.status(401).json({ error: 'Valid Firebase authentication token required.' });
      return;
    }
    if (!verifiedCaller.emailVerified || verifiedCaller.role !== 'super_admin') {
      res.status(403).json({
        error: 'Only verified Super Administrators are authorized to assign administrator roles.',
      });
      return;
    }

    const body = (req.body || {}) as {
      targetEmail?: string;
      targetUid?: string;
      role?: AdminRole;
    };

    const nextRole = body.role;
    if (nextRole !== 'student' && nextRole !== 'content_admin' && nextRole !== 'super_admin') {
      res.status(400).json({ error: 'Role must be student, content_admin, or super_admin.' });
      return;
    }

    const targetEmail = (body.targetEmail || '').trim().toLowerCase();
    const targetUid = (body.targetUid || '').trim();
    if (!targetEmail && !targetUid) {
      res.status(400).json({ error: 'Provide either targetEmail or targetUid.' });
      return;
    }

    if (
      targetEmail === BOOTSTRAP_SUPER_ADMIN_EMAIL &&
      nextRole !== 'super_admin'
    ) {
      res.status(400).json({
        error: 'Primary bootstrap Super Administrator privileges cannot be downgraded.',
      });
      return;
    }

    const cloudFnUrl = (process.env.ADMIN_ROLE_FUNCTION_URL || '').trim();
    if (cloudFnUrl) {
      try {
        const fnResp = await fetch(cloudFnUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: req.headers.authorization || '',
          },
          body: JSON.stringify({ targetEmail, targetUid, role: nextRole }),
        });
        const fnData = await fnResp.json().catch(() => ({}));
        res.status(fnResp.status).json(fnData);
        return;
      } catch (err) {
        res.status(502).json({
          error: `Deployed Cloud Function assignAdminRole unreachable: ${err instanceof Error ? err.message : 'Network error'}.`,
        });
        return;
      }
    }

    res.status(503).json({
      error:
        'Firebase Auth custom claims require Firebase Admin SDK deployment. Deploy functions/src/index.ts (assignAdminRole) and set ADMIN_ROLE_FUNCTION_URL on the backend—client role escalation is strictly disabled.',
      requiresBackendDeployment: true,
    });
  });

  app.post('/api/admin/notifications/retry', async (req, res) => {
    const verifiedCaller = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedCaller) {
      res.status(401).json({ error: 'Valid Firebase authentication token required.' });
      return;
    }
    if (
      !verifiedCaller.emailVerified ||
      (verifiedCaller.role !== 'content_admin' && verifiedCaller.role !== 'super_admin')
    ) {
      res.status(403).json({
        error: 'Verified Content Administrator or Super Administrator access is required to retry notifications.',
      });
      return;
    }

    const body = (req.body || {}) as {
      job?: NotificationJob;
    };
    if (!body?.job || !body.job.jobId || !body.job.ownerUid) {
      res.status(400).json({ error: 'A valid NotificationJob payload is required.' });
      return;
    }

    const job = body.job;
    if (!isNotificationJobRetryEligible(job)) {
      res.status(400).json({
        error: `Notification job "${job.jobId}" in status "${job.status}" (${job.attemptCount}/${job.maxAttempts} attempts) is not eligible for retry.`,
      });
      return;
    }

    const retryFnUrl = (process.env.ADMIN_RETRY_FUNCTION_URL || '').trim();
    if (retryFnUrl) {
      try {
        const fnResp = await fetch(retryFnUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: req.headers.authorization || '',
          },
          body: JSON.stringify({ jobId: job.jobId }),
        });
        if (fnResp.ok) {
          const fnData = await fnResp.json().catch(() => ({}));
          res.status(200).json(fnData);
          return;
        }
      } catch {
        // Fall through to local backend secret dispatch check if proxy unavailable
      }
    }

    const studentName = job.templateParams?.studentName || 'Student';
    const outcome = await executeRealProviderDispatch({ job, studentName });
    const auditLog = buildAdminAuditLogRecord({
      actorUid: verifiedCaller.uid,
      actorEmail: verifiedCaller.email,
      actorRole: verifiedCaller.role,
      action: 'notification_retried',
      targetType: 'notification',
      targetId: job.jobId,
      targetLabel: job.subject || job.jobId,
      summary: `Administrator retried ${job.channel} notification (${job.status} -> ${outcome.job.status}).`,
    });

    res.json({
      ...outcome,
      auditLog,
    });
  });

  /**
   * Resend Svix webhook receiver with HMAC-SHA256 cryptographic signature verification.
   */
  app.post('/api/notifications/webhooks/resend', (req, res) => {
    const rawReq = req as RawBodyRequest;
    const rawBody = rawReq.rawBody ?? JSON.stringify(req.body || {});
    const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || '').trim();

    const verification = verifyResendSvixSignature({
      rawBody,
      svixId: String(req.headers['svix-id'] || ''),
      svixTimestamp: String(req.headers['svix-timestamp'] || ''),
      svixSignature: String(req.headers['svix-signature'] || ''),
      webhookSecret,
    });

    if (!verification.valid) {
      res.status(401).json({ ok: false, error: verification.reason });
      return;
    }

    const event = (req.body || {}) as {
      type?: string;
      data?: { email_id?: string };
    };
    const eventType = event.type || '';
    const providerMessageId = event.data?.email_id || '';
    const mappedStatus: NotificationDeliveryStatus | null =
      eventType === 'email.delivered'
        ? 'delivered'
        : eventType === 'email.bounced' || eventType === 'email.complained'
          ? 'bounced'
          : eventType === 'email.delivery_delayed'
            ? 'retrying'
            : null;

    res.json({
      ok: true,
      verified: true,
      eventType,
      providerMessageId,
      mappedStatus,
      receivedAtIst: formatIstDateTime(),
    });
  });

  /**
   * MSG91 delivery report webhook receiver with HMAC-SHA256 / secret token verification.
   */
  app.post('/api/notifications/webhooks/msg91', (req, res) => {
    const rawReq = req as RawBodyRequest;
    const rawBody = rawReq.rawBody ?? JSON.stringify(req.body || {});
    const webhookSecret = (process.env.MSG91_WEBHOOK_SECRET || '').trim();

    const verification = verifyMsg91WebhookSignature({
      rawBody,
      signatureHeader: String(req.headers['x-msg91-signature'] || ''),
      tokenHeader: String(req.headers['x-msg91-token'] || ''),
      webhookSecret,
    });

    if (!verification.valid) {
      res.status(401).json({ ok: false, error: verification.reason });
      return;
    }

    const payload = (req.body || {}) as {
      request_id?: string;
      status?: string;
    };
    const rawStatus = (payload.status || '').toUpperCase();
    const mappedStatus: NotificationDeliveryStatus | null =
      rawStatus === 'DELIVERED' || rawStatus === 'DELIVRD'
        ? 'delivered'
        : rawStatus === 'FAILED' || rawStatus === 'UNDELIV'
          ? 'failed'
          : null;

    res.json({
      ok: true,
      verified: true,
      requestId: payload.request_id || '',
      mappedStatus,
      receivedAtIst: formatIstDateTime(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CommunityConnect server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CommunityConnect server:', err);
  process.exit(1);
});
