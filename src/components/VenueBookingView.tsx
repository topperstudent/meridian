import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Grid2x2,
  Loader2,
  Play,
  View,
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
  generateVenueSeats,
  getVenueCameraLabels,
  getVenueTiers,
  type ConfirmedBooking,
  type SeatData,
} from '../utils/bookingLogic';
import BookingSidebar from './booking/BookingSidebar';
import CameraPresetBar from './booking/CameraPresetBar';
import MobileBookingDock from './booking/MobileBookingDock';
import SeatMap2D from './booking/SeatMap2D';

const SecureCheckoutModal = lazy(() => import('./SecureCheckoutModal'));
const TicketPassModal = lazy(() => import('./TicketPassModal'));

interface VenueBookingViewProps {
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  bookedSeatIds: string[];
  myBookedSeatIds?: string[];
  customerRawPhone?: string;
  customerToken?: string | null;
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
  myBookedSeatIds = [],
  customerRawPhone = '',
  customerToken = null,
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
  const [sessionMyBookedIds, setSessionMyBookedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [qualityMode, setQualityMode] = useState<'hd' | 'eco'>('hd');
  const [sceneReady, setSceneReady] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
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

  const refreshServerBookedSeats = useCallback(() => {
    const headers: Record<string, string> = {};
    if (customerToken) {
      headers.Authorization = `Bearer ${customerToken}`;
    }
    fetch(
      `/api/slots/${encodeURIComponent(event.id)}/${encodeURIComponent(
        venueChoice.id
      )}/booked?showtime=${encodeURIComponent(showtime)}`,
      { headers }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && Array.isArray(data.seatIds)) {
          setServerBookedIds(data.seatIds);
          if (customerToken && Array.isArray(data.mySeatIds)) {
            setSessionMyBookedIds(data.mySeatIds);
          }
        }
      })
      .catch(() => {});
  }, [event.id, venueChoice.id, showtime, customerToken]);

  useEffect(() => {
    setSessionMyBookedIds([]);
  }, [slotKey]);

  useEffect(() => {
    let active = true;
    setServerBookedIds([]);
    setCloudBookedIds([]);

    const headers: Record<string, string> = {};
    if (customerToken) {
      headers.Authorization = `Bearer ${customerToken}`;
    }

    fetch(
      `/api/slots/${encodeURIComponent(event.id)}/${encodeURIComponent(
        venueChoice.id
      )}/booked?showtime=${encodeURIComponent(showtime)}`,
      { headers }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.ok && Array.isArray(data.seatIds)) {
          setServerBookedIds(data.seatIds);
          if (customerToken && Array.isArray(data.mySeatIds)) {
            setSessionMyBookedIds(data.mySeatIds);
          }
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
            if (customerToken) {
              refreshServerBookedSeats();
            }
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
  }, [event.id, venueChoice.id, showtime, slotKey, customerToken, refreshServerBookedSeats]);

  const myBookedSet = useMemo(
    () => new Set([...myBookedSeatIds, ...sessionMyBookedIds]),
    [myBookedSeatIds, sessionMyBookedIds]
  );

  const mergedBookedSet = useMemo(
    () => new Set([...bookedSeatIds, ...serverBookedIds, ...cloudBookedIds, ...myBookedSet]),
    [bookedSeatIds, serverBookedIds, cloudBookedIds, myBookedSet]
  );

  // Auto-deselect any seat that just got locked by another user in real time (paused during active checkout)
  useEffect(() => {
    if (paymentModalOpen) return;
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
  }, [mergedBookedSet, paymentModalOpen]);

  useEffect(() => {
    if (paymentModalOpen) {
      void import('./TicketPassModal');
    }
  }, [paymentModalOpen]);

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
      if (myBookedSet.has(seat.id)) {
        return { ...seat, status: 'booked', bookedByMe: true };
      }
      if (seat.status === 'booked') return seat;
      return selSet.has(seat.id) ? { ...seat, status: 'selected' } : seat;
    });
  }, [baseSeats, selectedIds, myBookedSet]);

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
      : event.venueType === 'cricket'
      ? 'cricket stadium'
      : event.venueType === 'tennis'
      ? 'tennis court'
      : event.venueType === 'badminton'
      ? 'badminton hall'
      : event.venueType === 'volleyball'
      ? 'volleyball arena'
      : event.venueType === 'kabaddi'
      ? 'kabaddi arena'
      : 'arena';

  const primaryCtaClass =
    event.venueType === 'cinema'
      ? 'bg-rose-600 hover:bg-rose-500 text-white'
      : event.venueType === 'football' ||
        event.venueType === 'cricket' ||
        event.venueType === 'badminton' ||
        event.venueType === 'tennis'
      ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
      : event.venueType === 'basketball' ||
        event.venueType === 'volleyball' ||
        event.venueType === 'kabaddi'
      ? 'bg-orange-600 hover:bg-orange-500 text-white'
      : 'bg-blue-600 hover:bg-blue-500 text-white';

  useEffect(() => {
    if (viewMode !== '3d' || webglError) return;
    setSceneReady(false);
    const fallbackTimer = window.setTimeout(() => setSceneReady(true), 2200);
    return () => window.clearTimeout(fallbackTimer);
  }, [event.id, venueChoice.id, viewMode, webglError]);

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
    const newlyBookedIds = confirmed.seats.map((s) => s.id);
    onBookingConfirmed(confirmed);
    setServerBookedIds((prev) => Array.from(new Set([...prev, ...newlyBookedIds])));
    setSessionMyBookedIds((prev) => Array.from(new Set([...prev, ...newlyBookedIds])));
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
    <main
      id="main-content"
      tabIndex={-1}
      aria-label={`Seat booking for ${event.title}`}
      className="fixed inset-0 z-10 h-[100dvh] w-full overflow-hidden bg-[#070a12] focus:outline-none"
    >
      {viewMode === '3d' && !webglError ? (
        <VenueViewport
          event={event}
          venueChoice={venueChoice}
          seats={displaySeats}
          cameraCommand={cameraCommand}
          qualityMode={qualityMode}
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
          className="pointer-events-none fixed inset-0 z-[15] flex flex-col items-center justify-center bg-[#070a12]/90 text-white"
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

      <header className="pointer-events-none fixed left-2.5 right-2.5 top-2.5 z-20 lg:left-5 lg:right-auto lg:top-4 lg:max-w-[calc(100vw-400px)]">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            data-testid="back-to-events-btn"
            onClick={onBack}
            className="pointer-events-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-bold text-slate-900 whitespace-nowrap shadow-lg hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-slate-900 shadow-lg sm:flex-initial sm:px-3.5 sm:py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold tracking-tight text-slate-950 sm:text-base leading-tight truncate">
                  {event.title}
                </h1>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-700 truncate">
                  <span className="truncate font-semibold text-slate-900">{venueShortName}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono font-semibold text-rose-700 shrink-0">{showtime}</span>
                  <span aria-hidden="true" className="hidden sm:inline text-slate-400">·</span>
                  <span
                    id="available-count-label"
                    className="hidden sm:inline tabular-nums text-slate-600 shrink-0"
                  >
                    {availableCount} open
                  </span>
                </div>
              </div>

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
                        <span>2D</span>
                      </>
                    ) : (
                      <>
                        <View className="h-3 w-3 text-amber-300" aria-hidden="true" />
                        <span>3D</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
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
          qualityMode={qualityMode}
          onToggleQualityMode={() => setQualityMode((q) => (q === 'hd' ? 'eco' : 'hd'))}
          onPreset={(mode, tierKey) => handleCameraPreset(mode, tierKey)}
          onLeaveSeat={handleLeaveSeat}
          onSwitchTo2D={() => setViewMode('2d')}
        />
      )}

      <BookingSidebar
        venueChoice={venueChoice}
        eventDateLabel={event.dateLabel}
        showtime={showtime}
        onChangeShowtime={handleSwitchShowtime}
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

      <MobileBookingDock
        viewMode={viewMode}
        webglError={webglError}
        tiers={tiers}
        activePreset={activePreset}
        isSeatedMode={isSeatedMode}
        seatedSeatId={seatedSeatId}
        selectedSeats={selectedSeats}
        displaySeats={displaySeats}
        availableCount={availableCount}
        venueChoice={venueChoice}
        eventDateLabel={event.dateLabel}
        showtime={showtime}
        venueNoun={venueNoun}
        pricing={pricing}
        primaryCtaClass={primaryCtaClass}
        mobileSheetOpen={mobileSheetOpen}
        qualityMode={qualityMode}
        onToggleQualityMode={() => setQualityMode((q) => (q === 'hd' ? 'eco' : 'hd'))}
        onToggleSheet={() => setMobileSheetOpen((v) => !v)}
        onCloseSheet={() => setMobileSheetOpen(false)}
        onSwitchShowtime={handleSwitchShowtime}
        onPreset={(mode, arg) => handleCameraPreset(mode, arg)}
        onLeaveSeat={handleLeaveSeat}
        onToggleSeat={handleToggleSeat}
        onBestAvailable={handleBestAvailable}
        onProceedToPayment={() => setPaymentModalOpen(true)}
      />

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
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs">
              <div className="flex items-center gap-3 rounded-2xl bg-white px-5 py-4 text-sm font-semibold text-slate-900 shadow-2xl">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" aria-hidden="true" />
                <span>Opening Meridian E-Ticket...</span>
              </div>
            </div>
          }
        >
          <TicketPassModal
            booking={issuedTicket}
            customerToken={customerToken}
            onBookingUpdated={(updated) => {
              setIssuedTicket(updated);
              onBookingUpdated(updated);
            }}
            onCancelBooking={async (b) => {
              const res = await onCancelBooking(b);
              if (res.ok) {
                const cancelledIds = new Set(b.seats.map((s) => s.id));
                setSessionMyBookedIds((prev) => prev.filter((id) => !cancelledIds.has(id)));
                setServerBookedIds((prev) => prev.filter((id) => !cancelledIds.has(id)));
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
    </main>
  );
}
