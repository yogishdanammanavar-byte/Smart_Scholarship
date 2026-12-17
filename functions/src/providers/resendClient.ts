export interface ResendSendRequest {
  apiKey: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  text: string;
  html: string;
  category: string;
}

export interface ProviderSendOutcome {
  status: 'sent_to_provider' | 'failed' | 'skipped_unconfigured';
  provider: 'resend' | 'msg91' | 'none';
  providerMessageId: string;
  summary: string;
  httpStatus?: number;
}

export async function sendEmailViaResend(
  params: ResendSendRequest
): Promise<ProviderSendOutcome> {
  const apiKey = params.apiKey.trim();
  const fromEmail = params.fromEmail.trim();

  if (!apiKey) {
    return {
      status: 'skipped_unconfigured',
      provider: 'none',
      providerMessageId: '',
      summary:
        'RESEND_API_KEY is not configured in backend secrets. Email not sent.',
    };
  }
  if (!fromEmail) {
    return {
      status: 'skipped_unconfigured',
      provider: 'none',
      providerMessageId: '',
      summary:
        'RESEND_FROM_EMAIL is not configured in backend secrets. Email not sent.',
    };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.toEmail.trim()],
        subject: params.subject,
        text: params.text,
        html: params.html,
        tags: [{ name: 'category', value: params.category }],
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!response.ok || !payload.id) {
      return {
        status: 'failed',
        provider: 'resend',
        providerMessageId: '',
        httpStatus: response.status,
        summary: `Resend rejected email (HTTP ${response.status}): ${payload.message || payload.name || 'Unknown error'}`,
      };
    }

    return {
      status: 'sent_to_provider',
      provider: 'resend',
      providerMessageId: payload.id,
      httpStatus: response.status,
      summary: `Accepted by Resend API (message id: ${payload.id}). Awaiting webhook delivery confirmation.`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      summary: `Resend request failed: ${reason}`,
    };
  }
}
