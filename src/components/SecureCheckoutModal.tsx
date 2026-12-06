import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Lock,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import {
  formatINR,
  type ConfirmedBooking,
  type PricingResult,
  type SeatData,
} from '../utils/bookingLogic';

export type PaymentMethod = 'upi' | 'card' | 'netbanking';

interface SecureCheckoutModalProps {
  isOpen: boolean;
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  selectedSeats: SeatData[];
  pricing: PricingResult;
  onClose: () => void;
  onSuccess: (booking: ConfirmedBooking) => void;
}

export default function SecureCheckoutModal({
  isOpen,
  event,
  venueChoice,
  showtime,
  selectedSeats,
  pricing,
  onClose,
  onSuccess,
}: SecureCheckoutModalProps) {
  const [step, setStep] = useState<'otp' | 'payment'>('otp');
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState('');
  const [sandboxOtp, setSandboxOtp] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpExpirySec, setOtpExpirySec] = useState(0);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  // Kept strictly in React state memory (never stored in localStorage/sessionStorage)
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || (otpExpirySec <= 0 && resendCooldownSec <= 0)) return;
    const timer = window.setInterval(() => {
      setOtpExpirySec((s) => (s > 0 ? s - 1 : 0));
      setResendCooldownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, otpExpirySec, resendCooldownSec]);

  if (!isOpen) return null;

  const venueShortName = venueChoice.name.split('·')[0].trim();

  const handleSendOtp = async () => {
    setErrorMsg(null);
    const cleaned = phone.trim();
    if (!cleaned) {
      setErrorMsg('Please enter your mobile number to receive a 6-digit OTP.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not dispatch OTP. Please check the phone number.');
        return;
      }
      setChallengeId(data.challengeId);
      setMaskedPhone(data.maskedPhone);
      setSandboxOtp(data.sandboxPreviewOtp ?? null);
      setOtpExpirySec(Number(data.expiresInSeconds) || 300);
      setResendCooldownSec(Number(data.resendAfterSeconds) || 12);
      setOtpInput('');
    } catch {
      setErrorMsg('Network error while sending OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg(null);
    if (!challengeId) {
      setErrorMsg('Request an OTP first.');
      return;
    }
    const cleanOtp = otpInput.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('Please enter the full 6-digit numeric OTP.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          phone: phone.trim(),
          otp: cleanOtp,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.verificationToken) {
        setErrorMsg(data.error || 'Invalid OTP code.');
        return;
      }
      setVerificationToken(data.verificationToken);
      setMaskedPhone(data.maskedPhone || maskedPhone);
      setStep('payment');
      setErrorMsg(null);
    } catch {
      setErrorMsg('Network error while verifying OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!verificationToken || selectedSeats.length === 0) return;
    setErrorMsg(null);
    setBusy(true);

    try {
      const res = await fetch('/api/bookings/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          verificationToken,
          eventId: event.id,
          venueId: venueChoice.id,
          showtime,
          seatIds: selectedSeats.map((s) => s.id),
          paymentMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.booking) {
        if (res.status === 401) {
          setVerificationToken(null);
          setStep('otp');
        }
        setErrorMsg(data.error || 'Unable to confirm booking.');
        return;
      }
      onSuccess(data.booking as ConfirmedBooking);
    } catch {
      setErrorMsg('Network error while confirming booking.');
    } finally {
      setBusy(false);
    }
  };

  const resetPhoneStep = () => {
    setStep('otp');
    setVerificationToken(null);
    setChallengeId(null);
    setSandboxOtp(null);
    setOtpInput('');
    setErrorMsg(null);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:rounded-2xl">
        {/* Obsidian Checkout Header */}
        <div className="bg-[#0e1526] px-6 py-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3
                id="checkout-modal-title"
                className="font-display text-lg font-bold text-white"
              >
                {step === 'otp' ? 'Verify Mobile & Checkout' : 'Complete Payment'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-300 truncate">
                {event.title} · {venueShortName} · {showtime}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cancel payment"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 2-Step Progress Strip */}
          <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs font-semibold">
            <div
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 ${
                step === 'otp'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {step === 'payment' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>1. Phone OTP</span>
            </div>
            <div
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 ${
                step === 'payment'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-white/10 text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>2. Payment</span>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {/* Compact Order Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Seats ({selectedSeats.length})</span>
              <span className="font-mono font-semibold text-slate-950">
                {selectedSeats.map((s) => s.id).join(', ')}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
              <span>Subtotal + 10% Fee</span>
              <span className="font-mono text-slate-800 tabular-nums">
                {formatINR(pricing.subtotal)} + {formatINR(pricing.bookingFee)}
              </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm font-bold text-slate-950">
              <span>Amount Payable</span>
              <span className="font-mono text-lg text-rose-600 tabular-nums">
                {formatINR(pricing.total)}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="checkout-error"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {step === 'otp' ? (
            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="checkout-phone"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Mobile Number for Ticket &amp; OTP Verification
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="checkout-phone"
                    data-testid="phone-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="e.g. 9876543210 or +91 9876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={busy}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="send-otp-btn"
                    disabled={busy || (challengeId !== null && resendCooldownSec > 0)}
                    onClick={handleSendOtp}
                    className="min-h-[44px] shrink-0 rounded-xl bg-slate-950 px-4 text-xs font-bold text-white whitespace-nowrap hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 transition-colors cursor-pointer"
                  >
                    {challengeId
                      ? resendCooldownSec > 0
                        ? `Resend (${resendCooldownSec}s)`
                        : 'Resend OTP'
                      : 'Send OTP'}
                  </button>
                </div>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                  <Lock className="h-3 w-3 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>
                    Signed single-use OTP session protects seat reservations against double-booking.
                  </span>
                </p>
              </div>

              {challengeId && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      OTP sent to {maskedPhone}
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      Expires {formatTimer(otpExpirySec)}
                    </span>
                  </div>

                  {sandboxOtp && (
                    <div
                      data-testid="sandbox-otp-banner"
                      className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare
                          className="h-4 w-4 text-blue-600 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          SMS Code:{' '}
                          <strong
                            data-testid="sandbox-otp-code"
                            className="font-mono text-sm font-bold tracking-wider"
                          >
                            {sandboxOtp}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOtpInput(sandboxOtp)}
                        className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500 cursor-pointer"
                      >
                        Fill Code
                      </button>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="checkout-otp"
                      className="block text-xs font-semibold text-slate-800"
                    >
                      Enter 6-Digit OTP
                    </label>
                    <input
                      id="checkout-otp"
                      data-testid="otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="••••••"
                      value={otpInput}
                      onChange={(e) =>
                        setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      disabled={busy}
                      className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-4 text-center font-mono text-lg font-bold tracking-[0.35em] text-slate-950 placeholder:tracking-normal placeholder:text-slate-300 focus:border-slate-950 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-emerald-900">
                  <ShieldCheck
                    className="h-4 w-4 text-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span data-testid="verified-phone-label">
                    Verified Mobile: {maskedPhone}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetPhoneStep}
                  className="font-semibold text-emerald-700 underline hover:text-emerald-900 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-slate-700">
                  Select Payment Method
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'upi' as const, label: 'UPI / QR', icon: Smartphone },
                    { id: 'card' as const, label: 'Card', icon: CreditCard },
                    { id: 'netbanking' as const, label: 'Wallet', icon: Wallet },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        aria-pressed={active}
                        className={`flex min-h-[58px] flex-col items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-slate-950 bg-slate-950 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action */}
        <div className="flex gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Back
          </button>

          {step === 'otp' ? (
            <button
              type="button"
              data-testid="verify-otp-btn"
              disabled={busy || !challengeId || otpInput.length < 6}
              onClick={handleVerifyOtp}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 py-3 text-sm font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 active:scale-[0.99] transition-all cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Verifying...' : 'Verify OTP & Continue'}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="payment-done-btn"
              disabled={busy}
              onClick={handleConfirmBooking}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 active:scale-[0.99] transition-all cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Issuing Ticket...' : 'Payment Done · Get Ticket'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
