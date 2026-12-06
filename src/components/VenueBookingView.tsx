import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  Grid2x2,
  Loader2,
  LogOut,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  View,
  X,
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
import SeatMap2D from './booking/SeatMap2D';

const SecureCheckoutModal = lazy(() => import('./SecureCheckoutModal'));
const TicketPassModal = lazy(() => import('./TicketPassModal'));

const HINT_STORAGE_KEY = 'meridian_3d_hint_dismissed';

interface VenueBookingViewProps {
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  bookedSeatIds: string[];
  customerRawPhone?: string;
  onChangeShowtime: (showtime: string) => void;
  onBack: () => void;
  onWatchMovieClip?: (event: EventItem) => void;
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
  onWatchMovieClip,
  onBookingConfirmed,
  onBookingUpdated,
  onCancelBooking,
}: VenueBookingViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [serverBookedIds, setServerBookedIds] = useState<string[]>([]);
  const [cloudBookedIds, setCloudBookedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [sceneReady, setSceneReady] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [gestureHintOpen, setGestureHintOpen] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(HINT_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [activePreset, setActivePreset] = useState<'overview' | 'front' | 'seat' | 'section' | null>(
    'overview'
  );
  const [activeTierKey, setActiveTierKey] = useState<string | null>(null);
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

  useEffect(() => {
    if (viewMode !== '3d' || webglError) return;
    setSceneReady(false);
    const fallbackTimer = window.setTimeout(() => setSceneReady(true), 3000);
    return () => window.clearTimeout(fallbackTimer);
  }, [event.id, venueChoice.id, viewMode, webglError]);

  const dismissGestureHint = () => {
    setGestureHintOpen(false);
    try {
      window.localStorage.setItem(HINT_STORAGE_KEY, '1');
    } catch {
      // ignore storage failure
    }
  };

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
    setActiveTierKey(null);
    setActivePreset('overview');
    setCameraCommand((prev) => ({ mode: 'overview', seq: prev.seq + 1 }));
    onChangeShowtime(nextShowtime);
  };

  const handleCameraPreset = (
    mode: 'overview' | 'front' | 'reset' | 'section' | 'seat' | 'zoomIn' | 'zoomOut',
    arg?: string
  ) => {
    if (mode === 'seat') {
      const targetSeatId = arg ?? selectedSeats[selectedSeats.length - 1]?.id;
      if (!targetSeatId) return;
      setViewMode('3d');
      setSeatedSeatId(targetSeatId);
      setActiveTierKey(null);
      setActivePreset('seat');
      setMobileSheetOpen(false);
      setCameraCommand((prev) => ({ mode: 'seat', seatId: targetSeatId, seq: prev.seq + 1 }));
      return;
    }

    if (mode === 'section' && arg) {
      setViewMode('3d');
      setSeatedSeatId(null);
      setActivePreset('section');
      setActiveTierKey(arg);
      setCameraCommand((prev) => ({ mode: 'section', tierKey: arg, seq: prev.seq + 1 }));
      return;
    }

    if (mode === 'overview' || mode === 'front' || mode === 'reset') {
      setSeatedSeatId(null);
      setActiveTierKey(null);
      setActivePreset(mode === 'reset' ? 'overview' : mode);
    }
    setCameraCommand((prev) => ({ mode, seq: prev.seq + 1 }));
  };

  const handleLeaveSeat = () => {
    handleCameraPreset('overview');
  };

  const isSeatedMode = activePreset === 'seat' && seatedSeatId !== null;
  const venueShortName = venueChoice.name.split('·')[0].trim();

  useEffect(() => {
    if (paymentModalOpen || issuedTicket) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isSeatedMode) {
        handleLeaveSeat();
      } else if (mobileSheetOpen) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paymentModalOpen, issuedTicket, isSeatedMode, mobileSheetOpen]);

  const handleBookingSuccess = (confirmed: ConfirmedBooking) => {
    onBookingConfirmed(confirmed);
    setServerBookedIds((prev) =>
      Array.from(new Set([...prev, ...confirmed.seats.map((s) => s.id)]))
    );
    setSelectedIds([]);
    setSeatedSeatId(null);
    setActiveTierKey(null);
    setMobileSheetOpen(false);
    setPaymentModalOpen(false);
    setIssuedTicket(confirmed);
    setActivePreset('overview');
    setCameraCommand((prev) => ({ mode: 'overview', seq: prev.seq + 1 }));
  };

  return (
    <div className="fixed inset-0 z-10 h-[100dvh] w-full overflow-hidden bg-[#070a12]">
      {viewMode === '3d' && !webglError ? (
        <VenueViewport
          event={event}
          venueChoice={venueChoice}
          seats={displaySeats}
          cameraCommand={cameraCommand}
          onToggleSeat={handleToggleSeat}
          onUserOrbit={() => {
            setActivePreset(null);
            setActiveTierKey(null);
          }}
          onSceneReady={() => setSceneReady(true)}
          onWebGLError={(reason) => {
            setWebglError(reason);
            setSceneReady(true);
            setViewMode('2d');
          }}
        />
      ) : (
        <SeatMap2D
          event={event}
          venueChoice={venueChoice}
          seats={displaySeats}
          tiers={tiers}
          seatedSeatId={seatedSeatId}
          onToggleSeat={handleToggleSeat}
          onBestAvailable={handleBestAvailable}
          onSwitchTo3D={webglError ? undefined : () => setViewMode('3d')}
          onViewIn3D={webglError ? undefined : (seatId) => handleCameraPreset('seat', seatId)}
          webglUnavailableReason={webglError}
        />
      )}

      {viewMode === '3d' && !webglError && !sceneReady && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-[15] flex flex-col items-center justify-center bg-[#070a12]/80 text-white backdrop-blur-xs"
        >
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" aria-hidden="true" />
          <p className="mt-3 font-display text-sm font-bold text-white">
            Preparing 3D {venueNoun}...
          </p>
          <p className="mt-1 text-xs text-slate-300">
            Loading {displaySeats.length} interactive seats
          </p>
        </div>
      )}

      {viewMode === '3d' && !webglError && sceneReady && gestureHintOpen && !isSeatedMode && (
        <div
          role="note"
          className="pointer-events-auto fixed left-1/2 top-20 z-20 flex w-[calc(100vw-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-[#0e1526]/95 px-3.5 py-2 text-xs text-slate-100 shadow-xl lg:left-[calc((100vw-384px)/2)] lg:top-24"
        >
          <span className="leading-snug">
            <strong className="text-amber-300">Tip:</strong> Drag to rotate · Pinch or scroll to zoom · Tap a blue seat
          </span>
          <button
            type="button"
            onClick={dismissGestureHint}
            aria-label="Dismiss 3D controls tip"
            className="inline-flex h-7 shrink-0 items-center justify-center rounded-lg bg-white/10 px-2 text-[11px] font-bold text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <header className="pointer-events-none fixed left-2.5 right-2.5 top-2.5 z-20 lg:left-6 lg:right-auto lg:top-5 lg:max-w-[calc(100vw-408px)]">
        <div className="flex items-start gap-2 sm:gap-3">
          <button
            type="button"
            data-testid="back-to-events-btn"
            onClick={onBack}
            className="pointer-events-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-bold text-slate-900 whitespace-nowrap shadow-lg hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Events</span>
          </button>

          <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 text-slate-900 shadow-lg sm:flex-initial sm:px-4 sm:py-2.5">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-sm font-bold tracking-tight text-slate-950 sm:text-lg leading-tight truncate">
                {event.title}
              </h1>
              <div className="flex shrink-0 items-center gap-1.5">
                {event.venueType === 'cinema' && onWatchMovieClip && (
                  <button
                    type="button"
                    data-testid="booking-watch-clip-btn"
                    onClick={() => onWatchMovieClip(event)}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Play className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    <span>Clip</span>
                  </button>
                )}
                {!webglError && (
                  <button
                    type="button"
                    data-testid="toggle-view-mode-mobile"
                    onClick={() => setViewMode((m) => (m === '3d' ? '2d' : '3d'))}
                    className="inline-flex lg:hidden min-h-[30px] shrink-0 items-center gap-1 rounded-lg bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                  >
                    {viewMode === '3d' ? (
                      <>
                        <Grid2x2 className="h-3 w-3 text-sky-300" aria-hidden="true" />
                        <span>2D Map</span>
                      </>
                    ) : (
                      <>
                        <View className="h-3 w-3 text-amber-300" aria-hidden="true" />
                        <span>3D View</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-700 sm:mt-1 sm:text-xs truncate">
              <span className="truncate font-semibold text-slate-900">{venueShortName}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="hidden sm:inline font-medium text-slate-700 shrink-0">
                {event.dateLabel}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
              <span className="font-mono font-semibold text-rose-700 shrink-0">{showtime}</span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
              <span
                id="available-count-label"
                className="hidden sm:inline tabular-nums text-slate-700 shrink-0"
              >
                {availableCount} / {displaySeats.length} open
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

      {viewMode === '3d' && !webglError && (
        <CameraPresetBar
          activePreset={activePreset}
          activeTierKey={activeTierKey}
          tiers={tiers}
          isSeatedMode={isSeatedMode}
          seatedSeatId={seatedSeatId}
          hasSelectedSeats={selectedSeats.length > 0}
          overviewLabel={camLabels.overview}
          frontLabel={camLabels.front}
          sightlineLabel={camLabels.sightline}
          hallOrGround={venueChoice.hallOrGround}
          onPreset={(mode, tierKey) => handleCameraPreset(mode, tierKey)}
          onLeaveSeat={handleLeaveSeat}
          onSwitchTo2D={() => setViewMode('2d')}
        />
      )}

      <BookingSidebar
        venueChoice={venueChoice}
        eventDateLabel={event.dateLabel}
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
      <div className="fixed bottom-0 left-0 right-0 z-20 flex flex-col gap-2 px-2.5 pt-2 pb-safe lg:hidden">
        {viewMode === '3d' && !webglError && (
          <div
            role="region"
            aria-label="Mobile camera controls"
            className="flex flex-col gap-1.5 rounded-2xl border border-white/15 bg-[#0e1526]/95 p-1.5 shadow-xl"
          >
            {tiers.length > 0 && !isSeatedMode && (
              <div className="flex items-center gap-1 overflow-x-auto px-0.5">
                {tiers.map((tier) => {
                  const active = activePreset === 'section' && activeTierKey === tier.key;
                  return (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() => handleCameraPreset('section', tier.key)}
                      aria-pressed={active}
                      className={`min-h-[30px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        active ? 'bg-amber-400 text-slate-950' : 'bg-white/8 text-slate-200'
                      }`}
                    >
                      {tier.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                aria-pressed={activePreset === 'overview'}
                onClick={() => handleCameraPreset('overview')}
                className={`min-h-[38px] flex-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  activePreset === 'overview' ? 'bg-sky-600 text-white' : 'text-slate-200'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                aria-pressed={activePreset === 'front'}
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
                  className="inline-flex min-h-[38px] flex-[1.5] items-center justify-center gap-1 rounded-xl bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 whitespace-nowrap"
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
                    className={`inline-flex min-h-[38px] flex-[1.15] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                      selectedSeats.length === 0
                        ? 'text-slate-400 opacity-60'
                        : 'text-amber-300 bg-amber-500/20'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>POV</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => handleCameraPreset('zoomIn')}
                    className="inline-flex h-[38px] w-[36px] shrink-0 items-center justify-center rounded-xl text-slate-200 bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => handleCameraPreset('zoomOut')}
                    className="inline-flex h-[38px] w-[36px] shrink-0 items-center justify-center rounded-xl text-slate-200 bg-white/10"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Reset camera"
                    onClick={() => handleCameraPreset('reset')}
                    className="inline-flex h-[38px] w-[36px] shrink-0 items-center justify-center rounded-xl text-slate-200 bg-white/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {mobileSheetOpen && (
          <div className="flex max-h-[46dvh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between bg-[#0e1526] px-4 py-3 text-white">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white truncate">
                  {venueChoice.name}
                </p>
                <p className="text-[11px] text-slate-200 truncate">
                  {event.dateLabel} · {availableCount} / {displaySeats.length} seats open
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Collapse seat list"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200"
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
                    aria-pressed={st === showtime}
                    onClick={() => handleSwitchShowtime(st)}
                    className={`min-h-[36px] rounded-lg px-3 py-1 font-mono text-xs font-semibold whitespace-nowrap ${
                      st === showtime ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-700 tabular-nums">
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
                  Tap any blue seat in the {viewMode === '3d' ? `3D ${venueNoun}` : '2D map'} or pick Best Seat below.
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
          className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-slate-900 shadow-2xl"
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
