import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  Mail,
  Phone,
  RotateCcw,
  ShieldCheck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import { safeFetchJson } from '../utils/apiClient';
import {
  formatINR,
  validateCustomerDetails,
  type ConfirmedBooking,
  type CustomerValidationErrors,
  type PricingResult,
  type SeatData,
} from '../utils/bookingLogic';
import { localConfirmDirectBooking } from '../utils/localFallback';

export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'razorpay';

interface RazorpayCheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

interface SecureCheckoutModalProps {
  isOpen: boolean;
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  selectedSeats: SeatData[];
  pricing: PricingResult;
  initialPhone?: string;
  onClose: () => void;
  onSuccess: (booking: ConfirmedBooking) => void;
  onSlotRefreshNeeded?: () => void;
}

interface ActiveOrderState {
  mode: 'razorpay_test' | 'test_simulator';
  razorpayConfigured: boolean;
  orderId: string;
  keyId: string;
  amountPaise: number;
  lockId: string;
  expiresAt: number;
  serverPricing: PricingResult;
}

let razorpayScriptPromise: Promise<boolean> | null = null;

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof window.Razorpay === 'function') return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(typeof window.Razorpay === 'function'), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(typeof window.Razorpay === 'function');
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

export default function SecureCheckoutModal({
  isOpen,
  event,
  venueChoice,
  showtime,
  selectedSeats,
  pricing,
  initialPhone = '',
  onClose,
  onSuccess,
  onSlotRefreshNeeded,
}: SecureCheckoutModalProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CustomerValidationErrors>({});
  const [touched, setTouched] = useState<{ fullName?: boolean; mobile?: boolean; email?: boolean }>({});

  const [step, setStep] = useState<'details' | 'sandbox_pay' | 'failed' | 'offline_demo'>('details');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<ActiveOrderState | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const submittingRef = useRef(false);

  const releaseActiveLock = useCallback(
    async (lockId?: string) => {
      const targetLock = lockId ?? activeOrder?.lockId;
      if (!targetLock) return;
      await safeFetchJson('/api/bookings/release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lockId: targetLock }),
      });
      onSlotRefreshNeeded?.();
    },
    [activeOrder?.lockId, onSlotRefreshNeeded]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setFailureReason(null);
    setStep('details');
    setActiveOrder(null);
    setFieldErrors({});
    setTouched({});
    submittingRef.current = false;
    if (initialPhone) setPhone(initialPhone);
  }, [isOpen, initialPhone]);

  useEffect(() => {
    if (!activeOrder) {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.floor((activeOrder.expiresAt - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left === 0 && step === 'sandbox_pay') {
        setFailureReason('Your 5-minute seat hold expired before payment completed. Seats were released.');
        setActiveOrder(null);
        setStep('failed');
        onSlotRefreshNeeded?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeOrder, step, onSlotRefreshNeeded]);

  const handleCloseSafe = useCallback(async () => {
    if (activeOrder?.lockId) {
      await releaseActiveLock(activeOrder.lockId);
      setActiveOrder(null);
    }
    onClose();
  }, [activeOrder?.lockId, releaseActiveLock, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        void handleCloseSafe();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, handleCloseSafe]);

  if (!isOpen) return null;

  const venueShortName = venueChoice.name.split('·')[0].trim();

  const runLiveValidation = (next = { fullName, mobile: phone, email }) => {
    const check = validateCustomerDetails(next);
    setFieldErrors(check.errors);
    return check;
  };

  const verifyPaymentWithServer = async (
    orderState: ActiveOrderState,
    rzpResponse: RazorpayCheckoutSuccess
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const verifyRes = await safeFetchJson<{
        ok?: boolean;
        booking?: ConfirmedBooking;
        error?: string;
      }>('/api/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lockId: orderState.lockId,
          razorpayOrderId: rzpResponse.razorpay_order_id,
          razorpayPaymentId: rzpResponse.razorpay_payment_id,
          razorpaySignature: rzpResponse.razorpay_signature,
          clientAmountPaise: orderState.amountPaise,
          paymentMethod: 'razorpay',
        }),
      });

      if (!verifyRes.ok || !verifyRes.data?.ok || !verifyRes.data.booking) {
        await releaseActiveLock(orderState.lockId);
        setActiveOrder(null);
        setFailureReason(
          verifyRes.error ||
            verifyRes.data?.error ||
            'Payment signature verification failed. No ticket was issued.'
        );
        setStep('failed');
        return;
      }

      setActiveOrder(null);
      onSuccess(verifyRes.data.booking);
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  };

  const openOfficialRazorpay = async (
    orderState: ActiveOrderState,
    normalizedCustomer: { fullName: string; mobileE164: string; email: string }
  ) => {
    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || typeof window.Razorpay !== 'function') {
      await releaseActiveLock(orderState.lockId);
      setActiveOrder(null);
      setFailureReason(
        'Could not load Razorpay Checkout widget (check network or CSP). Your reserved seats have been released.'
      );
      setStep('failed');
      setBusy(false);
      submittingRef.current = false;
      return;
    }

    const rzp = new window.Razorpay({
      key: orderState.keyId,
      amount: orderState.amountPaise,
      currency: 'INR',
      name: 'Meridian Tickets (TEST MODE)',
      description: `${event.title} · ${selectedSeats.map((s) => s.id).join(', ')}`,
      order_id: orderState.orderId,
      prefill: {
        name: normalizedCustomer.fullName,
        email: normalizedCustomer.email,
        contact: normalizedCustomer.mobileE164,
      },
      notes: {
        eventId: event.id,
        venueId: venueChoice.id,
        showtime,
        mode: 'TEST_MODE',
      },
      theme: { color: '#e11d48' },
      modal: {
        ondismiss: async () => {
          await releaseActiveLock(orderState.lockId);
          setActiveOrder(null);
          setFailureReason('Razorpay checkout was cancelled before payment. Seats were released.');
          setStep('failed');
          setBusy(false);
          submittingRef.current = false;
        },
      },
      handler: (response: RazorpayCheckoutSuccess) => {
        void verifyPaymentWithServer(orderState, response);
      },
    });

    rzp.on('payment.failed', async (resp) => {
      await releaseActiveLock(orderState.lockId);
      setActiveOrder(null);
      setFailureReason(
        resp?.error?.description || 'Razorpay test payment failed. No ticket was issued.'
      );
      setStep('failed');
      setBusy(false);
      submittingRef.current = false;
    });

    rzp.open();
  };

  const handleProceedToCheckout = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedSeats.length === 0 || busy || submittingRef.current) return;

    setTouched({ fullName: true, mobile: true, email: true });
    const validation = runLiveValidation();
    if (!validation.valid) {
      setErrorMsg('Please fix the highlighted customer details before proceeding.');
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);

    try {
      const orderRes = await safeFetchJson<{
        ok?: boolean;
        mode?: 'razorpay_test' | 'test_simulator';
        razorpayConfigured?: boolean;
        orderId?: string;
        keyId?: string;
        amountPaise?: number;
        lockId?: string;
        expiresAt?: number;
        pricing?: PricingResult;
        error?: string;
      }>('/api/payments/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          venueId: venueChoice.id,
          showtime,
          seatIds: selectedSeats.map((s) => s.id),
          customerName: validation.normalized.fullName,
          phone: validation.normalized.mobileE164,
          email: validation.normalized.email,
        }),
      });

      if (orderRes.networkUnreachable) {
        setStep('offline_demo');
        setBusy(false);
        submittingRef.current = false;
        return;
      }

      if (
        !orderRes.ok ||
        !orderRes.data?.ok ||
        !orderRes.data.orderId ||
        !orderRes.data.lockId ||
        !orderRes.data.amountPaise
      ) {
        setErrorMsg(
          orderRes.error ||
            orderRes.data?.error ||
            'Unable to lock seats and create Razorpay order.'
        );
        onSlotRefreshNeeded?.();
        setBusy(false);
        submittingRef.current = false;
        return;
      }

      const orderState: ActiveOrderState = {
        mode: orderRes.data.mode ?? 'test_simulator',
        razorpayConfigured: Boolean(orderRes.data.razorpayConfigured),
        orderId: orderRes.data.orderId,
        keyId: orderRes.data.keyId || 'rzp_test_U3y7w81yEE3egg',
        amountPaise: orderRes.data.amountPaise,
        lockId: orderRes.data.lockId,
        expiresAt: orderRes.data.expiresAt ?? Date.now() + 5 * 60 * 1000,
        serverPricing: orderRes.data.pricing ?? pricing,
      };

      setActiveOrder(orderState);
      onSlotRefreshNeeded?.();

      if (orderState.mode === 'razorpay_test' && orderState.razorpayConfigured) {
        await openOfficialRazorpay(orderState, validation.normalized);
        return;
      }

      // Server sandbox mode when RAZORPAY_KEY_SECRET is not set in environment
      setStep('sandbox_pay');
      setBusy(false);
      submittingRef.current = false;
    } catch {
      setErrorMsg('Unexpected error preparing checkout.');
      setBusy(false);
      submittingRef.current = false;
    }
  };

  const handleSandboxSuccess = async () => {
    if (!activeOrder || busy || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);

    try {
      const simRes = await safeFetchJson<{
        ok?: boolean;
        razorpayPaymentId?: string;
        razorpaySignature?: string;
        error?: string;
      }>('/api/payments/razorpay/test-simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lockId: activeOrder.lockId,
          orderId: activeOrder.orderId,
        }),
      });

      if (
        !simRes.ok ||
        !simRes.data?.ok ||
        !simRes.data.razorpayPaymentId ||
        !simRes.data.razorpaySignature
      ) {
        setFailureReason(simRes.error || simRes.data?.error || 'Test mode simulation expired.');
        await releaseActiveLock(activeOrder.lockId);
        setActiveOrder(null);
        setStep('failed');
        setBusy(false);
        submittingRef.current = false;
        return;
      }

      await verifyPaymentWithServer(activeOrder, {
        razorpay_order_id: activeOrder.orderId,
        razorpay_payment_id: simRes.data.razorpayPaymentId,
        razorpay_signature: simRes.data.razorpaySignature,
      });
    } catch {
      setBusy(false);
      submittingRef.current = false;
    }
  };

  const handleSandboxFailure = async (cancelled: boolean) => {
    if (!activeOrder || busy) return;
    setBusy(true);
    await releaseActiveLock(activeOrder.lockId);
    setActiveOrder(null);
    setFailureReason(
      cancelled
        ? 'Payment was cancelled. Your reserved seats have been released.'
        : 'Test payment declined by gateway simulation. Your seats were released and no ticket was issued.'
    );
    setStep('failed');
    setBusy(false);
    submittingRef.current = false;
  };

  const handleConfirmOfflineDemo = () => {
    const check = validateCustomerDetails({ fullName, mobile: phone, email });
    const fallbackBooking = localConfirmDirectBooking({
      event,
      venueChoice,
      showtime,
      selectedSeats,
      paymentMethod: 'razorpay',
      phone: check.normalized.mobileE164 || phone.trim(),
      customerName: check.normalized.fullName || undefined,
      customerEmail: check.normalized.email || undefined,
    });
    onSuccess(fallbackBooking);
  };

  const formatCountdown = (sec: number) => {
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
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:rounded-2xl">
        {/* Obsidian Checkout Header */}
        <div className="bg-[#0e1526] px-4 py-4 text-white sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id="checkout-modal-title" className="font-display text-base font-bold text-white sm:text-lg">
                  {step === 'sandbox_pay'
                    ? 'Razorpay Checkout · TEST MODE'
                    : step === 'failed'
                    ? 'Payment Not Completed'
                    : 'Customer Details & Checkout'}
                </h3>
                <span className="rounded-md bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide text-amber-300">
                  TEST MODE
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300 truncate">
                {event.title} · {venueShortName} · {event.dateLabel} · {showtime}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseSafe}
              aria-label="Close checkout"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Complete Booking Summary with Date & Individual Seat Prices */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Booking Summary ({selectedSeats.length}{' '}
                {selectedSeats.length === 1 ? 'seat' : 'seats'})
              </span>
              {activeOrder && (
                <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-amber-700 tabular-nums">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Hold {formatCountdown(remainingSeconds)}
                </span>
              )}
            </div>

            <div className="mt-2 grid grid-cols-1 gap-0.5 text-xs text-slate-700 sm:grid-cols-2">
              <p className="truncate">
                <span className="text-slate-500">Venue:</span>{' '}
                <strong className="text-slate-900">{venueChoice.name}</strong>
              </p>
              <p className="truncate">
                <span className="text-slate-500">Date &amp; Time:</span>{' '}
                <strong className="text-slate-900">
                  {event.dateLabel} · {showtime}
                </strong>
              </p>
            </div>

            <ul className="mt-2.5 divide-y divide-slate-200/80 text-xs">
              {selectedSeats.map((seat) => (
                <li key={seat.id} className="flex items-center justify-between py-1.5">
                  <span className="text-slate-700">
                    <strong className="font-mono text-slate-950">{seat.id}</strong> · {seat.section}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatINR(seat.price)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-2.5 space-y-1 border-t border-slate-200 pt-2.5 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span>Seat Subtotal</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatINR((activeOrder?.serverPricing ?? pricing).subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Taxes &amp; Convenience Fee (10%)</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatINR((activeOrder?.serverPricing ?? pricing).bookingFee)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-950">
                <span>Total Payable (Server Verified)</span>
                <span className="font-mono text-lg text-rose-600 tabular-nums">
                  {formatINR((activeOrder?.serverPricing ?? pricing).total)}
                </span>
              </div>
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

          {step === 'details' && (
            <form id="customer-checkout-form" onSubmit={handleProceedToCheckout} noValidate className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="checkout-fullname"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <User className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Full Name *</span>
                </label>
                <input
                  id="checkout-fullname"
                  data-testid="fullname-input"
                  type="text"
                  autoComplete="name"
                  required
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  aria-describedby={fieldErrors.fullName ? 'error-fullname' : undefined}
                  placeholder="e.g. Aarav Sharma"
                  value={fullName}
                  onChange={(e) => {
                    const v = e.target.value;
                    setFullName(v);
                    if (touched.fullName) runLiveValidation({ fullName: v, mobile: phone, email });
                  }}
                  onBlur={() => {
                    setTouched((t) => ({ ...t, fullName: true }));
                    runLiveValidation();
                  }}
                  disabled={busy}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
                />
                {fieldErrors.fullName && (
                  <p id="error-fullname" data-testid="error-fullname" className="mt-1 text-xs font-medium text-rose-700">
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-phone"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <Phone className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Indian Mobile Number *</span>
                </label>
                <input
                  id="checkout-phone"
                  data-testid="phone-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  aria-invalid={Boolean(fieldErrors.mobile)}
                  aria-describedby={fieldErrors.mobile ? 'error-phone' : undefined}
                  placeholder="e.g. 9876543210 or +91 9876543210"
                  value={phone}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPhone(v);
                    if (touched.mobile) runLiveValidation({ fullName, mobile: v, email });
                  }}
                  onBlur={() => {
                    setTouched((t) => ({ ...t, mobile: true }));
                    runLiveValidation();
                  }}
                  disabled={busy}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
                />
                {fieldErrors.mobile && (
                  <p id="error-phone" data-testid="error-phone" className="mt-1 text-xs font-medium text-rose-700">
                    {fieldErrors.mobile}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="checkout-email"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                >
                  <Mail className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Email Address (for Digital Ticket) *</span>
                </label>
                <input
                  id="checkout-email"
                  data-testid="email-input"
                  type="email"
                  autoComplete="email"
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'error-email' : undefined}
                  placeholder="e.g. aarav@example.com"
                  value={email}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEmail(v);
                    if (touched.email) runLiveValidation({ fullName, mobile: phone, email: v });
                  }}
                  onBlur={() => {
                    setTouched((t) => ({ ...t, email: true }));
                    runLiveValidation();
                  }}
                  disabled={busy}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
                />
                {fieldErrors.email && (
                  <p id="error-email" data-testid="error-email" className="mt-1 text-xs font-medium text-rose-700">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                <p className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-4 w-4 text-sky-700 shrink-0" aria-hidden="true" />
                  <span>Razorpay TEST MODE Checkout</span>
                </p>
                <p className="mt-1 text-[11px] text-sky-800">
                  Seats are locked atomically on the server and total fare is calculated strictly on the backend before opening Razorpay Checkout. No live money is debited.
                </p>
              </div>
            </form>
          )}

          {step === 'sandbox_pay' && activeOrder && (
            <div data-testid="razorpay-sandbox-panel" className="mt-5 space-y-4">
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="flex items-start gap-2.5">
                  <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-bold">Razorpay TEST MODE · Server Sandbox Order</p>
                    <p className="mt-1 text-amber-900">
                      Order <span className="font-mono font-semibold">{activeOrder.orderId}</span>{' '}
                      for <strong>{formatINR(activeOrder.serverPricing.total)}</strong> is locked for{' '}
                      <span className="font-mono font-bold">{formatCountdown(remainingSeconds)}</span>.
                    </p>
                    <p className="mt-1.5 text-[11px] text-amber-800">
                      Live Razorpay Test Key ID: <span className="font-mono">{activeOrder.keyId}</span>. Add <span className="font-mono">RAZORPAY_KEY_SECRET</span> in environment variables to open Razorpay&apos;s hosted Test Checkout popup.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  data-testid="sandbox-pay-success-btn"
                  disabled={busy}
                  onClick={handleSandboxSuccess}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-600 disabled:bg-slate-300 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {busy
                      ? 'Verifying Signature...'
                      : `Complete Test Payment (${formatINR(activeOrder.serverPricing.total)})`}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="sandbox-pay-fail-btn"
                  disabled={busy}
                  onClick={() => handleSandboxFailure(false)}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Simulate Payment Failure (Verify Seat Release)</span>
                </button>
              </div>
            </div>
          )}

          {step === 'failed' && (
            <div data-testid="checkout-failed-panel" className="mt-5 space-y-4">
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
                <div className="flex items-start gap-2.5">
                  <XCircle className="h-5 w-5 text-rose-600 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-rose-950">Payment Failed or Cancelled</p>
                    <p className="mt-1 leading-relaxed">
                      {failureReason ||
                        'Your payment was not verified. No ticket was issued and seats were released.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 'offline_demo' && (
            <div data-testid="checkout-offline-demo-panel" className="mt-5 space-y-3">
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold">Payment Server Unreachable</p>
                    <p className="mt-1 leading-relaxed">
                      Cannot verify Razorpay payments while the backend API is offline. You may issue a local preview pass explicitly labeled <strong>DEMO (UNVERIFIED)</strong> — it will not represent a verified payment.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex gap-2 border-t border-slate-200 bg-slate-50 px-4 pt-3.5 pb-safe sm:gap-2.5 sm:px-6 sm:pb-4">
          {step === 'details' && (
            <>
              <button
                type="button"
                onClick={handleCloseSafe}
                className="min-h-[46px] shrink-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                form="customer-checkout-form"
                data-testid="payment-done-btn"
                disabled={busy}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-3 text-xs font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 active:scale-[0.99] transition-all cursor-pointer sm:text-sm"
              >
                <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {busy
                    ? 'Locking Seats...'
                    : `Pay ${formatINR(pricing.total)} · Razorpay (TEST)`}
                </span>
              </button>
            </>
          )}

          {step === 'sandbox_pay' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSandboxFailure(true)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel Payment &amp; Release Seats
            </button>
          )}

          {step === 'failed' && (
            <>
              <button
                type="button"
                onClick={handleCloseSafe}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Back to Seat Map
              </button>
              <button
                type="button"
                data-testid="retry-checkout-btn"
                onClick={() => {
                  setStep('details');
                  setFailureReason(null);
                  setErrorMsg(null);
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-950 py-2.5 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Try Payment Again</span>
              </button>
            </>
          )}

          {step === 'offline_demo' && (
            <>
              <button
                type="button"
                onClick={handleCloseSafe}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="issue-offline-demo-btn"
                onClick={handleConfirmOfflineDemo}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-600 py-2.5 text-sm font-bold text-white hover:bg-amber-500 cursor-pointer"
              >
                <span>Issue DEMO Ticket (Unverified)</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
