import { useRef, useState } from 'react';
import { ShieldCheck, Smartphone, Ticket, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { formatINR, type ConfirmedBooking } from '../utils/bookingLogic';
import TicketPassModal from './TicketPassModal';

interface MyBookingsModalProps {
  isOpen: boolean;
  bookings: ConfirmedBooking[];
  customerMaskedPhone: string | null;
  customerToken?: string | null;
  onOpenCustomerLogin: () => void;
  onBookingUpdated: (updated: ConfirmedBooking) => void;
  onCancelBooking: (booking: ConfirmedBooking) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

function getBookingBadge(b: ConfirmedBooking): { label: string; className: string } {
  const status = b.paymentStatus ?? (b.isDemo ? 'demo' : 'paid_test');
  if (status === 'cancelled') {
    return { label: 'CANCELLED', className: 'text-rose-700' };
  }
  if (status === 'redeemed') {
    return { label: 'REDEEMED', className: 'text-sky-700' };
  }
  if (status === 'demo' || b.isDemo) {
    return { label: 'DEMO · TEST MODE', className: 'text-amber-700' };
  }
  return { label: 'PAID · TEST MODE', className: 'text-emerald-700' };
}

export default function MyBookingsModal({
  isOpen,
  bookings,
  customerMaskedPhone,
  customerToken,
  onOpenCustomerLogin,
  onBookingUpdated,
  onCancelBooking,
  onClose,
}: MyBookingsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);

  const selectedTicket = selectedBookingId
    ? bookings.find((b) => b.bookingId === selectedBookingId) ?? null
    : null;

  useDialogA11y({
    isOpen: isOpen && !selectedTicket,
    dialogRef,
    onClose,
    closeOnEscape: !selectedTicket,
  });

  if (!isOpen) return null;

  if (selectedTicket) {
    return (
      <TicketPassModal
        booking={selectedTicket}
        customerToken={customerToken}
        onBookingUpdated={onBookingUpdated}
        onCancelBooking={onCancelBooking}
        onClose={() => setSelectedBookingId(null)}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-bookings-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl focus:outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0e1526] px-4 py-4 text-white sm:px-6">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <div>
              <h2 id="my-bookings-title" className="font-display text-lg font-bold text-white">
                My Bookings
              </h2>
              {customerMaskedPhone && (
                <p className="font-mono text-[11px] text-emerald-300">
                  Signed in: {customerMaskedPhone}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bookings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {!customerMaskedPhone && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <span>Sign in with your mobile number (screen OTP) to sync or cancel tickets.</span>
              <button
                type="button"
                onClick={onOpenCustomerLogin}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg bg-slate-950 px-3 py-1.5 font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            </div>
          )}

          {bookings.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-slate-800">No tickets booked yet.</p>
              <p className="mt-1 text-xs text-slate-600">
                Choose a movie, football match, basketball game, or live concert to reserve seats in 3D.
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {bookings.map((b) => {
                const badge = getBookingBadge(b);
                return (
                  <li
                    key={b.bookingId}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`font-mono text-xs font-bold ${badge.className}`}>
                          {b.bookingId} · {badge.label}
                        </p>
                        <h3 className="mt-0.5 font-display text-base font-bold text-slate-950 truncate">
                          {b.eventTitle}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {b.venueName}
                          {b.venueAreaTag ? ` · ${b.venueAreaTag}` : ''}
                          {b.eventDateLabel ? ` · ${b.eventDateLabel}` : ''} · {b.showtime}
                        </p>
                        {(b.customerName || b.verifiedPhoneMasked) && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {b.customerName ? `${b.customerName} · ` : ''}
                              {b.verifiedPhoneMasked || ''}
                            </span>
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-sm font-bold text-slate-950 tabular-nums shrink-0">
                        {formatINR(b.pricing.total)}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-2.5 text-xs text-slate-700">
                      <span>
                        Seats:{' '}
                        <span className="font-mono font-bold text-slate-950">
                          {b.seats.map((s) => s.id).join(', ')}
                        </span>
                      </span>
                      <button
                        type="button"
                        data-testid={`view-ticket-${b.bookingId}`}
                        onClick={() => setSelectedBookingId(b.bookingId)}
                        className="min-h-[38px] rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        View E-Ticket
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-4 pt-3.5 pb-safe sm:px-6 sm:pb-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
