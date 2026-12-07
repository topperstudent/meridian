import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, MapPin, Phone, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { safeFetchJson } from '../utils/apiClient';
import { CITY_SUGGESTIONS, validateIndianMobile } from '../utils/bookingLogic';

export interface CustomerSession {
  token: string;
  maskedPhone: string;
  rawPhone: string;
  city: string;
}

interface CustomerAuthModalProps {
  isOpen: boolean;
  initialPhone?: string;
  initialCity?: string;
  onClose: () => void;
  onAuthenticated: (session: CustomerSession) => void;
}

export default function CustomerAuthModal({
  isOpen,
  initialPhone = '',
  initialCity = '',
  onClose,
  onAuthenticated,
}: CustomerAuthModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState(initialPhone);
  const [city, setCity] = useState(initialCity);
  const [otp, setOtp] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [screenOtp, setScreenOtp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (initialPhone) setPhone(initialPhone);
    if (initialCity) setCity(initialCity);
  }, [isOpen, initialPhone, initialCity]);

  useEffect(() => {
    if (isOpen && step === 'otp') {
      const id = window.requestAnimationFrame(() => {
        otpInputRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [isOpen, step]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setTimeout(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldownSec]);

  const handleCloseSafe = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  useDialogA11y({
    isOpen,
    dialogRef,
    onClose: handleCloseSafe,
    closeOnEscape: !busy,
  });

  if (!isOpen) return null;

  const handleSendOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);

    const check = validateIndianMobile(phone);
    if (!check.valid) {
      setErrorMsg(check.error ?? 'Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setBusy(true);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        challengeId?: string;
        maskedPhone?: string;
        resendAfterSeconds?: number;
        sandboxPreviewOtp?: string;
        error?: string;
      }>('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: check.e164 }),
      });

      if (res.networkUnreachable) {
        setErrorMsg('Cannot reach Meridian verification server right now.');
        return;
      }

      if (!res.ok || !res.data?.ok || !res.data.challengeId) {
        setErrorMsg(res.error || res.data?.error || 'Could not generate screen OTP.');
        return;
      }

      setChallengeId(res.data.challengeId);
      setMaskedPhone(res.data.maskedPhone || check.masked);
      setScreenOtp(res.data.sandboxPreviewOtp ?? null);
      setCooldownSec(res.data.resendAfterSeconds ?? 12);
      setOtp('');
      setStep('otp');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg('Enter the 6-digit OTP shown on screen.');
      return;
    }

    setBusy(true);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        customerSessionToken?: string;
        verificationToken?: string;
        maskedPhone?: string;
        error?: string;
      }>('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          phone: phone.trim(),
          otp: cleanOtp,
        }),
      });

      if (res.networkUnreachable) {
        setErrorMsg('Cannot reach Meridian verification server.');
        return;
      }

      if (!res.ok || !res.data?.ok) {
        setErrorMsg(res.error || res.data?.error || 'OTP verification failed.');
        return;
      }

      const token = res.data.customerSessionToken || res.data.verificationToken;
      if (!token) {
        setErrorMsg('Session token missing from verification response.');
        return;
      }

      onAuthenticated({
        token,
        maskedPhone: res.data.maskedPhone || maskedPhone,
        rawPhone: phone.trim(),
        city: city.trim(),
      });
      setStep('phone');
      setOtp('');
      setScreenOtp(null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-auth-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl focus:outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0e1526] px-4 py-4 text-white sm:px-6">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <div>
              <h2 id="customer-auth-title" className="font-display text-lg font-bold text-white">
                Sign In &amp; Save Location
              </h2>
              <p className="text-xs text-slate-300">
                Stay signed in · See your booked seats in orange
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile sign in"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-safe sm:px-6 sm:pb-5">
          {errorMsg && (
            <div
              id="customer-auth-error"
              role="alert"
              data-testid="customer-auth-error"
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {step === 'phone' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label
                  htmlFor="customer-login-phone"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <Phone className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Indian Mobile Number</span>
                </label>
                <input
                  id="customer-login-phone"
                  data-testid="customer-login-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  aria-invalid={Boolean(errorMsg)}
                  aria-describedby={errorMsg ? 'customer-auth-error' : undefined}
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={busy}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="customer-login-city"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <MapPin className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                  <span>Your City / Location</span>
                </label>
                <input
                  id="customer-login-city"
                  data-testid="customer-login-city"
                  type="text"
                  list="meridian-auth-city-list"
                  placeholder="Enter city (e.g. Pune, Mumbai, Bengaluru)"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  disabled={busy}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
                />
                <datalist id="meridian-auth-city-list">
                  {CITY_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <p className="mt-1.5 text-[11px] text-slate-600">
                  Shows available theaters, cricket &amp; football grounds near your city.
                </p>
              </div>

              <button
                type="submit"
                data-testid="customer-send-otp-btn"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-slate-950 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:bg-slate-300 transition-colors cursor-pointer"
              >
                {busy ? 'Generating Screen OTP...' : 'Generate Screen OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                Verifying <strong className="font-mono text-slate-950">{maskedPhone}</strong>
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone');
                    setErrorMsg(null);
                  }}
                  className="ml-2 font-semibold text-rose-700 underline cursor-pointer"
                >
                  Change
                </button>
              </div>

              {screenOtp && (
                <div
                  data-testid="screen-otp-banner"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                        Screen OTP Preview (No SMS Mode)
                      </p>
                      <p className="mt-0.5 font-mono text-2xl font-extrabold tracking-widest text-slate-950">
                        {screenOtp}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="autofill-otp-btn"
                      onClick={() => setOtp(screenOtp)}
                      className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Auto-fill
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="customer-otp-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <KeyRound className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Enter 6-Digit OTP</span>
                </label>
                <input
                  ref={otpInputRef}
                  id="customer-otp-input"
                  data-testid="customer-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="6-digit code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={busy}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-base font-bold tracking-widest text-slate-950 focus:border-slate-950 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={cooldownSec > 0 || busy}
                  onClick={() => handleSendOtp()}
                  className="font-semibold text-slate-700 hover:text-slate-950 disabled:text-slate-400 cursor-pointer"
                >
                  {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : 'Resend OTP'}
                </button>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  HMAC-verified session
                </span>
              </div>

              <button
                type="submit"
                data-testid="customer-verify-otp-btn"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:bg-slate-300 transition-colors cursor-pointer"
              >
                {busy ? 'Verifying...' : 'Verify & Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
