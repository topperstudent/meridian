import { useEffect, useMemo, useState } from 'react';
import {
  Armchair,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  LogOut,
  Minus,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import VenueViewport, { type CameraCommand } from '../three/VenueViewport';
import {
  calculatePricing,
  findBestAvailableSeat,
  formatINR,
  generateVenueSeats,
  getVenueCameraLabels,
  getVenueTiers,
  type ConfirmedBooking,
  type SeatData,
} from '../utils/bookingLogic';
import SecureCheckoutModal from './SecureCheckoutModal';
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
  const [serverBookedIds, setServerBookedIds] = useState<string[]>([]);
  const [activePreset, setActivePreset] = useState<'overview' | 'front' | 'seat' | null>(
    'overview'
  );
  const [seatedSeatId, setSeatedSeatId] = useState<string | null>(null);
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    mode: 'overview',
    seq: 0,
  });
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [issuedTicket, setIssuedTicket] = useState<ConfirmedBooking | null>(null);

  const slotKey = `${event.id}::${venueChoice.id}::${showtime}`;

  // Sync any booked seats locked on the server for this showtime
  useEffect(() => {
    let active = true;
    fetch(
      `/api/slots/${encodeURIComponent(event.id)}/${encodeURIComponent(
        venueChoice.id
      )}/booked?showtime=${encodeURIComponent(showtime)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.ok && Array.isArray(data.seatIds)) {
          setServerBookedIds(data.seatIds);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [event.id, venueChoice.id, showtime]);

  const mergedBookedSet = useMemo(
    () => new Set([...bookedSeatIds, ...serverBookedIds]),
    [bookedSeatIds, serverBookedIds]
  );

  const baseSeats = useMemo(
    () => generateVenueSeats(event.venueType, slotKey, mergedBookedSet),
    [event.venueType, slotKey, mergedBookedSet]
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

  const pricing = useMemo(() => calculatePricing(selectedSeats), [selectedSeats]);

  const tiers = useMemo(() => getVenueTiers(event.venueType), [event.venueType]);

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

  const primaryCtaClass =
    event.venueType === 'cinema'
      ? 'bg-rose-600 hover:bg-rose-500 text-white'
      : event.venueType === 'football'
      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
      : 'bg-blue-600 hover:bg-blue-500 text-white';

  const handleToggleSeat = (seatId: string) => {
    setSelectedIds((prev) =>
      prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]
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

  const handleBookingSuccess = (confirmed: ConfirmedBooking) => {
    onBookingConfirmed(confirmed);
    setServerBookedIds((prev) =>
      Array.from(new Set([...prev, ...confirmed.seats.map((s) => s.id)]))
    );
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

      {/* Top-Left Crisp White Floating Venue Header */}
      <header className="pointer-events-none fixed left-3 right-3 top-3 z-20 lg:left-6 lg:right-auto lg:top-5 lg:max-w-[calc(100vw-408px)]">
        <div className="flex items-start gap-2 sm:gap-3">
          <button
            type="button"
            data-testid="back-to-events-btn"
            onClick={onBack}
            className="pointer-events-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-bold text-slate-900 whitespace-nowrap shadow-lg hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Events</span>
          </button>

          <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-2 text-slate-900 shadow-lg sm:flex-initial sm:px-4 sm:py-2.5">
            <h1 className="font-display text-sm font-bold tracking-tight text-slate-950 sm:text-lg leading-tight truncate">
              {event.title}
            </h1>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-600 sm:mt-1 sm:text-xs truncate">
              <span className="truncate font-semibold text-slate-800">{venueShortName}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-mono font-semibold text-rose-700 shrink-0">
                {showtime}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-400">·</span>
              <span
                id="available-count-label"
                className="hidden sm:inline tabular-nums text-slate-600 shrink-0"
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
                          ? 'bg-slate-950 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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

      {/* Desktop Camera Presets Bar (Obsidian Contrast Pill-Free Dock) */}
      <div
        role="region"
        aria-label="Camera views"
        className="pointer-events-auto hidden lg:flex fixed bottom-5 left-[calc((100vw-384px)/2)] z-20 -translate-x-1/2 flex-col items-center gap-2 max-w-[calc(100vw-408px)]"
      >
        <div className="flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#0e1526]/95 p-1.5 shadow-2xl">
          <button
            type="button"
            data-preset="overview"
            onClick={() => handleCameraPreset('overview')}
            className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activePreset === 'overview'
                ? 'bg-sky-500 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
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
                ? 'bg-sky-500 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {camLabels.front}
          </button>

          {isSeatedMode ? (
            <button
              type="button"
              data-testid="leave-seat-btn"
              onClick={handleLeaveSeat}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 whitespace-nowrap hover:bg-amber-400 transition-colors cursor-pointer"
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
                  : 'cursor-pointer bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{camLabels.sightline}</span>
            </button>
          )}

          {!isSeatedMode && (
            <div className="flex items-center gap-0.5 border-l border-white/15 pl-1.5 ml-0.5">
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

        <p className="rounded-lg bg-[#0e1526]/85 px-3 py-1 text-xs text-slate-200">
          {isSeatedMode
            ? `Human-Eye Seat View (${seatedSeatId}) · Click "Leave Seat" or any overview button to exit`
            : `${venueChoice.hallOrGround} · Drag to orbit · Scroll to zoom · Click any blue seat`}
        </p>
      </div>

      {/* Desktop Right-Side White + Obsidian Booking Panel */}
      <aside
        aria-label="Desktop seat booking summary"
        className="hidden lg:flex fixed bottom-4 right-4 top-4 z-20 w-[356px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
      >
        <div className="shrink-0 bg-[#0e1526] px-5 py-4 text-white">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-white">
              Seat Selection
            </h2>
            <span className="font-mono text-xs text-amber-300 tabular-nums">
              {selectedSeats.length} selected
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-300 truncate">
            {venueChoice.name} · {venueChoice.areaTag}
          </p>
        </div>

        <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-[3px] bg-[#0ea5e9]"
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
                className="h-3 w-3 rounded-[3px] bg-[#6b1d2f]"
              />
              Booked
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[11px] text-slate-600 tabular-nums">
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
            <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-3 text-center text-slate-500">
              <Armchair className="h-6 w-6 text-slate-400" aria-hidden="true" />
              <p className="max-w-[24ch] text-sm leading-relaxed text-slate-600">
                Click any available seat in the 3D {venueNoun} to add it here.
              </p>
              <button
                type="button"
                data-testid="best-available-btn"
                onClick={handleBestAvailable}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 whitespace-nowrap hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span>Best Available</span>
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100" aria-live="polite">
              {selectedSeats.map((seat) => (
                <li
                  key={seat.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-bold text-slate-950">
                      {seat.id}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {seat.section}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatINR(seat.price)}
                    </span>
                    <button
                      type="button"
                      title={`View from seat ${seat.id}`}
                      aria-label={`View sightline from seat ${seat.id}`}
                      onClick={() => handleCameraPreset('seat', seat.id)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                        seatedSeatId === seat.id
                          ? 'border-amber-500 bg-amber-500 text-slate-950'
                          : 'border-slate-200 bg-slate-50 text-amber-600 hover:bg-amber-50'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove seat ${seat.id}`}
                      onClick={() => handleToggleSeat(seat.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <div className="space-y-1.5 text-xs text-slate-600">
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
              <span className="font-mono text-base font-bold text-rose-600 tabular-nums">
                {formatINR(pricing.total)}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="confirm-booking-btn"
            disabled={selectedSeats.length === 0}
            onClick={() => setPaymentModalOpen(true)}
            className={`mt-3.5 w-full rounded-xl py-3 text-sm font-bold shadow-sm transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${primaryCtaClass}`}
          >
            Proceed to Payment
          </button>
        </div>
      </aside>

      {/* Mobile-First Thumb-Zone Dock & Expandable White Seat Sheet (< lg) */}
      <div className="fixed bottom-2.5 left-2.5 right-2.5 z-20 flex flex-col gap-2 lg:hidden">
        <div
          role="region"
          aria-label="Mobile camera controls"
          className="flex items-center justify-between gap-1 rounded-2xl border border-white/15 bg-[#0e1526]/95 p-1 shadow-xl"
        >
          <button
            type="button"
            onClick={() => handleCameraPreset('overview')}
            className={`min-h-[38px] flex-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activePreset === 'overview'
                ? 'bg-sky-500 text-white'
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
                ? 'bg-sky-500 text-white'
                : 'text-slate-300'
            }`}
          >
            Front
          </button>

          {isSeatedMode ? (
            <button
              type="button"
              onClick={handleLeaveSeat}
              className="inline-flex min-h-[38px] flex-[1.4] items-center justify-center gap-1 rounded-xl bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 whitespace-nowrap"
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
                    : 'text-amber-300 bg-amber-500/20'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Seat View</span>
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => handleCameraPreset('zoomIn')}
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl text-slate-200 bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => handleCameraPreset('zoomOut')}
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl text-slate-200 bg-white/10"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Expandable Crisp White Seat Details Sheet */}
        {mobileSheetOpen && (
          <div className="flex max-h-[48vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between bg-[#0e1526] px-4 py-3 text-white">
              <div>
                <p className="font-display text-sm font-bold text-white">
                  {venueChoice.name}
                </p>
                <p className="text-[11px] text-slate-300">
                  {availableCount} / {displaySeats.length} seats open
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Collapse seat list"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>

            {venueChoice.showtimes.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 px-4 py-2.5">
                {venueChoice.showtimes.map((st) => {
                  const isCurrent = st === showtime;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleSwitchShowtime(st)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 font-mono text-xs font-semibold whitespace-nowrap ${
                        isCurrent
                          ? 'bg-slate-950 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-600 tabular-nums">
              {tiers.map((tier) => (
                <span key={tier.key}>
                  {tier.shortLabel}{' '}
                  <strong className="font-mono text-slate-950">
                    {formatINR(tier.price)}
                  </strong>
                </span>
              ))}
            </div>

            <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-4 py-2">
              {selectedSeats.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500">
                  Tap any blue seat in the 3D {venueNoun} or pick Best Available below.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {selectedSeats.map((seat) => (
                    <li
                      key={seat.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <span className="font-mono text-sm font-bold text-slate-950">
                          {seat.id}
                        </span>
                        <span className="ml-2 text-xs text-slate-500">
                          {seat.section}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {formatINR(seat.price)}
                        </span>
                        <button
                          type="button"
                          aria-label={`View sightline from seat ${seat.id}`}
                          onClick={() => handleCameraPreset('seat', seat.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-amber-600"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove seat ${seat.id}`}
                          onClick={() => handleToggleSeat(seat.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500"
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

        {/* Slim Always-Accessible Mobile White Bottom Action Bar */}
        <aside
          aria-label="Mobile seat checkout bar"
          className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => setMobileSheetOpen((v) => !v)}
            aria-expanded={mobileSheetOpen}
            className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 py-1.5 text-left"
          >
            <div className="min-w-0">
              {selectedSeats.length === 0 ? (
                <>
                  <div className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#0ea5e9]" />
                      Open
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
                      You
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#6b1d2f]" />
                      Sold
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-500 truncate">
                    Tap seat or details
                  </p>
                </>
              ) : (
                <>
                  <p className="font-mono text-sm font-bold text-rose-600 tabular-nums">
                    {formatINR(pricing.total)}
                  </p>
                  <p className="text-[11px] text-slate-600 truncate">
                    {selectedSeats.map((s) => s.id).join(', ')} (incl. 10% fee)
                  </p>
                </>
              )}
            </div>
            {mobileSheetOpen ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
            ) : (
              <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
            )}
          </button>

          {selectedSeats.length === 0 ? (
            <button
              type="button"
              onClick={handleBestAvailable}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white whitespace-nowrap shadow-xs"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Best Seat</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPaymentModalOpen(true)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap shadow-xs ${primaryCtaClass}`}
            >
              <span>Pay Now</span>
            </button>
          )}
        </aside>
      </div>

      {/* Step 1 + Step 2: Phone OTP Verification & Payment Modal */}
      <SecureCheckoutModal
        isOpen={paymentModalOpen}
        event={event}
        venueChoice={venueChoice}
        showtime={showtime}
        selectedSeats={selectedSeats}
        pricing={pricing}
        onClose={() => setPaymentModalOpen(false)}
        onSuccess={handleBookingSuccess}
      />

      {/* Step 3: Paid Digital E-Ticket Pass Modal */}
      {issuedTicket && (
        <TicketPassModal
          booking={issuedTicket}
          onClose={() => setIssuedTicket(null)}
        />
      )}
    </div>
  );
}
