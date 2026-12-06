import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  MapPin,
  Phone,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import { safeFetchJson } from '../utils/apiClient';
import type { BookingPaymentStatus } from '../utils/bookingLogic';

interface VerifiedTicketData {
  ok: boolean;
  verified: boolean;
  bookingId: string;
  eventTitle: string;
  eventDateLabel?: string;
  venueName: string;
  showtime: string;
  seatIds: string[];
  verifiedPhoneMasked?: string;
  paymentStatus: BookingPaymentStatus;
  isDemo: boolean;
  passSignature?: string;
  redeemedAt?: string;
  cancelledAt?: string;
  error?: string;
}

interface TicketVerifyViewProps {
  initialBookingId: string;
  initialCode?: string;
  onBackToCatalog: () => void;
}

function getVerificationBanner(ticket: VerifiedTicketData) {
  if (ticket.paymentStatus === 'cancelled') {
    return {
      title: 'Cancelled · Entry Denied',
      subtitle: ticket.cancelledAt
        ? `Cancelled on ${new Date(ticket.cancelledAt).toLocaleString('en-IN')}`
        : 'These seats have been released back to the venue.',
      containerClass: 'border-rose-300 bg-rose-50 text-rose-950',
      badgeClass: 'bg-rose-600 text-white',
      icon: XCircle,
    };
  }
  if (ticket.paymentStatus === 'redeemed') {
    return {
      title: 'Already Redeemed · Checked In',
      subtitle: ticket.redeemedAt
        ? `Gate scan completed at ${new Date(ticket.redeemedAt).toLocaleString('en-IN')}`
        : 'Single-use entry pass has already been scanned.',
      containerClass: 'border-sky-300 bg-sky-50 text-sky-950',
      badgeClass: 'bg-sky-700 text-white',
      icon: CheckCircle2,
    };
  }
  if (ticket.isDemo || ticket.paymentStatus === 'demo') {
    return {
      title: 'Demo Pass · Valid for Test Entry',
      subtitle: 'Cryptographic QR signature verified in sandbox mode.',
      containerClass: 'border-amber-300 bg-amber-50 text-amber-950',
      badgeClass: 'bg-amber-600 text-white',
      icon: ShieldCheck,
    };
  }
  return {
    title: 'Valid E-Ticket · Ready for Gate Entry',
    subtitle: 'Signature verified against Meridian booking ledger.',
    containerClass: 'border-emerald-300 bg-emerald-50 text-emerald-950',
    badgeClass: 'bg-emerald-700 text-white',
    icon: ShieldCheck,
  };
}

export default function TicketVerifyView({
  initialBookingId,
  initialCode = '',
  onBackToCatalog,
}: TicketVerifyViewProps) {
  const [bookingIdInput, setBookingIdInput] = useState(initialBookingId);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [loading, setLoading] = useState(Boolean(initialBookingId));
  const [redeeming, setRedeeming] = useState(false);
  const [ticket, setTicket] = useState<VerifiedTicketData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [redeemNotice, setRedeemNotice] = useState<string | null>(null);

  const verifyPass = useCallback(async (id: string, code: string) => {
    const cleanId = id.trim().toUpperCase();
    const cleanCode = code.trim();
    if (!cleanId) {
      setErrorMsg('Enter a Booking ID (for example MRD-XXXXXX) to verify.');
      setTicket(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setRedeemNotice(null);

    const qs = cleanCode ? `?code=${encodeURIComponent(cleanCode)}` : '';
    const res = await safeFetchJson<VerifiedTicketData>(
      `/api/bookings/verify/${encodeURIComponent(cleanId)}${qs}`,
      { headers: { Accept: 'application/json' } }
    );

    if (!res.ok || !res.data?.ok) {
      setTicket(null);
      setErrorMsg(res.error || res.data?.error || 'Could not verify this ticket pass.');
      setLoading(false);
      return;
    }

    setTicket(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (initialBookingId) {
      void verifyPass(initialBookingId, initialCode);
    }
  }, [initialBookingId, initialCode, verifyPass]);

  const handleGateRedeem = async () => {
    if (!ticket || !codeInput.trim() || redeeming) return;
    setRedeeming(true);
    setRedeemNotice(null);

    const res = await safeFetchJson<{
      ok?: boolean;
      redeemed?: boolean;
      redeemedAt?: string;
      error?: string;
    }>(`/api/bookings/redeem/${encodeURIComponent(ticket.bookingId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ code: codeInput.trim() }),
    });

    if (!res.ok || !res.data?.ok) {
      setRedeemNotice(res.error || res.data?.error || 'Gate check-in failed.');
      setRedeeming(false);
      return;
    }

    setTicket((prev) =>
      prev
        ? {
            ...prev,
            verified: false,
            paymentStatus: 'redeemed',
            redeemedAt: res.data?.redeemedAt ?? new Date().toISOString(),
          }
        : prev
    );
    setRedeemNotice('Gate check-in confirmed. Single-use QR is now marked redeemed.');
    setRedeeming(false);
  };

  const banner = ticket ? getVerificationBanner(ticket) : null;
  const BannerIcon = banner?.icon ?? ShieldCheck;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-screen bg-[#f4f6fb] px-4 py-8 text-slate-900 focus:outline-none sm:px-6"
    >
      <div className="mx-auto max-w-xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-900 shadow-xs hover:bg-slate-50 transition-colors cursor-pointer sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Events</span>
          </button>

          <div className="inline-flex items-center gap-2 rounded-xl bg-[#0e1526] px-3.5 py-2 text-xs font-semibold text-white">
            <QrCode className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span>Meridian Gate Pass</span>
          </div>
        </div>

        <section
          aria-label="Ticket verification card"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="bg-[#0e1526] px-5 py-5 text-white sm:px-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>Digital Entry Verification</span>
            </div>
            <h1 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
              {ticket ? ticket.eventTitle : 'Verify Meridian E-Ticket'}
            </h1>
            {ticket && (
              <p className="mt-1 font-mono text-xs text-slate-300">
                PASS ID: {ticket.bookingId}
                {ticket.passSignature ? ` · SIG ${ticket.passSignature}` : ''}
              </p>
            )}
          </div>

          <div className="p-5 sm:p-6">
            {loading && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm font-medium text-slate-700"
              >
                Verifying cryptographic ticket signature...
              </div>
            )}

            {!loading && errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900"
              >
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-sm font-bold text-rose-950">
                      Verification Failed
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-rose-800">{errorMsg}</p>
                  </div>
                </div>
              </div>
            )}

            {!loading && ticket && banner && (
              <div className="space-y-5">
                <div className={`rounded-xl border p-4 ${banner.containerClass}`}>
                  <div className="flex items-start gap-3">
                    <BannerIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide ${banner.badgeClass}`}
                      >
                        {ticket.paymentStatus === 'paid_test'
                          ? 'PAID · TEST MODE'
                          : ticket.paymentStatus.toUpperCase()}
                      </span>
                      <h2 className="mt-2 font-display text-base font-bold">{banner.title}</h2>
                      <p className="mt-0.5 text-xs opacity-90">{banner.subtitle}</p>
                    </div>
                  </div>
                </div>

                {redeemNotice && (
                  <div
                    role="status"
                    className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-semibold text-sky-900"
                  >
                    {redeemNotice}
                  </div>
                )}

                <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                  <div>
                    <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Venue</span>
                    </dt>
                    <dd className="mt-1 text-sm font-bold text-slate-950">{ticket.venueName}</dd>
                  </div>

                  <div>
                    <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Date &amp; Showtime</span>
                    </dt>
                    <dd className="mt-1 text-sm font-bold text-slate-950">
                      {ticket.eventDateLabel ? `${ticket.eventDateLabel} · ` : ''}
                      <span className="font-mono text-rose-700">{ticket.showtime}</span>
                    </dd>
                  </div>

                  <div>
                    <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Verified Mobile</span>
                    </dt>
                    <dd className="mt-1 font-mono text-xs font-semibold text-slate-800">
                      {ticket.verifiedPhoneMasked || 'Protected Pass'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Booking Reference
                    </dt>
                    <dd className="mt-1 font-mono text-xs font-bold text-slate-950">
                      {ticket.bookingId}
                    </dd>
                  </div>
                </dl>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Confirmed Seats ({ticket.seatIds.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ticket.seatIds.map((seatId) => (
                      <span
                        key={seatId}
                        className="inline-flex items-center rounded-lg border border-slate-300 bg-[#0e1526] px-3 py-1.5 font-mono text-sm font-bold text-white"
                      >
                        {seatId}
                      </span>
                    ))}
                  </div>
                </div>

                {ticket.verified && codeInput.trim().length > 0 && (
                  <button
                    type="button"
                    disabled={redeeming}
                    onClick={handleGateRedeem}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-600 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{redeeming ? 'Checking In...' : 'Confirm Gate Check-In (Redeem Pass)'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Manual Ticket Lookup Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void verifyPass(bookingIdInput, codeInput);
              }}
              className="mt-6 border-t border-slate-200 pt-5"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Verify Another Ticket Pass
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="verify-booking-id" className="block text-[11px] font-semibold text-slate-600">
                    Booking ID
                  </label>
                  <input
                    id="verify-booking-id"
                    type="text"
                    value={bookingIdInput}
                    onChange={(e) => setBookingIdInput(e.target.value)}
                    placeholder="MRD-XXXXXX"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="verify-qr-code" className="block text-[11px] font-semibold text-slate-600">
                    QR Verification Code
                  </label>
                  <input
                    id="verify-qr-code"
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="20-char signature token"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-2 text-xs font-bold text-slate-900 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lookup &amp; Verify Pass</span>
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
