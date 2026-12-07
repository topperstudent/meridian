import type { Request } from 'express';
import nodemailer from 'nodemailer';
import QRCode from 'qrcode';
import {
  formatINR,
  maskEmailAddress,
  validateCustomerEmail,
  type ConfirmedBooking,
  type EmailDeliveryInfo,
} from '../src/utils/bookingLogic.ts';

export interface EmailedTicketPayload {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  verifyUrl: string;
  qrPngBuffer: Buffer;
  booking: ConfirmedBooking;
}

export type CustomTicketEmailSender = (
  payload: EmailedTicketPayload
) => Promise<{ ok: boolean; messageId?: string; error?: string }>;

const EMAIL_TIMEOUT_MS = 8_000;
const QR_CID = 'meridian-ticket-qr';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function stripHeaderNewlines(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function normalizeSafeOrigin(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolvePublicOrigin(req?: Pick<Request, 'headers' | 'protocol'>): string {
  const configuredList = (process.env.FRONTEND_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of configuredList) {
    const origin = normalizeSafeOrigin(item);
    if (origin) return origin;
  }

  const prodVercel = normalizeSafeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (prodVercel) return prodVercel;

  const vercelUrl = normalizeSafeOrigin(process.env.VERCEL_URL);
  if (vercelUrl) return vercelUrl;

  if (req) {
    const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
    const rawHost = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
    if (rawHost && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
      const forwardedProto = typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
        : '';
      const proto = forwardedProto === 'http' || forwardedProto === 'https'
        ? forwardedProto
        : req.protocol === 'http'
        ? 'http'
        : 'https';
      return `${proto}://${rawHost}`;
    }
  }

  return 'https://meridian.tickets';
}

export function buildTicketVerifyUrl(booking: ConfirmedBooking, origin: string): string {
  const safeOrigin = normalizeSafeOrigin(origin) ?? 'https://meridian.tickets';
  const code = booking.qrVerificationToken ?? booking.passSignature ?? 'DEMO';
  return `${safeOrigin}/verify/${encodeURIComponent(booking.bookingId)}?code=${encodeURIComponent(code)}`;
}

export function renderTicketEmailText(booking: ConfirmedBooking, verifyUrl: string): string {
  const statusLabel = booking.isDemo || booking.paymentStatus === 'demo'
    ? 'DEMO / TEST SANDBOX PASS'
    : 'CONFIRMED E-TICKET (TEST MODE)';
  const seatList = booking.seats.map((s) => s.id).join(', ');
  const datePart = booking.eventDateLabel ? `${booking.eventDateLabel} · ` : '';

  const lines = [
    `MERIDIAN DIGITAL E-TICKET (${statusLabel})`,
    `Booking ID: ${booking.bookingId}`,
    booking.passSignature ? `Pass Signature: ${booking.passSignature}` : '',
    '',
    `Event: ${booking.eventTitle}`,
    `Venue: ${booking.venueName}${booking.venueAreaTag ? ` (${booking.venueAreaTag})` : ''}`,
    `Showtime: ${datePart}${booking.showtime}`,
    booking.customerName ? `Holder: ${booking.customerName}` : '',
    booking.verifiedPhoneMasked ? `Verified Mobile: ${booking.verifiedPhoneMasked}` : '',
    `Seats (${booking.seats.length}): ${seatList}`,
    '',
    `Tickets Subtotal: ${formatINR(booking.pricing.subtotal)}`,
    `Fee & Tax: ${formatINR(booking.pricing.bookingFee)}`,
    `Total Paid: ${formatINR(booking.pricing.total)}`,
    booking.razorpayPaymentId ? `Payment Ref: ${booking.razorpayPaymentId}` : '',
    '',
    `Verify Gate Pass / Open QR: ${verifyUrl}`,
  ].filter(Boolean);

  return lines.join('\n');
}

export function renderTicketEmailHtml(
  booking: ConfirmedBooking,
  verifyUrl: string,
  qrImgSrc = `cid:${QR_CID}`
): string {
  const safeQrSrc = qrImgSrc.startsWith('cid:') || qrImgSrc.startsWith('data:image/png;base64,')
    ? qrImgSrc
    : `cid:${QR_CID}`;
  const safeVerifyUrl = escapeHtml(verifyUrl);
  const isDemo = Boolean(booking.isDemo || booking.paymentStatus === 'demo');
  const statusLabel = isDemo ? 'DEMO PASS · TEST SANDBOX' : 'CONFIRMED · PAID (TEST MODE)';
  const statusBg = isDemo ? '#fffbeb' : '#ecfdf5';
  const statusBorder = isDemo ? '#fde68a' : '#a7f3d0';
  const statusColor = isDemo ? '#b45309' : '#047857';

  const seatChips = booking.seats
    .map(
      (s) =>
        `<span style="display:inline-block;background:#0e1526;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700;font-size:13px;padding:6px 10px;border-radius:8px;margin:4px 6px 0 0;">${escapeHtml(s.id)}</span>`
    )
    .join('');

  const dateText = booking.eventDateLabel ? `${escapeHtml(booking.eventDateLabel)} · ` : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Meridian E-Ticket ${escapeHtml(booking.bookingId)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;">
    <tr>
      <td style="background-color:#0e1526;padding:22px 24px;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#f59e0b;">
          Meridian Digital E-Ticket
        </div>
        <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;color:#ffffff;">
          ${escapeHtml(booking.eventTitle)}
        </h1>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#cbd5e1;">
          ${escapeHtml(booking.bookingId)}${booking.passSignature ? ` · REF ${escapeHtml(booking.passSignature)}` : ''}
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 24px;">
        <div style="background:${statusBg};border:1px solid ${statusBorder};color:${statusColor};border-radius:12px;padding:11px 14px;font-size:13px;font-weight:700;">
          ${escapeHtml(statusLabel)}
        </div>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <tr>
            <td style="padding:14px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;">Venue</div>
              <div style="margin-top:3px;font-size:14px;font-weight:700;color:#0f172a;">
                ${escapeHtml(booking.venueName)}${booking.venueAreaTag ? ` · ${escapeHtml(booking.venueAreaTag)}` : ''}
              </div>

              <div style="margin-top:12px;font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;">Date &amp; Showtime</div>
              <div style="margin-top:3px;font-size:14px;font-weight:700;color:#be123c;">
                ${dateText}${escapeHtml(booking.showtime)}
              </div>

              ${
                booking.customerName || booking.verifiedPhoneMasked
                  ? `<div style="margin-top:12px;font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;">Pass Holder</div>
                     <div style="margin-top:3px;font-size:13px;font-weight:600;color:#0f172a;">
                       ${booking.customerName ? escapeHtml(booking.customerName) : ''}${
                       booking.customerName && booking.verifiedPhoneMasked ? ' · ' : ''
                     }${booking.verifiedPhoneMasked ? escapeHtml(booking.verifiedPhoneMasked) : ''}
                     </div>`
                  : ''
              }
            </td>
          </tr>
        </table>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px;border-top:1px dashed #cbd5e1;padding-top:16px;">
          <tr>
            <td style="vertical-align:top;padding-right:16px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;">
                Reserved Seats (${booking.seats.length})
              </div>
              <div style="margin-top:4px;">${seatChips}</div>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:14px;font-size:12px;color:#475569;">
                <tr>
                  <td style="padding:2px 0;">Tickets</td>
                  <td align="right" style="font-family:ui-monospace,monospace;color:#0f172a;">${escapeHtml(formatINR(booking.pricing.subtotal))}</td>
                </tr>
                <tr>
                  <td style="padding:2px 0;">Fee &amp; Tax</td>
                  <td align="right" style="font-family:ui-monospace,monospace;color:#0f172a;">${escapeHtml(formatINR(booking.pricing.bookingFee))}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0 0;font-size:14px;font-weight:700;color:#0f172a;">Total</td>
                  <td align="right" style="padding:6px 0 0;font-size:14px;font-weight:700;font-family:ui-monospace,monospace;color:#047857;">${escapeHtml(formatINR(booking.pricing.total))}</td>
                </tr>
              </table>
              ${
                booking.razorpayPaymentId
                  ? `<div style="margin-top:8px;font-size:11px;font-family:ui-monospace,monospace;color:#64748b;">Payment Ref: ${escapeHtml(booking.razorpayPaymentId)}</div>`
                  : ''
              }
            </td>
            <td width="132" align="center" style="vertical-align:top;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:8px;">
              <img src="${safeQrSrc}" alt="QR pass for ${escapeHtml(booking.bookingId)}" width="116" height="116" style="display:block;border:0;" />
              <div style="margin-top:4px;font-size:10px;color:#64748b;font-family:ui-monospace,monospace;">SCAN AT GATE</div>
            </td>
          </tr>
        </table>

        <div style="margin-top:20px;text-align:center;">
          <a href="${safeVerifyUrl}" style="display:inline-block;background-color:#0e1526;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:12px 20px;border-radius:10px;">
            Open Verified Gate Pass
          </a>
        </div>

        <p style="margin:16px 0 0;font-size:11px;line-height:1.5;color:#64748b;">
          The entry QR contains only your opaque ticket ID and verification signature. Keep this pass handy at the venue gate.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export class TicketEmailService {
  private readonly customSender?: CustomTicketEmailSender;
  private readonly nowFn: () => number;

  constructor(options: { emailSender?: CustomTicketEmailSender; nowFn?: () => number } = {}) {
    this.customSender = options.emailSender;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  public isConfigured(): boolean {
    if (this.customSender) return true;
    if (process.env.RESEND_API_KEY?.trim()) return true;
    if (process.env.SMTP_HOST?.trim()) return true;
    if (process.env.EMAIL_WEBHOOK_URL?.trim()) return true;
    return false;
  }

  public async sendBookingTicket(
    booking: ConfirmedBooking,
    publicOrigin: string
  ): Promise<EmailDeliveryInfo> {
    const emailCheck = validateCustomerEmail(booking.customerEmail ?? '');
    const maskedEmail = maskEmailAddress(booking.customerEmail);

    if (!emailCheck.valid) {
      return {
        status: 'failed',
        ...(maskedEmail ? { maskedEmail } : {}),
        error: 'Booking does not have a valid recipient email address.',
      };
    }

    const to = stripHeaderNewlines(emailCheck.value);
    const configuredFrom =
      process.env.EMAIL_FROM?.trim() ||
      (process.env.SMTP_USER?.includes('@')
        ? `Meridian Tickets <${process.env.SMTP_USER.trim()}>`
        : 'Meridian Tickets <tickets@meridian.tickets>');
    const from = stripHeaderNewlines(configuredFrom);
    const subject = stripHeaderNewlines(
      `Your Meridian E-Ticket: ${booking.eventTitle} (${booking.bookingId})`
    );
    const verifyUrl = buildTicketVerifyUrl(booking, publicOrigin);

    const qrPngBuffer = await QRCode.toBuffer(verifyUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    const html = renderTicketEmailHtml(booking, verifyUrl, `cid:${QR_CID}`);
    const text = renderTicketEmailText(booking, verifyUrl);

    if (this.customSender) {
      try {
        const res = await this.customSender({
          from,
          to,
          subject,
          html,
          text,
          verifyUrl,
          qrPngBuffer,
          booking,
        });
        if (!res.ok) {
          return {
            status: 'failed',
            maskedEmail,
            provider: 'custom',
            error: res.error || 'Email delivery failed.',
          };
        }
        return {
          status: 'sent',
          maskedEmail,
          provider: 'custom',
          sentAt: new Date(this.nowFn()).toISOString(),
          ...(res.messageId ? { messageId: res.messageId } : {}),
        };
      } catch (err) {
        return {
          status: 'failed',
          maskedEmail,
          provider: 'custom',
          error: err instanceof Error ? err.message : 'Email sender failed.',
        };
      }
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (resendKey) {
      return this.sendViaResend({
        apiKey: resendKey,
        from,
        to,
        subject,
        html,
        text,
        qrPngBuffer,
        maskedEmail,
      });
    }

    const smtpHost = process.env.SMTP_HOST?.trim();
    if (smtpHost) {
      return this.sendViaSmtp({
        host: smtpHost,
        from,
        to,
        subject,
        html,
        text,
        qrPngBuffer,
        maskedEmail,
      });
    }

    const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
    if (webhookUrl) {
      return this.sendViaWebhook({
        webhookUrl,
        from,
        to,
        subject,
        text,
        verifyUrl,
        qrPngBuffer,
        booking,
        maskedEmail,
      });
    }

    return {
      status: 'not_configured',
      maskedEmail,
      error: 'Email delivery is not configured on this server (add RESEND_API_KEY or SMTP_HOST).',
    };
  }

  private async sendViaResend(params: {
    apiKey: string;
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    qrPngBuffer: Buffer;
    maskedEmail: string;
  }): Promise<EmailDeliveryInfo> {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: params.from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
          attachments: [
            {
              filename: 'meridian-qr.png',
              content: params.qrPngBuffer.toString('base64'),
              content_id: QR_CID,
            },
          ],
        }),
        signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
      });

      const body = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        error?: { message?: string };
      };
      if (!response.ok) {
        return {
          status: 'failed',
          maskedEmail: params.maskedEmail,
          provider: 'resend',
          error: body.message || body.error?.message || `Resend returned HTTP ${response.status}.`,
        };
      }

      return {
        status: 'sent',
        maskedEmail: params.maskedEmail,
        provider: 'resend',
        sentAt: new Date(this.nowFn()).toISOString(),
        ...(body.id ? { messageId: body.id } : {}),
      };
    } catch (err) {
      return {
        status: 'failed',
        maskedEmail: params.maskedEmail,
        provider: 'resend',
        error: err instanceof Error ? err.message : 'Resend request failed.',
      };
    }
  }

  private async sendViaSmtp(params: {
    host: string;
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    qrPngBuffer: Buffer;
    maskedEmail: string;
  }): Promise<EmailDeliveryInfo> {
    const rawPort = Number(process.env.SMTP_PORT || '587');
    const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 587;
    const secureEnv = (process.env.SMTP_SECURE || '').trim().toLowerCase();
    const secure = secureEnv === 'true' || (secureEnv === '' && port === 465);
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();

    const transporter = nodemailer.createTransport({
      host: params.host,
      port,
      secure,
      ...(user && pass ? { auth: { user, pass } } : {}),
      connectionTimeout: EMAIL_TIMEOUT_MS,
      greetingTimeout: EMAIL_TIMEOUT_MS,
      socketTimeout: EMAIL_TIMEOUT_MS,
    });

    try {
      const info = await transporter.sendMail({
        from: params.from,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
        attachments: [
          {
            filename: 'meridian-qr.png',
            content: params.qrPngBuffer,
            cid: QR_CID,
            contentType: 'image/png',
          },
        ],
      });

      return {
        status: 'sent',
        maskedEmail: params.maskedEmail,
        provider: 'smtp',
        sentAt: new Date(this.nowFn()).toISOString(),
        ...(info.messageId ? { messageId: info.messageId } : {}),
      };
    } catch (err) {
      return {
        status: 'failed',
        maskedEmail: params.maskedEmail,
        provider: 'smtp',
        error: err instanceof Error ? err.message : 'SMTP delivery failed.',
      };
    } finally {
      transporter.close();
    }
  }

  private async sendViaWebhook(params: {
    webhookUrl: string;
    from: string;
    to: string;
    subject: string;
    text: string;
    verifyUrl: string;
    qrPngBuffer: Buffer;
    booking: ConfirmedBooking;
    maskedEmail: string;
  }): Promise<EmailDeliveryInfo> {
    try {
      const qrDataUrl = `data:image/png;base64,${params.qrPngBuffer.toString('base64')}`;
      const html = renderTicketEmailHtml(params.booking, params.verifyUrl, qrDataUrl);
      const response = await fetch(params.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: params.booking.bookingId,
          from: params.from,
          to: params.to,
          subject: params.subject,
          html,
          text: params.text,
          verifyUrl: params.verifyUrl,
          qrDataUrl,
        }),
        signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
      });

      if (!response.ok) {
        return {
          status: 'failed',
          maskedEmail: params.maskedEmail,
          provider: 'webhook',
          error: `Email webhook returned HTTP ${response.status}.`,
        };
      }

      return {
        status: 'sent',
        maskedEmail: params.maskedEmail,
        provider: 'webhook',
        sentAt: new Date(this.nowFn()).toISOString(),
      };
    } catch (err) {
      return {
        status: 'failed',
        maskedEmail: params.maskedEmail,
        provider: 'webhook',
        error: err instanceof Error ? err.message : 'Email webhook failed.',
      };
    }
  }
}
