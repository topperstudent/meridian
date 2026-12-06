import { useMemo, useState } from 'react';
import {
  Armchair,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  LogOut,
  Minus,
  Plus,
  Smartphone,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import VenueViewport, { type CameraCommand } from '../three/VenueViewport';
import {
  calculatePricing,
  findBestAvailableSeat,
  formatINR,
  generateBookingId,
  generateVenueSeats,
  getVenueCameraLabels,
  getVenueTiers,
  type ConfirmedBooking,
  type SeatData,
} from '../utils/bookingLogic';
import TicketPassModal from './TicketPassModal';

interface VenueBookingViewProps {
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  bookedSeatIds: string[];
  onChangeShowtime: (showtime: string) => void;
  onBack: () => void;
  onBookingConfirmed: (booking: ConfirmedBooking) => void;
}

type PaymentMethod = 'upi' | 'card' | 'netbanking';

export default function VenueBookingView({
  event,
  venueChoice,
  showtime,
  bookedSeatIds,
  onChangeShowtime,
  onBack,
  onBookingConfirmed,
}: VenueBookingViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activePreset, setActivePreset] = useState<'overview' | 'front' | 'seat' | null>('overview');
  const [seatedSeatId, setSeatedSeatId] = useState<string | null>(null);
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    mode: 'overview',
    seq: 0,
  });
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // 2-step checkout state: payment -> issued digital ticket
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [issuedTicket, setIssuedTicket] = useState<ConfirmedBooking | null>(null);

  const slotKey = `${event.id}::${venueChoice.id}::${showtime}`;

  const baseSeats = useMemo(
    () =>
      generateVenueSeats(
        event.venueType,
        slotKey,
        new Set(bookedSeatIds)
      ),
    [event.venueType, slotKey, bookedSeatIds]
  );

  const displaySeats: SeatData[] = useMemo(() => {
    const selSet = new Set(selectedIds);
    return baseSeats.map((seat) => {
      if (seat.status === 'booked') return seat;
      if (selSet.has(seat.id)) {
        return { ...seat, status: 'selected' };
      }
      return seat;
    });
  }, [baseSeats, selectedIds]);

  const selectedSeats = useMemo(() => {
    const byId = new Map(displaySeats.map((s) => [s.id, s]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((s): s is SeatData => Boolean(s && s.status === 'selected'));
  }, [displaySeats, selectedIds]);

  const availableCount = useMemo(
    () => displaySeats.filter((s) => s.status === 'available').length,
    [displaySeats]
  );

  const pricing = useMemo(
    () => calculatePricing(selectedSeats),
    [selectedSeats]
  );

  const tiers = useMemo(
    () => getVenueTiers(event.venueType),
    [event.venueType]
  );

  const camLabels = useMemo(
    () => getVenueCameraLabels(event.venueType),
    [event.venueType]
  );

  const venueNoun =
    event.venueType === 'cinema'
      ? 'theater'
      : event.venueType === 'football'
      ? 'stadium'
      : 'arena';

  const handleToggleSeat = (seatId: string) => {
    setSelectedIds((prev) =>
      prev.includes(seatId)
        ? prev.filter((id) => id !== seatId)
        : [...prev, seatId]
    );
  };

  const handleBestAvailable = () => {
    const best = findBestAvailableSeat(displaySeats);
    if (best) {
      setSelectedIds((prev) => (prev.includes(best.id) ? prev : [...prev, best.id]));
    }
  };

  const handleSwitchShowtime = (nextShowtime: string) => {
    if (nextShowtime === showtime) return;
    setSelectedIds([]);
    setSeatedSeatId(null);
    setActivePreset('overview');
    setCameraCommand((prev) => ({ mode: 'overview', seq: prev.seq + 1 }));
    onChangeShowtime(nextShowtime);
  };

  const handleCameraPreset = (
    mode: 'overview' | 'front' | 'seat' | 'zoomIn' | 'zoomOut',
    specificSeatId?: string
  ) => {
    if (mode === 'seat') {
      const targetSeatId =
        specificSeatId ?? selectedSeats[selectedSeats.length - 1]?.id;
      if (!targetSeatId) return;
      setSeatedSeatId(targetSeatId);
      setActivePreset('seat');
      setMobileSheetOpen(false);
      setCameraCommand((prev) => ({
        mode: 'seat',
        seatId: targetSeatId,
        seq: prev.seq + 1,
      }));
      return;
    }

    if (mode === 'zoomIn' || mode === 'zoomOut') {
      if (activePreset === 'seat') return;
      setCameraCommand((prev) => ({ mode, seq: prev.seq + 1 }));
      return;
    }

    setSeatedSeatId(null);
    setActivePreset(mode);
    setCameraCommand((prev) => ({
      mode,
      seq: prev.seq + 1,
    }));
  };

  const handleLeaveSeat = () => {
    setSeatedSeatId(null);
    setActivePreset('overview');
    setCameraCommand((prev) => ({ mode: 'overview', seq: prev.seq + 1 }));
  };

  const handleCompletePayment = () => {
    if (selectedSeats.length === 0) return;

    const confirmed: ConfirmedBooking = {
      bookingId: generateBookingId('MRD'),
      eventId: event.id,
      eventTitle: event.title,
      venueId: venueChoice.id,
      venueName: venueChoice.name,
      venueAreaTag: venueChoice.areaTag,
      venueType: event.venueType,
      showtime,
      seats: selectedSeats.map((s) => ({ ...s, status: 'booked' })),
      pricing,
      createdAt: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    onBookingConfirmed(confirmed);
    setSelectedIds([]);
    setSeatedSeatId(null);
    setMobileSheetOpen(false);
    setPaymentModalOpen(false);
    setIssuedTicket(confirmed);
    setActivePreset('overview');
    setCameraCommand((prev) => ({ mode: 'overview', seq: prev.seq + 1 }));
  };

  const isSeatedMode = activePreset === 'seat' && seatedSeatId !== null;
  const venueShortName = venueChoice.name.split('·')[0].trim();

  return (
    <div className="fixed inset-0 z-10 overflow-hidden bg-[#070a12] select-none">
      {/* Interactive 3D Viewport */}
      <VenueViewport
        event={event}
        venueChoice={venueChoice}
        seats={displaySeats}
        cameraCommand={cameraCommand}
        onToggleSeat={handleToggleSeat}
        onUserOrbit={() => setActivePreset(null)}
      />

      {/* Top-Left Compact Floating Venue Header */}
      <header className="pointer-events-none fixed left-3 right-3 top-3 z-20 lg:left-6 lg:right-auto lg:top-5 lg:max-w-[calc(100vw-400px)]">
        <div className="flex items-start gap-2 sm:gap-3">
          <button
            type="button"
            data-testid="back-to-events-btn"
            onClick={onBack}
            className="pointer-events-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/14 bg-[#0b101c]/94 px-3 py-2 text-xs font-semibold text-slate-100 whitespace-nowrap shadow-lg hover:bg-white/12 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Events</span>
          </button>

          <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-white/12 bg-[#0b101c]/92 px-3 py-2 shadow-lg sm:flex-initial sm:px-4 sm:py-2.5">
            <h1 className="font-display text-sm font-bold tracking-tight text-slate-50 sm:text-xl leading-tight truncate">
              {event.title}
            </h1>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-300 sm:mt-1 sm:text-xs truncate">
              <span className="truncate font-medium text-slate-200">{venueShortName}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono text-amber-300 shrink-0">{showtime}</span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
              <span
                id="available-count-label"
                className="hidden sm:inline tabular-nums text-slate-300 shrink-0"
              >
                {availableCount} / {displaySeats.length} available
              </span>
            </div>

            {venueChoice.showtimes.length > 1 && (
              <div className="mt-2 hidden sm:flex items-center gap-1.5">
                {venueChoice.showtimes.map((st) => {
                  const isCurrent = st === showtime;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleSwitchShowtime(st)}
                      aria-pressed={isCurrent}
                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white/6 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Desktop Camera Presets Bar (Bottom-Center of 3D Stage) */}
      <div
        role="region"
        aria-label="Camera views"
        className="pointer-events-auto hidden lg:flex fixed bottom-5 left-[calc((100vw-376px)/2)] z-20 -translate-x-1/2 flex-col items-center gap-2 max-w-[calc(100vw-400px)]"
      >
        <div className="flex items-center gap-1.5 rounded-2xl border border-white/12 bg-[#0b101c]/94 p-1.5 shadow-2xl">
          <button
            type="button"
            data-preset="overview"
            onClick={() => handleCameraPreset('overview')}
            className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activePreset === 'overview'
                ? 'border border-sky-400/40 bg-sky-500/20 text-sky-100'
                : 'border border-transparent text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            {camLabels.overview}
          </button>

          <button
            type="button"
            data-preset="front"
            onClick={() => handleCameraPreset('front')}
            className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activePreset === 'front'
                ? 'border border-sky-400/40 bg-sky-500/20 text-sky-100'
                : 'border border-transparent text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            {camLabels.front}
          </button>

          {isSeatedMode ? (
            <button
              type="button"
              data-testid="leave-seat-btn"
              onClick={handleLeaveSeat}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/25 px-3.5 py-2 text-xs font-semibold text-amber-100 whitespace-nowrap hover:bg-amber-500/35 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Leave Seat ({seatedSeatId})</span>
            </button>
          ) : (
            <button
              type="button"
              data-preset="seat"
              data-testid="view-from-seat-btn"
              disabled={selectedSeats.length === 0}
              onClick={() => handleCameraPreset('seat')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                selectedSeats.length === 0
                  ? 'cursor-not-allowed text-slate-500 opacity-50'
                  : 'cursor-pointer border border-transparent text-amber-200 hover:bg-amber-500/15'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{camLabels.sightline}</span>
            </button>
          )}

          {!isSeatedMode && (
            <div className="flex items-center gap-0.5 border-l border-white/10 pl-1.5 ml-0.5">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => handleCameraPreset('zoomIn')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => handleCameraPreset('zoomOut')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <p className="rounded-md bg-[#070a12]/80 px-3 py-1 text-xs text-slate-300">
          {isSeatedMode
            ? `Human-Eye Seat View (${seatedSeatId}) · Click "Leave Seat" or any overview button to exit`
            : `${venueChoice.hallOrGround} · Drag to orbit · Scroll to zoom · Click any blue seat`}
        </p>
      </div>

      {/* Desktop Right-Side Booking Panel */}
      <aside
        aria-label="Desktop seat booking summary"
        className="hidden lg:flex fixed bottom-4 right-4 top-4 z-20 w-[352px] flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0b101c]/95 shadow-2xl"
      >
        <div className="shrink-0 border-b border-white/10 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Seat Selection
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              {selectedSeats.length} selected
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400 truncate">
            {venueChoice.name} · {venueChoice.areaTag}
          </p>
        </div>

        <div className="shrink-0 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-[3px] bg-[#1d8cf8]"
              />
              Available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-[3px] bg-[#f59e0b]"
              />
              Selected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-[3px] border border-white/15 bg-[#5c2831]"
              />
              Booked
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-white/6 pt-2.5 text-[11px] text-slate-400 tabular-nums">
            {tiers.map((tier) => (
              <span key={tier.key}>
                {tier.shortLabel}{' '}
                <strong className="font-mono font-semibold text-slate-100">
                  {formatINR(tier.price)}
                </strong>
              </span>
            ))}
          </div>
        </div>

        <div className="dark-scroll min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {selectedSeats.length === 0 ? (
            <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-3 text-center text-slate-400">
              <Armchair className="h-6 w-6 text-slate-500" aria-hidden="true" />
              <p className="max-w-[24ch] text-sm leading-relaxed">
                Click any available seat in the 3D {venueNoun} to add it here.
              </p>
              <button
                type="button"
                data-testid="best-available-btn"
                onClick={handleBestAvailable}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 whitespace-nowrap hover:bg-emerald-500/25 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Best Available</span>
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-white/8" aria-live="polite">
              {selectedSeats.map((seat) => (
                <li
                  key={seat.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold text-slate-50">
                      {seat.id}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {seat.section}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-200 tabular-nums">
                      {formatINR(seat.price)}
                    </span>
                    <button
                      type="button"
                      title={`View from seat ${seat.id}`}
                      aria-label={`View sightline from seat ${seat.id}`}
                      onClick={() => handleCameraPreset('seat', seat.id)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                        seatedSeatId === seat.id
                          ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                          : 'border-white/10 bg-white/5 text-amber-300 hover:bg-amber-500/20'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove seat ${seat.id}`}
                      onClick={() => handleToggleSeat(seat.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-rose-200 transition-colors cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="shrink-0 border-t border-white/10 bg-[#070a12]/70 px-5 py-4">
          <div className="space-y-1.5 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <span>Subtotal</span>
              <span className="font-mono text-slate-100 tabular-nums">
                {formatINR(pricing.subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Booking Fee (10%)</span>
              <span className="font-mono text-slate-100 tabular-nums">
                {formatINR(pricing.bookingFee)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-white/10 pt-2 text-sm font-semibold text-slate-50">
              <span>Total</span>
              <span className="font-mono text-base font-bold text-amber-400 tabular-nums">
                {formatINR(pricing.total)}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="confirm-booking-btn"
            disabled={selectedSeats.length === 0}
            onClick={() => setPaymentModalOpen(true)}
            className="mt-3.5 w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-slate-500 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            Proceed to Payment
          </button>
        </div>
      </aside>

      {/* Mobile-First Thumb-Zone Dock & Expandable Seat Sheet (< lg) */}
      <div className="fixed bottom-2.5 left-2.5 right-2.5 z-20 flex flex-col gap-2 lg:hidden">
        {/* Compact Thumb Camera + Zoom Strip */}
        <div
          role="region"
          aria-label="Mobile camera controls"
          className="flex items-center justify-between gap-1 rounded-2xl border border-white/12 bg-[#0b101c]/94 p-1 shadow-xl"
        >
          <button
            type="button"
            onClick={() => handleCameraPreset('overview')}
            className={`min-h-[38px] flex-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activePreset === 'overview'
                ? 'bg-sky-500/20 text-sky-100 border border-sky-400/40'
                : 'text-slate-300'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => handleCameraPreset('front')}
            className={`min-h-[38px] flex-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activePreset === 'front'
                ? 'bg-sky-500/20 text-sky-100 border border-sky-400/40'
                : 'text-slate-300'
            }`}
          >
            Front
          </button>

          {isSeatedMode ? (
            <button
              type="button"
              onClick={handleLeaveSeat}
              className="inline-flex min-h-[38px] flex-[1.4] items-center justify-center gap-1 rounded-xl border border-amber-400/60 bg-amber-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Leave ({seatedSeatId})</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={selectedSeats.length === 0}
                onClick={() => handleCameraPreset('seat')}
                className={`inline-flex min-h-[38px] flex-[1.2] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                  selectedSeats.length === 0
                    ? 'text-slate-500 opacity-50'
                    : 'text-amber-200 bg-amber-500/15'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Seat View</span>
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => handleCameraPreset('zoomIn')}
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl text-slate-300 bg-white/5"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => handleCameraPreset('zoomOut')}
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl text-slate-300 bg-white/5"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Expandable Mobile Seat Details Sheet */}
        {mobileSheetOpen && (
          <div className="flex max-h-[48vh] flex-col overflow-hidden rounded-2xl border border-white/14 bg-[#0b101c]/96 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <p className="font-display text-sm font-bold text-slate-50">
                  {venueChoice.name}
                </p>
                <p className="text-[11px] text-slate-400">
                  {availableCount} / {displaySeats.length} seats open
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Collapse seat list"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>

            {venueChoice.showtimes.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 px-4 py-2.5">
                {venueChoice.showtimes.map((st) => {
                  const isCurrent = st === showtime;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleSwitchShowtime(st)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 font-mono text-xs font-semibold whitespace-nowrap ${
                        isCurrent
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white/6 text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-[11px] text-slate-400 tabular-nums">
              {tiers.map((tier) => (
                <span key={tier.key}>
                  {tier.shortLabel}{' '}
                  <strong className="font-mono text-slate-100">
                    {formatINR(tier.price)}
                  </strong>
                </span>
              ))}
            </div>

            <div className="dark-scroll min-h-0 flex-1 overflow-y-auto px-4 py-2">
              {selectedSeats.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">
                  Tap any blue seat in the 3D {venueNoun} or pick Best Available below.
                </div>
              ) : (
                <ul className="divide-y divide-white/8">
                  {selectedSeats.map((seat) => (
                    <li
                      key={seat.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <span className="font-mono text-sm font-semibold text-slate-50">
                          {seat.id}
                        </span>
                        <span className="ml-2 text-xs text-slate-400">
                          {seat.section}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-amber-200">
                          {formatINR(seat.price)}
                        </span>
                        <button
                          type="button"
                          aria-label={`View sightline from seat ${seat.id}`}
                          onClick={() => handleCameraPreset('seat', seat.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-300"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove seat ${seat.id}`}
                          onClick={() => handleToggleSeat(seat.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Slim Always-Accessible Mobile Bottom Action Bar */}
        <aside
          aria-label="Mobile seat checkout bar"
          className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/14 bg-[#0b101c]/96 px-3.5 py-2.5 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => setMobileSheetOpen((v) => !v)}
            aria-expanded={mobileSheetOpen}
            className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-1.5 text-left"
          >
            <div className="min-w-0">
              {selectedSeats.length === 0 ? (
                <>
                  <div className="flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#1d8cf8]" />
                      Open
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
                      You
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#5c2831]" />
                      Sold
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-400 truncate">
                    Tap seat or details
                  </p>
                </>
              ) : (
                <>
                  <p className="font-mono text-sm font-bold text-amber-400 tabular-nums">
                    {formatINR(pricing.total)}
                  </p>
                  <p className="text-[11px] text-slate-300 truncate">
                    {selectedSeats.map((s) => s.id).join(', ')} (incl. 10% fee)
                  </p>
                </>
              )}
            </div>
            {mobileSheetOpen ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            ) : (
              <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
            )}
          </button>

          {selectedSeats.length === 0 ? (
            <button
              type="button"
              onClick={handleBestAvailable}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Best Seat</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPaymentModalOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 whitespace-nowrap"
            >
              <span>Pay Now</span>
            </button>
          )}
        </aside>
      </div>

      {/* Step 1: Payment Confirmation Modal */}
      {paymentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-modal-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-t-3xl border border-white/14 bg-[#0d1322] shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h3
                  id="payment-modal-title"
                  className="font-display text-lg font-bold text-slate-50"
                >
                  Complete Payment
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 truncate">
                  {event.title} · {venueShortName} · {showtime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                aria-label="Cancel payment"
                className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 py-5">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Seats ({selectedSeats.length})</span>
                  <span className="font-mono font-semibold text-slate-100">
                    {selectedSeats.map((s) => s.id).join(', ')}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                  <span>Subtotal + 10% Fee</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {formatINR(pricing.subtotal)} + {formatINR(pricing.bookingFee)}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2.5 text-sm font-bold text-slate-50">
                  <span>Amount Payable</span>
                  <span className="font-mono text-lg text-amber-400 tabular-nums">
                    {formatINR(pricing.total)}
                  </span>
                </div>
              </div>

              <div className="mt-5">
                <p className="mb-2 text-xs font-medium text-slate-400">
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
                        className={`flex min-h-[56px] flex-col items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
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

            <div className="flex gap-2.5 border-t border-white/10 px-6 py-4">
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="min-h-[46px] rounded-xl border border-white/14 bg-white/6 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/12 transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                data-testid="payment-done-btn"
                onClick={handleCompletePayment}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 active:scale-[0.99] transition-all cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Payment Done · Get Ticket</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Paid Digital E-Ticket Pass Modal */}
      {issuedTicket && (
        <TicketPassModal
          booking={issuedTicket}
          onClose={() => setIssuedTicket(null)}
        />
      )}
    </div>
  );
}
