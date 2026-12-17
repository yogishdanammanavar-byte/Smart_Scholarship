import type { ProviderSendOutcome } from './resendClient.js';

export interface Msg91SendRequest {
  authKey: string;
  templateId: string;
  senderId?: string;
  mobile: string;
  studentName: string;
  category: string;
  title: string;
  dueDate: string;
  summary: string;
}

function normalizeE164(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export async function sendSmsViaMsg91(
  params: Msg91SendRequest
): Promise<ProviderSendOutcome> {
  const authKey = params.authKey.trim();
  const templateId = params.templateId.trim();

  if (!authKey || !templateId) {
    return {
      status: 'skipped_unconfigured',
      provider: 'none',
      providerMessageId: '',
      summary:
        'MSG91_AUTH_KEY or MSG91_TEMPLATE_ID is not configured in backend secrets. SMS not sent.',
    };
  }

  const normalizedMobile = normalizeE164(params.mobile);
  if (normalizedMobile.length < 10) {
    return {
      status: 'failed',
      provider: 'msg91',
      providerMessageId: '',
      summary: 'Valid student mobile number unavailable for MSG91 SMS dispatch.',
    };
  }

  try {
    const response = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: {
        authkey: authKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        template_id: templateId,
        ...(params.senderId ? { sender: params.senderId.trim() } : {}),
        short_url: '0',
        recipients: [
          {
            mobiles: normalizedMobile,
            student_name: (params.studentName || 'Student').slice(0, 40),
            category: params.category,
            title: params.title.slice(0, 60),
            due_date: params.dueDate.slice(0, 24),
            message: params.summary.slice(0, 140),
          },
        ],
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      type?: string;
      message?: string;
      request_id?: string;
    };

    const requestId = payload.request_id || (payload.type === 'success' ? payload.message || '' : '');
    if (!response.ok || payload.type === 'error' || !requestId) {
      return {
        status: 'failed',
        provider: 'msg91',
        providerMessageId: '',
        httpStatus: response.status,
        summary: `MSG91 rejected SMS (HTTP ${response.status}): ${payload.message || 'Unknown error'}`,
      };
    }

    return {
      status: 'sent_to_provider',
      provider: 'msg91',
      providerMessageId: requestId,
      httpStatus: response.status,
      summary: `Accepted by MSG91 Flow API (request id: ${requestId}). Awaiting delivery report webhook.`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      status: 'failed',
      provider: 'msg91',
      providerMessageId: '',
      summary: `MSG91 request failed: ${reason}`,
    };
  }
}
