import { createHmac, timingSafeEqual } from 'node:crypto';

export interface WebhookVerificationResult {
  valid: boolean;
  reason: string;
}

/**
 * Timing-safe string equality check.
 */
export function safeTimingCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a Resend (Svix) webhook signature using HMAC-SHA256.
 * Spec:
 *   Signed payload = `${svixId}.${svixTimestamp}.${rawBody}`
 *   Secret format  = `whsec_<base64>` (falls back to UTF-8 if unprefixed)
 *   Header format  = `v1,<base64_sig> v1,<base64_sig2>`
 */
export function verifyResendSvixSignature(params: {
  rawBody: string;
  svixId: string;
  svixTimestamp: string;
  svixSignature: string;
  webhookSecret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): WebhookVerificationResult {
  const {
    rawBody,
    svixId,
    svixTimestamp,
    svixSignature,
    webhookSecret,
    nowSeconds = Math.floor(Date.now() / 1000),
    toleranceSeconds = 300,
  } = params;

  if (!webhookSecret) {
    return { valid: false, reason: 'RESEND_WEBHOOK_SECRET is not configured.' };
  }
  if (!svixId || !svixTimestamp || !svixSignature) {
    return {
      valid: false,
      reason: 'Missing required Svix signature headers (svix-id, svix-timestamp, svix-signature).',
    };
  }

  const ts = Number(svixTimestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > toleranceSeconds) {
    return {
      valid: false,
      reason: 'Webhook timestamp is outside the allowed replay tolerance window.',
    };
  }

  const secretKey = webhookSecret.startsWith('whsec_')
    ? Buffer.from(webhookSecret.slice('whsec_'.length), 'base64')
    : Buffer.from(webhookSecret, 'utf8');

  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = createHmac('sha256', secretKey)
    .update(signedContent, 'utf8')
    .digest('base64');

  const candidates = svixSignature
    .split(/\s+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const [version, sig] = candidate.split(',', 2);
    if (version === 'v1' && sig && safeTimingCompare(sig, expectedSig)) {
      return { valid: true, reason: '' };
    }
  }

  return { valid: false, reason: 'Resend Svix HMAC-SHA256 signature mismatch.' };
}

/**
 * Generates a valid Resend Svix signature header for unit tests and verification scripts.
 */
export function signResendSvixPayload(params: {
  rawBody: string;
  svixId: string;
  svixTimestamp: string;
  webhookSecret: string;
}): string {
  const secretKey = params.webhookSecret.startsWith('whsec_')
    ? Buffer.from(params.webhookSecret.slice('whsec_'.length), 'base64')
    : Buffer.from(params.webhookSecret, 'utf8');
  const signedContent = `${params.svixId}.${params.svixTimestamp}.${params.rawBody}`;
  const digest = createHmac('sha256', secretKey)
    .update(signedContent, 'utf8')
    .digest('base64');
  return `v1,${digest}`;
}

/**
 * Verifies MSG91 delivery webhook via HMAC-SHA256 signature header (`x-msg91-signature`)
 * or constant-time bearer/secret token match (`x-msg91-token`).
 */
export function verifyMsg91WebhookSignature(params: {
  rawBody: string;
  signatureHeader: string;
  tokenHeader?: string;
  webhookSecret: string;
}): WebhookVerificationResult {
  const { rawBody, signatureHeader, tokenHeader = '', webhookSecret } = params;
  if (!webhookSecret) {
    return { valid: false, reason: 'MSG91_WEBHOOK_SECRET is not configured.' };
  }

  if (signatureHeader) {
    const normalizedSig = signatureHeader.replace(/^sha256=/i, '').trim();
    const expectedHex = createHmac('sha256', webhookSecret)
      .update(rawBody, 'utf8')
      .digest('hex');
    if (safeTimingCompare(normalizedSig.toLowerCase(), expectedHex.toLowerCase())) {
      return { valid: true, reason: '' };
    }
    return { valid: false, reason: 'MSG91 HMAC-SHA256 signature mismatch.' };
  }

  if (tokenHeader && safeTimingCompare(tokenHeader.trim(), webhookSecret)) {
    return { valid: true, reason: '' };
  }

  return {
    valid: false,
    reason: 'Missing valid MSG91 webhook signature or verification token.',
  };
}
