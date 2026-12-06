import { Clock } from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../../data/events';
import { formatINR, type PricingResult, type SeatData } from '../../utils/bookingLogic';
import { formatCountdownMMSS } from '../../utils/razorpayClient';

interface CheckoutSummaryCardProps {
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  selectedSeats: SeatData[];
  displayPricing: PricingResult;
  hasActiveOrder: boolean;
  remainingSeconds: number;
}

export default function CheckoutSummaryCard({
  event,
  venueChoice,
  showtime,
  selectedSeats,
  displayPricing,
  hasActiveOrder,
  remainingSeconds,
}: CheckoutSummaryCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Booking Summary ({selectedSeats.length}{' '}
          {selectedSeats.length === 1 ? 'seat' : 'seats'})
        </span>
        {hasActiveOrder && (
          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-amber-700 tabular-nums">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Hold {formatCountdownMMSS(remainingSeconds)}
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
            {formatINR(displayPricing.subtotal)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Taxes &amp; Convenience Fee (10%)</span>
          <span className="font-mono text-slate-900 tabular-nums">
            {formatINR(displayPricing.bookingFee)}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-950">
          <span>Total Payable (Server Verified)</span>
          <span className="font-mono text-lg text-rose-600 tabular-nums">
            {formatINR(displayPricing.total)}
          </span>
        </div>
      </div>
    </div>
  );
}
