import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  CheckCircle2,
  Download,
  Mail,
  Printer,
  QrCode,
  ShieldCheck,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { EVENTS } from '../data/events';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { safeFetchJson } from '../utils/apiClient';
import {
  formatINR,
  maskEmailAddress,
  type BookingPaymentStatus,
  type ConfirmedBooking,
  type EmailDeliveryInfo,
} from '../utils/bookingLogic';

interface TicketPassModalProps {
  booking: ConfirmedBooking;
  customerToken?: string | null;
  onClose: () => void;
  onBookingUpdated?: (updated: ConfirmedBooking) => void;
  onCancelBooking?: (booking: ConfirmedBooking) => Promise<{ ok: boolean; error?: string }>;
}

function getStatusBadgeInfo(booking: ConfirmedBooking): {
  label: string;
  headerClass: string;
  pillClass: string;
  pngLabel: string;
} {
  const status: BookingPaymentStatus =
    booking.paymentStatus ?? (booking.isDemo ? 'demo' : 'paid_test');

  if (status === 'cancelled') {
    return {
      label: 'CANCELLED · SEATS RELEASED',
      headerClass: 'text-rose-300',
      pillClass: 'border-rose-200 bg-rose-50 text-rose-800',
      pngLabel: 'MERIDIAN E-TICKET  ·  CANCELLED',
    };
  }
  if (status === 'redeemed') {
    return {
      label: 'REDEEMED · CHECKED IN',
      headerClass: 'text-sky-300',
      pillClass: 'border-sky-200 bg-sky-50 text-sky-900',
      pngLabel: 'MERIDIAN E-TICKET  ·  REDEEMED',
    };
  }
  if (status === 'demo' || booking.isDemo) {
    return {
      label: 'DEMO · TEST SANDBOX',
      headerClass: 'text-amber-300',
      pillClass: 'border-amber-200 bg-amber-50 text-amber-900',
      pngLabel: 'MERIDIAN DEMO PASS  ·  UNVERIFIED',
    };
  }
  return {
    label: 'PAID · TEST MODE',
    headerClass: 'text-emerald-300',
    pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    pngLabel: 'MERIDIAN VERIFIED E-TICKET  ·  PAID (TEST MODE)',
  };
}

function downloadTicketPng(booking: ConfirmedBooking, qrDataUrl: string | null, dateLabel: string) {
  if (booking.paymentStatus === 'cancelled') return;
  const w = 740;
  const h = 460;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const badge = getStatusBadgeInfo(booking);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0e1526';
  ctx.fillRect(0, 0, w, 118);

  ctx.fillStyle = '#f59e0b';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText(badge.pngLabel, 38, 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px Outfit, system-ui, sans-serif';
  ctx.fillText(booking.eventTitle.slice(0, 38), 38, 88);

  ctx.fillStyle = '#475569';
  ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
  const datePart = dateLabel ? `${dateLabel}  ·  ` : '';
  ctx.fillText(`${booking.venueName}  ·  ${datePart}${booking.showtime}`.slice(0, 56), 38, 160);

  if (booking.customerName) {
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`HOLDER: ${booking.customerName}`, 38, 198);
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`SEATS: ${booking.seats.map((s) => s.id).join(', ')}`, 38, 240);

  ctx.fillStyle = '#e11d48';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(`AMOUNT: ${formatINR(booking.pricing.total)}`, 38, 286);

  if (booking.verifiedPhoneMasked) {
    ctx.fillStyle = '#059669';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`MOBILE: ${booking.verifiedPhoneMasked}`, 38, 330);
  }

  ctx.fillStyle = '#64748b';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText(
    `BOOKING ID: ${booking.bookingId}  ·  STATUS: ${badge.label}`,
    38,
    376
  );
  if (booking.razorpayPaymentId) {
    ctx.fillText(`RAZORPAY REF: ${booking.razorpayPaymentId}`, 38, 404);
  }

  const finishDownload = () => {
    const link = document.createElement('a');
    link.download = `Meridian-Ticket-${booking.bookingId}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  if (qrDataUrl) {
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.fillRect(w - 210, 168, 174, 174);
      ctx.strokeRect(w - 210, 168, 174, 174);
      ctx.drawImage(img, w - 202, 176, 158, 158);
      finishDownload();
    };
    img.onerror = finishDownload;
    img.src = qrDataUrl;
    return;
  }

  finishDownload();
}

export default function TicketPassModal({
  booking,
  customerToken,
  onClose,
  onBookingUpdated,
  onCancelBooking,
}: TicketPassModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const eventImage = useMemo(() => {
    const found = EVENTS.find((e) => e.id === booking.eventId);
    if (found) return found.image;
    if (booking.venueType === 'cinema') {
      return '/src/assets/images/hero_eetha_cinema_1796533406131.webp';
    }
    if (booking.venueType === 'football') {
      return '/src/assets/images/football_stadium_night_1796533408139.webp';
    }
    if (
      booking.venueType === 'basketball' ||
      booking.venueType === 'badminton' ||
      booking.venueType === 'volleyball'
    ) {
      return '/src/assets/images/basketball_arena_night_1796548121549.jpg';
    }
    return '/src/assets/images/concert_arena_show_1796533408837.webp';
  }, [booking.eventId, booking.venueType]);

  // QR contains ONLY opaque verification path + token — ZERO customer PII
  const qrPayload = useMemo(() => {
    const code = booking.qrVerificationToken ?? booking.passSignature ?? 'DEMO';
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://meridian.tickets';
    return `${origin}/verify/${encodeURIComponent(booking.bookingId)}?code=${encodeURIComponent(code)}`;
  }, [booking.bookingId, booking.qrVerificationToken, booking.passSignature]);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(qrPayload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  const eventDateLabel = useMemo(() => {
    if (booking.eventDateLabel) return booking.eventDateLabel;
    return EVENTS.find((e) => e.id === booking.eventId)?.dateLabel ?? '';
  }, [booking.eventDateLabel, booking.eventId]);

  useDialogA11y({
    isOpen: true,
    dialogRef,
    onClose,
  });

  const badge = getStatusBadgeInfo(booking);
  const status = booking.paymentStatus ?? (booking.isDemo ? 'demo' : 'paid_test');
  const canCancel = Boolean(onCancelBooking) && status !== 'cancelled' && status !== 'redeemed';
  const canRedeemOnServer =
    Boolean(booking.qrVerificationToken) && status !== 'cancelled' && status !== 'redeemed';

  const handleConfirmCancel = async () => {
    if (!onCancelBooking || actionBusy) return;
    setActionBusy(true);
    setActionFeedback(null);
    try {
      const res = await onCancelBooking(booking);
      if (!res.ok) {
        setActionFeedback({ type: 'err', text: res.error || 'Could not cancel ticket.' });
        return;
      }
      setConfirmCancel(false);
      setActionFeedback({
        type: 'ok',
        text: 'Ticket cancelled and your seats have been released back to the venue.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleGateCheckIn = async () => {
    if (!booking.qrVerificationToken || actionBusy) return;
    setActionBusy(true);
    setActionFeedback(null);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        redeemed?: boolean;
        redeemedAt?: string;
        error?: string;
      }>(`/api/bookings/redeem/${encodeURIComponent(booking.bookingId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: booking.qrVerificationToken }),
      });

      if (!res.ok || !res.data?.ok) {
        setActionFeedback({
          type: 'err',
          text: res.error || res.data?.error || 'Ticket check-in rejected.',
        });
        return;
      }

      onBookingUpdated?.({
        ...booking,
        paymentStatus: 'redeemed',
        redeemedAt: res.data.redeemedAt ?? new Date().toISOString(),
      });
      setActionFeedback({
        type: 'ok',
        text: 'Entry QR verified & redeemed! Duplicate gate scans are now blocked.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const emailDelivery = booking.emailDelivery;
  const maskedEmail = emailDelivery?.maskedEmail || maskEmailAddress(booking.customerEmail);
  const canResendEmail =
    Boolean(customerToken) &&
    Boolean(maskedEmail) &&
    status !== 'cancelled';

  const handleResendEmail = async () => {
    if (!customerToken || emailBusy) return;
    setEmailBusy(true);
    setActionFeedback(null);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        emailDelivery?: EmailDeliveryInfo;
        booking?: ConfirmedBooking;
        error?: string;
      }>(`/api/bookings/${encodeURIComponent(booking.bookingId)}/email`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${customerToken}`,
        },
      });

      const nextDelivery = res.data?.emailDelivery;
      if (res.data?.booking) {
        onBookingUpdated?.(res.data.booking);
      } else if (nextDelivery) {
        onBookingUpdated?.({ ...booking, emailDelivery: nextDelivery });
      }

      if (!res.ok || !res.data?.ok) {
        setActionFeedback({
          type: 'err',
          text:
            res.error ||
            res.data?.error ||
            nextDelivery?.error ||
            'Could not send ticket email.',
        });
        return;
      }

      setActionFeedback({
        type: 'ok',
        text: `E-ticket email sent to ${nextDelivery?.maskedEmail || maskedEmail || 'your inbox'}.`,
      });
    } finally {
      setEmailBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-pass-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        id="printable-ticket-card"
        className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl focus:outline-none sm:rounded-2xl"
      >
        {/* Obsidian Ticket Header */}
        <div className="flex items-center justify-between bg-[#0e1526] px-4 py-4 text-white sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className={`h-5 w-5 shrink-0 ${badge.headerClass}`} aria-hidden="true" />
            <div className="min-w-0">
              <h3 id="ticket-pass-title" className="font-display text-base font-bold text-white">
                Meridian Digital E-Ticket
              </h3>
              <p className={`font-mono text-xs truncate ${badge.headerClass}`}>
                {booking.bookingId} · {badge.label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket"
            className="no-print inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Ticket Body */}
        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <img
              src={eventImage}
              alt={booking.eventTitle}
              referrerPolicy="no-referrer"
              className="h-16 w-16 shrink-0 rounded-lg object-cover sm:w-20"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-600">
                <Ticket className="h-3 w-3" aria-hidden="true" />
                <span>Meridian Entry Pass</span>
              </div>
              <p className="mt-0.5 font-display text-base font-bold text-slate-950 truncate">
                {booking.eventTitle}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 truncate">
                {booking.venueName}
                {booking.venueAreaTag ? ` · ${booking.venueAreaTag}` : ''}
              </p>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800 truncate">
                {eventDateLabel ? `${eventDateLabel} · ` : ''}
                {booking.showtime}
              </p>
            </div>
          </div>

          {/* Holder + Payment Status */}
          <div className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs ${badge.pillClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span data-testid="ticket-payment-status">{badge.label}</span>
              </span>
              {booking.passSignature && (
                <span className="font-mono text-[11px]">REF {booking.passSignature}</span>
              )}
            </div>
            {(booking.customerName || booking.verifiedPhoneMasked) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-medium">
                {booking.customerName && (
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3" aria-hidden="true" />
                    {booking.customerName}
                  </span>
                )}
                {booking.verifiedPhoneMasked && <span>{booking.verifiedPhoneMasked}</span>}
              </div>
            )}
          </div>

          {(maskedEmail || emailDelivery) && (
            <div
              data-testid="ticket-email-status"
              className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                emailDelivery?.status === 'sent'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : emailDelivery?.status === 'failed'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium">
                  {emailDelivery?.status === 'sent'
                    ? `E-ticket sent to ${maskedEmail || 'your email'}`
                    : emailDelivery?.status === 'not_configured'
                    ? `Ticket email (${maskedEmail || 'recipient'}) pending server SMTP/Resend setup`
                    : emailDelivery?.status === 'failed'
                    ? `Email failed (${maskedEmail || 'recipient'}): ${emailDelivery.error || 'retry needed'}`
                    : `Ticket email: ${maskedEmail}`}
                </span>
              </div>
              {canResendEmail && (
                <button
                  type="button"
                  data-testid="resend-ticket-email-btn"
                  disabled={emailBusy}
                  onClick={handleResendEmail}
                  className="no-print shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  {emailBusy ? 'Sending...' : emailDelivery?.status === 'sent' ? 'Resend Email' : 'Send Email'}
                </button>
              )}
            </div>
          )}

          {actionFeedback && (
            <div
              role="status"
              data-testid="ticket-action-feedback"
              className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                actionFeedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {actionFeedback.text}
            </div>
          )}

          {/* Perforated Divider */}
          <div className="relative my-5 border-t border-dashed border-slate-300">
            <span
              aria-hidden="true"
              className="absolute -left-9 -top-3 h-6 w-6 rounded-full bg-slate-950/75"
            />
            <span
              aria-hidden="true"
              className="absolute -right-9 -top-3 h-6 w-6 rounded-full bg-slate-950/75"
            />
          </div>

          {/* Seats + Genuine Scannable QR Code */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  Reserved Seats ({booking.seats.length})
                </p>
                <p
                  data-testid="ticket-seats-list"
                  className="mt-1 font-mono text-sm font-bold text-slate-950"
                >
                  {booking.seats.map((s) => s.id).join(' · ')}
                </p>
              </div>

              <div className="space-y-1 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Tickets</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatINR(booking.pricing.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Fee &amp; Tax</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatINR(booking.pricing.bookingFee)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-bold text-slate-950">
                  <span>Total</span>
                  <span className="font-mono text-emerald-700 tabular-nums">
                    {formatINR(booking.pricing.total)}
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Scannable QR verification code for ${booking.bookingId}`}
                  data-testid="ticket-qr-image"
                  className="h-24 w-24 object-contain"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center bg-slate-100 text-[10px] text-slate-500">
                  QR...
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              QR encodes only opaque ticket ID &amp; verification signature (no customer phone or email).
            </span>
            <a
              href={`/verify/${encodeURIComponent(booking.bookingId)}?code=${encodeURIComponent(
                booking.qrVerificationToken ?? booking.passSignature ?? 'DEMO'
              )}`}
              className="no-print font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-900"
            >
              Open Gate Pass View
            </a>
          </div>

          {/* Gate Scan Verification & Cancellation Controls */}
          {(canRedeemOnServer || canCancel) && (
            <div className="no-print mt-4 space-y-2 border-t border-slate-200 pt-3">
              {canRedeemOnServer && (
                <button
                  type="button"
                  data-testid="redeem-ticket-btn"
                  disabled={actionBusy}
                  onClick={handleGateCheckIn}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Simulate Gate QR Check-In (Single-Use Redeem)</span>
                </button>
              )}

              {canCancel && !confirmCancel && (
                <button
                  type="button"
                  data-testid="cancel-ticket-prompt-btn"
                  disabled={actionBusy}
                  onClick={() => setConfirmCancel(true)}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                >
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancel Ticket &amp; Release Seats</span>
                </button>
              )}

              {canCancel && confirmCancel && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                  <p className="font-semibold">
                    Confirm cancelling {booking.bookingId}? Reserved seats will become available to other guests immediately.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="min-h-[38px] flex-1 rounded-lg border border-slate-300 bg-white py-1.5 font-semibold text-slate-700 cursor-pointer"
                    >
                      Keep Ticket
                    </button>
                    <button
                      type="button"
                      data-testid="confirm-cancel-ticket-btn"
                      disabled={actionBusy}
                      onClick={handleConfirmCancel}
                      className="min-h-[38px] flex-1 rounded-lg bg-rose-600 py-1.5 font-bold text-white hover:bg-rose-500 cursor-pointer"
                    >
                      {actionBusy ? 'Cancelling...' : 'Yes, Cancel'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="no-print flex flex-wrap gap-2 border-t border-slate-200 bg-slate-50 px-4 pt-3.5 pb-safe sm:px-6 sm:pb-4">
          {status !== 'cancelled' && (
            <>
              <button
                type="button"
                onClick={() => downloadTicketPng(booking, qrDataUrl, eventDateLabel)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer sm:text-sm"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Save PNG</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer sm:text-sm"
              >
                <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Print</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="modal-done-btn"
            onClick={onClose}
            className="min-h-[44px] flex-1 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition-colors cursor-pointer sm:text-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
