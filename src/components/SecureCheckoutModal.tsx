import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, RotateCcw, X } from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { safeFetchJson } from '../utils/apiClient';
import {
  validateCustomerDetails,
  type ConfirmedBooking,
  type CustomerValidationErrors,
  type PaymentMethodType,
  type PricingResult,
  type SeatData,
} from '../utils/bookingLogic';
import { localConfirmDirectBooking } from '../utils/localFallback';
import {
  loadRazorpayCheckoutScript,
  type RazorpayCheckoutSuccess,
} from '../utils/razorpayClient';
import CheckoutDetailsForm from './checkout/CheckoutDetailsForm';
import {
  CheckoutFailedPanel,
  CheckoutOfflineDemoPanel,
  SandboxPayPanel,
} from './checkout/CheckoutStatusPanels';
import CheckoutSummaryCard from './checkout/CheckoutSummaryCard';
import PaymentOptionsPanel, { PaymentOptionsFooter } from './checkout/PaymentOptionsPanel';

export type PaymentMethod = PaymentMethodType;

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
  seats: SeatData[];
  serverPricing: PricingResult;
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CustomerValidationErrors>({});
  const [touched, setTouched] = useState<{ fullName?: boolean; mobile?: boolean; email?: boolean }>({});

  const [step, setStep] = useState<
    'details' | 'payment_options' | 'sandbox_pay' | 'failed' | 'offline_demo'
  >('details');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodType>('upi');
  const [selectedMethodSubLabel, setSelectedMethodSubLabel] = useState('Google Pay / UPI');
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
    setSelectedMethod('upi');
    setSelectedMethodSubLabel('Google Pay / UPI');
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
    if (busy) return;
    if (activeOrder?.lockId) {
      await releaseActiveLock(activeOrder.lockId);
      setActiveOrder(null);
    }
    onClose();
  }, [busy, activeOrder?.lockId, releaseActiveLock, onClose]);

  const handleDialogEscape = useCallback(() => {
    if (!busy) void handleCloseSafe();
  }, [busy, handleCloseSafe]);

  useDialogA11y({
    isOpen,
    dialogRef,
    onClose: handleDialogEscape,
    closeOnEscape: !busy,
  });

  if (!isOpen) return null;

  const venueShortName = venueChoice.name.split('·')[0].trim();
  const displaySeats = activeOrder?.seats ?? selectedSeats;
  const displayPricing = activeOrder?.serverPricing ?? pricing;

  const runLiveValidation = (next = { fullName, mobile: phone, email }) => {
    const check = validateCustomerDetails(next);
    setFieldErrors(check.errors);
    return check;
  };

  const verifyPaymentWithServer = async (
    orderState: ActiveOrderState,
    rzpResponse: RazorpayCheckoutSuccess,
    paymentMethod: PaymentMethodType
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
          paymentMethod,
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
    normalizedCustomer: { fullName: string; mobileE164: string; email: string },
    paymentMethod: PaymentMethodType
  ) => {
    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || typeof window.Razorpay !== 'function' || !orderState.keyId) {
      await releaseActiveLock(orderState.lockId);
      setActiveOrder(null);
      setFailureReason(
        'Could not load Razorpay Checkout widget (check network, key config, or CSP). Your reserved seats have been released.'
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
      description: `${event.title} · ${orderState.seats.map((s) => s.id).join(', ')}`,
      order_id: orderState.orderId,
      prefill: {
        name: normalizedCustomer.fullName,
        email: normalizedCustomer.email,
        contact: normalizedCustomer.mobileE164,
        ...(paymentMethod !== 'razorpay' ? { method: paymentMethod } : {}),
      },
      notes: {
        eventId: event.id,
        venueId: venueChoice.id,
        showtime,
        preferredOption: selectedMethodSubLabel,
        mode: 'TEST_MODE',
      },
      theme: { color: '#1652f0' },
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
        void verifyPaymentWithServer(orderState, response, paymentMethod);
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

  const handleAdvanceToPaymentOptions = (e: FormEvent) => {
    e.preventDefault();
    if (selectedSeats.length === 0 || busy) return;

    setTouched({ fullName: true, mobile: true, email: true });
    const validation = runLiveValidation();
    if (!validation.valid) {
      setErrorMsg('Please fix the highlighted customer details before continuing.');
      return;
    }
    setErrorMsg(null);
    setStep('payment_options');
  };

  const handleContinueAndPay = async () => {
    if (selectedSeats.length === 0 || busy || submittingRef.current) return;

    const validation = runLiveValidation();
    if (!validation.valid) {
      setStep('details');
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
          orderRes.error || orderRes.data?.error || 'Unable to lock seats and create Razorpay order.'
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
        keyId: orderRes.data.keyId || '',
        amountPaise: orderRes.data.amountPaise,
        lockId: orderRes.data.lockId,
        expiresAt: orderRes.data.expiresAt ?? Date.now() + 5 * 60 * 1000,
        seats: selectedSeats,
        serverPricing: orderRes.data.pricing ?? pricing,
      };

      setActiveOrder(orderState);
      onSlotRefreshNeeded?.();

      if (orderState.mode === 'razorpay_test' && orderState.razorpayConfigured) {
        await openOfficialRazorpay(orderState, validation.normalized, selectedMethod);
        return;
      }

      const simRes = await safeFetchJson<{
        ok?: boolean;
        razorpayPaymentId?: string;
        razorpaySignature?: string;
        error?: string;
      }>('/api/payments/razorpay/test-simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lockId: orderState.lockId,
          orderId: orderState.orderId,
        }),
      });

      if (
        !simRes.ok ||
        !simRes.data?.ok ||
        !simRes.data.razorpayPaymentId ||
        !simRes.data.razorpaySignature
      ) {
        await releaseActiveLock(orderState.lockId);
        setActiveOrder(null);
        setFailureReason(simRes.error || simRes.data?.error || 'Test mode simulation expired.');
        setStep('failed');
        setBusy(false);
        submittingRef.current = false;
        return;
      }

      await verifyPaymentWithServer(
        orderState,
        {
          razorpay_order_id: orderState.orderId,
          razorpay_payment_id: simRes.data.razorpayPaymentId,
          razorpay_signature: simRes.data.razorpaySignature,
        },
        selectedMethod
      );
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

      await verifyPaymentWithServer(
        activeOrder,
        {
          razorpay_order_id: activeOrder.orderId,
          razorpay_payment_id: simRes.data.razorpayPaymentId,
          razorpay_signature: simRes.data.razorpaySignature,
        },
        selectedMethod
      );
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
      paymentMethod: selectedMethod,
      phone: check.normalized.mobileE164 || phone.trim(),
      customerName: check.normalized.fullName || undefined,
      customerEmail: check.normalized.email || undefined,
    });
    onSuccess(fallbackBooking);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl focus:outline-none sm:rounded-2xl"
      >
        <div className="bg-[#0e1526] px-4 py-3.5 text-white sm:px-6 sm:py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id="checkout-modal-title" className="font-display text-base font-bold text-white sm:text-lg">
                  {step === 'payment_options'
                    ? 'Step 2 · Payment Options'
                    : step === 'sandbox_pay'
                    ? 'Razorpay Checkout · TEST MODE'
                    : step === 'failed'
                    ? 'Payment Not Completed'
                    : 'Step 1 · Attendee Details'}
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
              disabled={busy}
              onClick={handleCloseSafe}
              aria-label="Close checkout"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            data-testid="checkout-error"
            className="mx-4 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 sm:mx-6"
          >
            {errorMsg}
          </div>
        )}

        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {step !== 'payment_options' && (
            <CheckoutSummaryCard
              event={event}
              venueChoice={venueChoice}
              showtime={showtime}
              selectedSeats={displaySeats}
              displayPricing={displayPricing}
              hasActiveOrder={Boolean(activeOrder)}
              remainingSeconds={remainingSeconds}
            />
          )}

          {step === 'details' && (
            <CheckoutDetailsForm
              fullName={fullName}
              phone={phone}
              email={email}
              fieldErrors={fieldErrors}
              busy={busy}
              onChangeFullName={(v) => {
                setFullName(v);
                if (touched.fullName) runLiveValidation({ fullName: v, mobile: phone, email });
              }}
              onChangePhone={(v) => {
                setPhone(v);
                if (touched.mobile) runLiveValidation({ fullName, mobile: v, email });
              }}
              onChangeEmail={(v) => {
                setEmail(v);
                if (touched.email) runLiveValidation({ fullName, mobile: phone, email: v });
              }}
              onBlurField={(field) => {
                setTouched((t) => ({ ...t, [field]: true }));
                runLiveValidation();
              }}
              onSubmit={handleAdvanceToPaymentOptions}
            />
          )}

          {step === 'payment_options' && (
            <PaymentOptionsPanel
              customerName={fullName.trim() || 'Guest'}
              selectedMethod={selectedMethod}
              selectedSubLabel={selectedMethodSubLabel}
              seatCount={displaySeats.length}
              busy={busy}
              onSelectMethod={(method, subLabel) => {
                setSelectedMethod(method);
                setSelectedMethodSubLabel(subLabel);
              }}
              onBackToDetails={() => {
                setErrorMsg(null);
                setStep('details');
              }}
            />
          )}

          {step === 'sandbox_pay' && activeOrder && (
            <SandboxPayPanel
              orderId={activeOrder.orderId}
              keyId={activeOrder.keyId}
              serverPricing={activeOrder.serverPricing}
              remainingSeconds={remainingSeconds}
              busy={busy}
              onSuccess={handleSandboxSuccess}
              onFail={() => void handleSandboxFailure(false)}
            />
          )}

          {step === 'failed' && <CheckoutFailedPanel failureReason={failureReason} />}

          {step === 'offline_demo' && <CheckoutOfflineDemoPanel />}
        </div>

        {step === 'payment_options' ? (
          <PaymentOptionsFooter
            displayPricing={displayPricing}
            busy={busy}
            onContinueAndPay={() => void handleContinueAndPay()}
          />
        ) : (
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
                  data-testid="continue-to-payment-btn"
                  disabled={busy}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-3 text-xs font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 active:scale-[0.99] transition-all cursor-pointer sm:text-sm"
                >
                  <span>Continue to Payment Options</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </>
            )}

            {step === 'sandbox_pay' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSandboxFailure(true)}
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
                    setStep('payment_options');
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
        )}
      </div>
    </div>
  );
}

