import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  LogOut,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import {
  fetchSlotBookedSeatsFromFirestore,
  subscribeSlotBookedSeatsFromFirestore,
} from '../services/firestoreService';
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
import BookingSidebar, { SeatListItems } from './booking/BookingSidebar';
import CameraPresetBar from './booking/CameraPresetBar';

const SecureCheckoutModal = lazy(() => import('./SecureCheckoutModal'));
const TicketPassModal = lazy(() => import('./TicketPassModal'));

interface VenueBookingViewProps {
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  bookedSeatIds: string[];
  customerRawPhone?: string;
  onChangeShowtime: (showtime: string) => void;
  onBack: () => void;
  onBookingConfirmed: (booking: ConfirmedBooking) => void;
  onBookingUpdated: (booking: ConfirmedBooking) => void;
  onCancelBooking: (booking: ConfirmedBooking) => Promise<{ ok: boolean; error?: string }>;
}

export default function VenueBookingView({
  event,
  venueChoice,
  showtime,
  bookedSeatIds,
  customerRawPhone = '',
  onChangeShowtime,
  onBack,
  onBookingConfirmed,
  onBookingUpdated,
  onCancelBooking,
}: VenueBookingViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [serverBookedIds, setServerBookedIds] = useState<string[]>([]);
  const [cloudBookedIds, setCloudBookedIds] = useState<string[]>([]);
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
  const [seatNotice, setSeatNotice] = useState<string | null>(null);

  const slotKey = `${event.id}::${venueChoice.id}::${showtime}`;

  const refreshServerBookedSeats = () => {
    fetch(
      `/api/slots/${encodeURIComponent(event.id)}/${encodeURIComponent(
        venueChoice.id
      )}/booked?showtime=${encodeURIComponent(showtime)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && Array.isArray(data.seatIds)) {
          setServerBookedIds(data.seatIds);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    let active = true;
    setServerBookedIds([]);
    setCloudBookedIds([]);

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

    fetchSlotBookedSeatsFromFirestore(slotKey)
      .then((cloudIds) => {
        if (active) setCloudBookedIds(cloudIds);
      })
      .catch(() => {});

    const unsubscribeCloud = subscribeSlotBookedSeatsFromFirestore(slotKey, (cloudIds) => {
      if (active) setCloudBookedIds(cloudIds);
    });

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      const streamUrl = `/api/slots/${encodeURIComponent(event.id)}/${encodeURIComponent(
        venueChoice.id
      )}/stream?showtime=${encodeURIComponent(showtime)}`;
      eventSource = new EventSource(streamUrl);
      eventSource.addEventListener('booked', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { seatIds?: string[] };
          if (active && Array.isArray(parsed.seatIds)) {
            setServerBookedIds(parsed.seatIds);
          }
        } catch {
          // ignore malformed SSE chunk
        }
      });
    }

    return () => {
      active = false;
      unsubscribeCloud();
      eventSource?.close();
    };
  }, [event.id, venueChoice.id, showtime, slotKey]);

  const mergedBookedSet = useMemo(
    () => new Set([...bookedSeatIds, ...serverBookedIds, ...cloudBookedIds]),
    [bookedSeatIds, serverBookedIds, cloudBookedIds]
  );

  // Auto-deselect any seat that just got locked by another user in real time
  useEffect(() => {
    setSelectedIds((prev) => {
      const conflicting = prev.filter((id) => mergedBookedSet.has(id));
      if (conflicting.length === 0) return prev;
      setSeatNotice(
        `Seat${conflicting.length > 1 ? 's' : ''} ${conflicting.join(
          ', '
        )} ${conflicting.length > 1 ? 'were' : 'was'} just booked.`
      );
      return prev.filter((id) => !mergedBookedSet.has(id));
    });
  }, [mergedBookedSet]);

  useEffect(() => {
    if (!seatNotice) return;
    const timer = window.setTimeout(() => setSeatNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [seatNotice]);

  const baseSeats = useMemo(
    () =>
      generateVenueSeats(
        event.venueType,
        slotKey,
        mergedBookedSet,
        venueChoice.tierPrices,
        venueChoice.seatCount
      ),
    [event.venueType, slotKey, mergedBookedSet, venueChoice.tierPrices, venueChoice.seatCount]
  );

  const displaySeats: SeatData[] = useMemo(() => {
    const selSet = new Set(selectedIds);
    return baseSeats.map((seat) => {
      if (seat.status === 'booked') return seat;
      return selSet.has(seat.id) ? { ...seat, status: 'selected' } : seat;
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

  const tiers = useMemo(
    () => getVenueTiers(event.venueType, venueChoice.tierPrices),
    [event.venueType, venueChoice.tierPrices]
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

  const primaryCtaClass =
    event.venueType === 'cinema'
      ? 'bg-rose-600 hover:bg-rose-500 text-white'
      : event.venueType === 'football'
      ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
      : event.venueType === 'basketball'
      ? 'bg-orange-600 hover:bg-orange-500 text-white'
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
      const targetSeatId = specificSeatId ?? selectedSeats[selectedSeats.length - 1]?.id;
      if (!targetSeatId) return;
      setSeatedSeatId(targetSeatId);
      setActivePreset('seat');
      setMobileSheetOpen(false);
      setCameraCommand((prev) => ({ mode: 'seat', seatId: targetSeatId, seq: prev.seq + 1 }));
      return;
    }

    if (mode === 'overview' || mode === 'front') {
      setSeatedSeatId(null);
      setActivePreset(mode);
    }
    setCameraCommand((prev) => ({ mode, seq: prev.seq + 1 }));
  };

  const handleLeaveSeat = () => {
    handleCameraPreset('overview');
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
      <VenueViewport
        event={event}
        venueChoice={venueChoice}
        seats={displaySeats}
        cameraCommand={cameraCommand}
        onToggleSeat={handleToggleSeat}
        onUserOrbit={() => setActivePreset(null)}
      />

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
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-700 sm:mt-1 sm:text-xs truncate">
              <span className="truncate font-semibold text-slate-900">{venueShortName}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono font-semibold text-rose-700 shrink-0">{showtime}</span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
              <span
                id="available-count-label"
                className="hidden sm:inline tabular-nums text-slate-700 shrink-0"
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
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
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

        {seatNotice && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto mt-2 inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-lg"
          >
            <span>{seatNotice}</span>
          </div>
        )}
      </header>

      <CameraPresetBar
        activePreset={activePreset}
        isSeatedMode={isSeatedMode}
        seatedSeatId={seatedSeatId}
        hasSelectedSeats={selectedSeats.length > 0}
        overviewLabel={camLabels.overview}
        frontLabel={camLabels.front}
        sightlineLabel={camLabels.sightline}
        hallOrGround={venueChoice.hallOrGround}
        onPreset={(mode) => handleCameraPreset(mode)}
        onLeaveSeat={handleLeaveSeat}
      />

      <BookingSidebar
        venueChoice={venueChoice}
        venueNoun={venueNoun}
        tiers={tiers}
        selectedSeats={selectedSeats}
        seatedSeatId={seatedSeatId}
        pricing={pricing}
        primaryCtaClass={primaryCtaClass}
        onBestAvailable={handleBestAvailable}
        onViewFromSeat={(seatId) => handleCameraPreset('seat', seatId)}
        onRemoveSeat={handleToggleSeat}
        onProceedToPayment={() => setPaymentModalOpen(true)}
      />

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
              activePreset === 'overview' ? 'bg-sky-600 text-white' : 'text-slate-200'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => handleCameraPreset('front')}
            className={`min-h-[38px] flex-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activePreset === 'front' ? 'bg-sky-600 text-white' : 'text-slate-200'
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
                    ? 'text-slate-400 opacity-60'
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

        {mobileSheetOpen && (
          <div className="flex max-h-[48vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between bg-[#0e1526] px-4 py-3 text-white">
              <div>
                <p className="font-display text-sm font-bold text-white">{venueChoice.name}</p>
                <p className="text-[11px] text-slate-200">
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
                {venueChoice.showtimes.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleSwitchShowtime(st)}
                    className={`min-h-[34px] rounded-lg px-3 py-1 font-mono text-xs font-semibold whitespace-nowrap ${
                      st === showtime ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-700 tabular-nums">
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
                  Tap any blue seat in the 3D {venueNoun} or pick Best Available below.
                </div>
              ) : (
                <SeatListItems
                  selectedSeats={selectedSeats}
                  seatedSeatId={seatedSeatId}
                  onViewFromSeat={(seatId) => handleCameraPreset('seat', seatId)}
                  onRemoveSeat={handleToggleSeat}
                  compact
                />
              )}
            </div>
          </div>
        )}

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
                  <p className="text-xs font-medium text-slate-600 truncate">
                    Tap seat or details
                  </p>
                </>
              ) : (
                <>
                  <p className="font-mono text-sm font-bold text-rose-700 tabular-nums">
                    {formatINR(pricing.total)}
                  </p>
                  <p className="text-[11px] text-slate-700 truncate">
                    {selectedSeats.map((s) => s.id).join(', ')} (incl. 10% fee)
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
              onClick={handleBestAvailable}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white whitespace-nowrap shadow-xs"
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

      {paymentModalOpen && (
        <Suspense fallback={null}>
          <SecureCheckoutModal
            isOpen={paymentModalOpen}
            event={event}
            venueChoice={venueChoice}
            showtime={showtime}
            selectedSeats={selectedSeats}
            pricing={pricing}
            initialPhone={customerRawPhone}
            onClose={() => setPaymentModalOpen(false)}
            onSuccess={handleBookingSuccess}
            onSlotRefreshNeeded={refreshServerBookedSeats}
          />
        </Suspense>
      )}

      {issuedTicket && (
        <Suspense fallback={null}>
          <TicketPassModal
            booking={issuedTicket}
            onBookingUpdated={(updated) => {
              setIssuedTicket(updated);
              onBookingUpdated(updated);
            }}
            onCancelBooking={async (b) => {
              const res = await onCancelBooking(b);
              if (res.ok) {
                setIssuedTicket((prev) =>
                  prev && prev.bookingId === b.bookingId
                    ? { ...prev, paymentStatus: 'cancelled' }
                    : prev
                );
                refreshServerBookedSeats();
              }
              return res;
            }}
            onClose={() => setIssuedTicket(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
