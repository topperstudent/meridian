import { useState } from 'react';
import { Ticket, X } from 'lucide-react';
import { formatINR, type ConfirmedBooking } from '../utils/bookingLogic';
import TicketPassModal from './TicketPassModal';

interface MyBookingsModalProps {
  isOpen: boolean;
  bookings: ConfirmedBooking[];
  onClose: () => void;
}

export default function MyBookingsModal({
  isOpen,
  bookings,
  onClose,
}: MyBookingsModalProps) {
  const [selectedTicket, setSelectedTicket] = useState<ConfirmedBooking | null>(null);

  if (!isOpen) return null;

  if (selectedTicket) {
    return (
      <TicketPassModal
        booking={selectedTicket}
        onClose={() => setSelectedTicket(null)}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-bookings-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-t-3xl border border-white/14 bg-[#0d1322] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2
              id="my-bookings-title"
              className="font-display text-lg font-bold text-slate-50"
            >
              My Bookings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bookings"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="dark-scroll max-h-[65vh] overflow-y-auto px-6 py-5">
          {bookings.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-300">
                No tickets booked yet.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Choose a movie, football match, or live concert to reserve seats in 3D.
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {bookings.map((b) => (
                <li
                  key={b.bookingId}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-emerald-400">
                        {b.bookingId} · PAID
                      </p>
                      <h3 className="mt-0.5 font-display text-base font-bold text-slate-50">
                        {b.eventTitle}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {b.venueName}
                        {b.venueAreaTag ? ` · ${b.venueAreaTag}` : ''} · {b.showtime}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-slate-50 tabular-nums">
                      {formatINR(b.pricing.total)}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-2.5 text-xs text-slate-300">
                    <span>
                      Seats:{' '}
                      <span className="font-mono font-semibold text-slate-100">
                        {b.seats.map((s) => s.id).join(', ')}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTicket(b)}
                      className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors cursor-pointer"
                    >
                      View E-Ticket
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-white/10 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-white/14 bg-white/8 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/14 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
