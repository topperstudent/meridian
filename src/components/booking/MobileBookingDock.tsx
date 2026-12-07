import {
  Armchair,
  ChevronDown,
  ChevronUp,
  Eye,
  LogOut,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import type { VenueLocationOption } from '../../data/events';
import {
  formatINR,
  type PricingResult,
  type SeatData,
  type TierSummary,
} from '../../utils/bookingLogic';
import { SeatListItems } from './BookingSidebar';

interface MobileBookingDockProps {
  viewMode: '3d' | '2d';
  webglError: string | null;
  tiers: TierSummary[];
  activePreset: 'overview' | 'front' | 'seat' | 'section' | null;
  isSeatedMode: boolean;
  seatedSeatId: string | null;
  selectedSeats: SeatData[];
  displaySeats: SeatData[];
  availableCount: number;
  venueChoice: VenueLocationOption;
  eventDateLabel: string;
  showtime: string;
  venueNoun: string;
  pricing: PricingResult;
  primaryCtaClass: string;
  mobileSheetOpen: boolean;
  presentationMode: 'crowd' | 'seats';
  qualityMode: 'hd' | 'eco';
  onTogglePresentationMode: () => void;
  onToggleQualityMode: () => void;
  onToggleSheet: () => void;
  onCloseSheet: () => void;
  onSwitchShowtime: (showtime: string) => void;
  onPreset: (
    mode: 'overview' | 'front' | 'reset' | 'section' | 'seat' | 'zoomIn' | 'zoomOut',
    arg?: string
  ) => void;
  onLeaveSeat: () => void;
  onToggleSeat: (seatId: string) => void;
  onBestAvailable: () => void;
  onProceedToPayment: () => void;
}

export default function MobileBookingDock({
  viewMode,
  webglError,
  tiers,
  activePreset,
  isSeatedMode,
  seatedSeatId,
  selectedSeats,
  displaySeats,
  availableCount,
  venueChoice,
  eventDateLabel,
  showtime,
  venueNoun,
  pricing,
  primaryCtaClass,
  mobileSheetOpen,
  presentationMode,
  qualityMode,
  onTogglePresentationMode,
  onToggleQualityMode,
  onToggleSheet,
  onCloseSheet,
  onSwitchShowtime,
  onPreset,
  onLeaveSeat,
  onToggleSeat,
  onBestAvailable,
  onProceedToPayment,
}: MobileBookingDockProps) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 flex flex-col gap-1.5 px-2.5 pt-1.5 pb-safe lg:hidden">
      {viewMode === '3d' && !webglError && !mobileSheetOpen && (
        <div
          role="region"
          aria-label="Mobile camera controls"
          className="mx-auto flex items-center gap-1 rounded-full border border-white/15 bg-[#0b101d]/95 px-2 py-1 shadow-lg"
        >
          <button
            type="button"
            aria-pressed={activePreset === 'overview'}
            onClick={() => onPreset('overview')}
            className={`min-h-[30px] rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activePreset === 'overview' ? 'bg-sky-600 text-white' : 'text-slate-200'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            aria-pressed={activePreset === 'front'}
            onClick={() => onPreset('front')}
            className={`min-h-[30px] rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activePreset === 'front' ? 'bg-sky-600 text-white' : 'text-slate-200'
            }`}
          >
            Front
          </button>

          {isSeatedMode ? (
            <button
              type="button"
              onClick={onLeaveSeat}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 whitespace-nowrap"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              <span>Exit ({seatedSeatId})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={selectedSeats.length === 0}
              onClick={() => onPreset('seat')}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                selectedSeats.length === 0
                  ? 'text-slate-400 opacity-50'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              <span>POV</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={presentationMode === 'crowd'}
            onClick={onTogglePresentationMode}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
              presentationMode === 'crowd'
                ? 'bg-emerald-500/25 text-emerald-200'
                : 'bg-amber-500/25 text-amber-200'
            }`}
          >
            {presentationMode === 'crowd' ? (
              <>
                <Users className="h-3 w-3" aria-hidden="true" />
                <span>Crowd</span>
              </>
            ) : (
              <>
                <Armchair className="h-3 w-3" aria-hidden="true" />
                <span>Seats</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-pressed={qualityMode === 'hd'}
            onClick={onToggleQualityMode}
            className={`min-h-[30px] rounded-full px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
              qualityMode === 'hd' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300'
            }`}
          >
            {qualityMode === 'hd' ? 'HD' : 'Lite'}
          </button>

          <button
            type="button"
            aria-label="Reset camera"
            onClick={() => onPreset('reset')}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full text-slate-200 hover:bg-white/10"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      )}

      {mobileSheetOpen && (
        <div className="flex max-h-[52dvh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
          <div className="flex items-center justify-between bg-[#0e1526] px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-white truncate">
                {venueChoice.name}
              </p>
              <p className="text-[11px] text-slate-200 truncate">
                {eventDateLabel} · {availableCount} / {displaySeats.length} open
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="Collapse seat list"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>

          {venueChoice.showtimes.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 px-4 py-2.5">
              <span className="shrink-0 text-[11px] font-semibold text-slate-500">Show:</span>
              {venueChoice.showtimes.map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={st === showtime}
                  onClick={() => onSwitchShowtime(st)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 font-mono text-xs font-semibold whitespace-nowrap ${
                    st === showtime ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-700 tabular-nums">
            {tiers.map((tier) => (
              <span key={tier.key}>
                {tier.shortLabel}{' '}
                <strong className="font-mono text-slate-950">{formatINR(tier.price)}</strong>
              </span>
            ))}
          </div>

          <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 py-2">
            {selectedSeats.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-600">
                Tap any blue seat in the {viewMode === '3d' ? `3D ${venueNoun}` : '2D map'} or tap Best Seat below.
              </div>
            ) : (
              <SeatListItems
                selectedSeats={selectedSeats}
                seatedSeatId={seatedSeatId}
                onViewFromSeat={(seatId) => onPreset('seat', seatId)}
                onRemoveSeat={onToggleSeat}
                compact
              />
            )}
          </div>
        </div>
      )}

      <aside
        aria-label="Mobile seat checkout bar"
        className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 shadow-2xl"
      >
        <button
          type="button"
          onClick={onToggleSheet}
          aria-expanded={mobileSheetOpen}
          className="flex min-h-[42px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 py-1 text-left"
        >
          <div className="min-w-0">
            {selectedSeats.length === 0 ? (
              <>
                <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#0ea5e9]" />
                    Open
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#10b981]" />
                    Sel
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#f97316]" />
                    Yours
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#dc2626]" />
                    Sold
                  </span>
                </div>
                <p className="text-[11px] font-medium text-slate-600 truncate">
                  {showtime} · Tap for showtimes &amp; tiers
                </p>
              </>
            ) : (
              <>
                <p className="font-mono text-sm font-bold text-rose-700 tabular-nums">
                  {formatINR(pricing.total)}
                </p>
                <p className="text-[11px] text-slate-700 truncate">
                  {selectedSeats.map((s) => s.id).join(', ')} ({selectedSeats.length})
                </p>
              </>
            )}
          </div>
          {mobileSheetOpen ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-600" />
          ) : (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-600" />
          )}
        </button>

        {selectedSeats.length === 0 ? (
          <button
            type="button"
            onClick={onBestAvailable}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white whitespace-nowrap shadow-xs"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Best Seat</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onProceedToPayment}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap shadow-xs ${primaryCtaClass}`}
          >
            <span>Proceed</span>
          </button>
        )}
      </aside>
    </div>
  );
}
