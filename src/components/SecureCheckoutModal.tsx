import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import { safeFetchJson } from '../utils/apiClient';
import {
  formatINR,
  type ConfirmedBooking,
  type PricingResult,
  type SeatData,
} from '../utils/bookingLogic';
import { localConfirmDirectBooking } from '../utils/localFallback';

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
  const [phone, setPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const venueShortName = venueChoice.name.split('·')[0].trim();

  const handleConfirmBooking = async () => {
    if (selectedSeats.length === 0) return;
    setErrorMsg(null);
    setBusy(true);

    try {
      const res = await safeFetchJson<{ ok?: boolean; booking?: ConfirmedBooking; error?: string }>(
        '/api/bookings/direct',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: phone.trim(),
            eventId: event.id,
            venueId: venueChoice.id,
            showtime,
            seatIds: selectedSeats.map((s) => s.id),
            paymentMethod,
          }),
        }
      );

      if (res.networkUnreachable) {
        const fallbackBooking = localConfirmDirectBooking({
          event,
          venueChoice,
          showtime,
          selectedSeats,
          paymentMethod,
          phone: phone.trim(),
        });
        onSuccess(fallbackBooking);
        return;
      }

      if (!res.ok || !res.data?.ok || !res.data.booking) {
        setErrorMsg(res.error || res.data?.error || 'Unable to confirm booking.');
        return;
      }

      onSuccess(res.data.booking);
    } finally {
      setBusy(false);
    }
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
                Confirm &amp; Pay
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

          <div className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="checkout-phone"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
              >
                <Phone className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Mobile Number for E-Ticket (Optional)</span>
              </label>
              <input
                id="checkout-phone"
                data-testid="phone-input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="e.g. 9876543210 (leave blank for instant pass)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={busy}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none"
              />
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                <ShieldCheck className="h-3 w-3 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>No SMS OTP required — instant verified e-ticket confirmation.</span>
              </p>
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
        </div>
      </div>
    </div>
  );
}
