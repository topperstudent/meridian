import { Armchair, Eye, Sparkles, X } from 'lucide-react';
import type { VenueLocationOption } from '../../data/events';
import {
  formatINR,
  type PricingResult,
  type SeatData,
  type TierSummary,
} from '../../utils/bookingLogic';

interface SeatListItemsProps {
  selectedSeats: SeatData[];
  seatedSeatId: string | null;
  onViewFromSeat: (seatId: string) => void;
  onRemoveSeat: (seatId: string) => void;
  compact?: boolean;
}

export function SeatListItems({
  selectedSeats,
  seatedSeatId,
  onViewFromSeat,
  onRemoveSeat,
  compact = false,
}: SeatListItemsProps) {
  return (
    <ul className="divide-y divide-slate-100" aria-live="polite">
      {selectedSeats.map((seat) => (
        <li key={seat.id} className="flex items-center justify-between gap-2 py-2.5">
          <div className="min-w-0">
            <div className="font-mono text-sm font-bold text-slate-950">{seat.id}</div>
            <div className="text-xs text-slate-600 truncate">{seat.section}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
              {formatINR(seat.price)}
            </span>
            <button
              type="button"
              title={`View from seat ${seat.id}`}
              aria-label={`View sightline from seat ${seat.id}`}
              onClick={() => onViewFromSeat(seat.id)}
              className={`inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                compact ? 'h-9 w-9' : 'h-8 w-8'
              } ${
                seatedSeatId === seat.id
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-200 bg-slate-50 text-amber-700 hover:bg-amber-50'
              }`}
            >
              <Eye className={compact ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
            </button>
            <button
              type="button"
              aria-label={`Remove seat ${seat.id}`}
              onClick={() => onRemoveSeat(seat.id)}
              className={`inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer ${
                compact ? 'h-9 w-9' : 'h-8 w-8'
              }`}
            >
              <X className={compact ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface BookingSidebarProps {
  venueChoice: VenueLocationOption;
  eventDateLabel?: string;
  showtime: string;
  onChangeShowtime: (showtime: string) => void;
  venueNoun: string;
  tiers: TierSummary[];
  selectedSeats: SeatData[];
  seatedSeatId: string | null;
  pricing: PricingResult;
  primaryCtaClass: string;
  onBestAvailable: () => void;
  onViewFromSeat: (seatId: string) => void;
  onRemoveSeat: (seatId: string) => void;
  onProceedToPayment: () => void;
}

export default function BookingSidebar({
  venueChoice,
  eventDateLabel,
  showtime,
  onChangeShowtime,
  venueNoun,
  tiers,
  selectedSeats,
  seatedSeatId,
  pricing,
  primaryCtaClass,
  onBestAvailable,
  onViewFromSeat,
  onRemoveSeat,
  onProceedToPayment,
}: BookingSidebarProps) {
  return (
    <aside
      aria-label="Desktop seat booking summary"
      className="hidden lg:flex fixed bottom-4 right-4 top-4 z-20 w-[356px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
    >
      <div className="shrink-0 bg-[#0e1526] px-5 py-4 text-white">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-white">Your Tickets</h2>
          <span className="font-mono text-xs text-amber-300 tabular-nums">
            {selectedSeats.length} {selectedSeats.length === 1 ? 'seat' : 'seats'}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-slate-200 truncate">
          {venueChoice.name} · {venueChoice.areaTag}
          {eventDateLabel ? ` · ${eventDateLabel}` : ''}
        </p>

        {venueChoice.showtimes.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="Showtimes">
            {venueChoice.showtimes.map((st) => {
              const isCurrent = st === showtime;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChangeShowtime(st)}
                  aria-pressed={isCurrent}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs font-medium text-slate-700 sm:flex sm:items-center sm:justify-between">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[#0ea5e9]" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[#10b981]" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[#f97316]" />
            Yours
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[#dc2626]" />
            Booked
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[11px] text-slate-700 tabular-nums">
          {tiers.map((tier) => (
            <span key={tier.key}>
              {tier.shortLabel}{' '}
              <strong className="font-mono font-bold text-slate-950">
                {formatINR(tier.price)}
              </strong>
            </span>
          ))}
        </div>
      </div>

      <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {selectedSeats.length === 0 ? (
          <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-3 text-center">
            <Armchair className="h-6 w-6 text-slate-500" aria-hidden="true" />
            <p className="max-w-[24ch] text-sm leading-relaxed text-slate-700">
              Click any available seat in the 3D {venueNoun} to add it here.
            </p>
            <button
              type="button"
              data-testid="best-available-btn"
              onClick={onBestAvailable}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 whitespace-nowrap hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Best Available</span>
            </button>
          </div>
        ) : (
          <SeatListItems
            selectedSeats={selectedSeats}
            seatedSeatId={seatedSeatId}
            onViewFromSeat={onViewFromSeat}
            onRemoveSeat={onRemoveSeat}
          />
        )}
      </div>

      <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-5 py-4">
        <div className="space-y-1.5 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span>Subtotal</span>
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {formatINR(pricing.subtotal)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Booking Fee (10%)</span>
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {formatINR(pricing.bookingFee)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-950">
            <span>Total</span>
            <span className="font-mono text-base font-bold text-rose-700 tabular-nums">
              {formatINR(pricing.total)}
            </span>
          </div>
        </div>

        <button
          type="button"
          data-testid="confirm-booking-btn"
          disabled={selectedSeats.length === 0}
          onClick={onProceedToPayment}
          className={`mt-3.5 w-full rounded-xl py-3 text-sm font-bold shadow-sm transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${primaryCtaClass}`}
        >
          Proceed to Payment
        </button>
      </div>
    </aside>
  );
}
