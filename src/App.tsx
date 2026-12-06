/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, signOut } from 'firebase/auth';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { CustomerSession } from './components/CustomerAuthModal';
import EventCatalog from './components/EventCatalog';
import type { PartnerSession } from './components/PartnerStudio';
import TopNav, { type AppMode, type CategoryFilter } from './components/TopNav';
import {
  AREA_OPTIONS,
  EVENTS,
  type EventItem,
  type VenueLocationOption,
} from './data/events';
import { auth } from './firebase';
import {
  cancelFirestoreBooking,
  ensureFirebaseUserSession,
  fetchLiveFirestoreEvents,
  fetchUserBookingsFromFirestore,
  FIREBASE_TOKEN_PREFIX,
  isFirebaseToken,
  persistFirestoreBooking,
} from './services/firestoreService';
import { safeFetchJson } from './utils/apiClient';
import {
  detectNearestAreaFromCoords,
  type ConfirmedBooking,
} from './utils/bookingLogic';

const VenueBookingView = lazy(() => import('./components/VenueBookingView'));
const PartnerStudio = lazy(() => import('./components/PartnerStudio'));
const VenuePickerModal = lazy(() => import('./components/VenuePickerModal'));
const MyBookingsModal = lazy(() => import('./components/MyBookingsModal'));
const CustomerAuthModal = lazy(() => import('./components/CustomerAuthModal'));
const MovieClipModal = lazy(() => import('./components/MovieClipModal'));
const TicketVerifyView = lazy(() => import('./components/TicketVerifyView'));

const AREA_STORAGE_KEY = 'meridian_area_id_v1';

interface VerifyRouteState {
  bookingId: string;
  code: string;
}

function parseVerifyRouteFromLocation(): VerifyRouteState | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const pathMatch = window.location.pathname.match(/^\/verify\/([A-Za-z0-9-]+)\/?$/);
    if (pathMatch) {
      return {
        bookingId: decodeURIComponent(pathMatch[1]),
        code: params.get('code') ?? '',
      };
    }
    const queryBooking = params.get('verify');
    if (queryBooking && queryBooking.trim().length > 0) {
      return {
        bookingId: queryBooking.trim(),
        code: params.get('code') ?? '',
      };
    }
  } catch {
    return null;
  }
  return null;
}

function readInitialAreaId(): string {
  try {
    const saved = window.localStorage.getItem(AREA_STORAGE_KEY);
    if (saved && AREA_OPTIONS.some((a) => a.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return AREA_OPTIONS[0].id;
}

interface ActiveBookingSession {
  event: EventItem;
  venue: VenueLocationOption;
  showtime: string;
}

function ViewLoadingFallback() {
  return (
    <div
      className="flex min-h-[60vh] items-center justify-center bg-[#f4f6fb] px-4"
      role="status"
      aria-live="polite"
    >
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm font-semibold text-slate-700 shadow-sm">
        Loading workspace...
      </div>
    </div>
  );
}

export default function App() {
  const [events, setEvents] = useState<EventItem[]>(EVENTS);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [appMode, setAppMode] = useState<AppMode>('catalog');
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('All');
  const [areaId, setAreaId] = useState<string>(readInitialAreaId);
  const [manualAreaPinned, setManualAreaPinned] = useState(false);
  const [detectingArea, setDetectingArea] = useState(false);
  const [areaStatusNote, setAreaStatusNote] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'nearest' | 'cheapest'>('nearest');
  const [clipEvent, setClipEvent] = useState<EventItem | null>(null);
  const [pickerEvent, setPickerEvent] = useState<EventItem | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveBookingSession | null>(null);
  const [bookedBySlot, setBookedBySlot] = useState<Map<string, string[]>>(() => new Map());
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [bookingsOpen, setBookingsOpen] = useState(false);
  const [verifyRoute, setVerifyRoute] = useState<VerifyRouteState | null>(
    parseVerifyRouteFromLocation
  );

  useEffect(() => {
    const onPopState = () => setVerifyRoute(parseVerifyRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Customer mobile session (screen-based OTP, kept in JS memory)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const [customerAuthOpen, setCustomerAuthOpen] = useState(false);

  // Partner / Admin auth token kept strictly in JS memory
  const [partnerToken, setPartnerToken] = useState<string | null>(null);
  const [partnerSession, setPartnerSession] = useState<PartnerSession | null>(null);

  const handleManualAreaChange = useCallback((nextAreaId: string) => {
    setAreaId(nextAreaId);
    setManualAreaPinned(true);
    setAreaStatusNote(null);
    try {
      window.localStorage.setItem(AREA_STORAGE_KEY, nextAreaId);
    } catch {
      // ignore storage errors
    }
  }, []);

  const detectAreaFromBrowser = useCallback(
    (opts?: { silentOnDeny?: boolean }) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!opts?.silentOnDeny) {
          setAreaStatusNote('GPS unavailable — pick your area above');
        }
        return;
      }

      setDetectingArea(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const match = detectNearestAreaFromCoords(
            pos.coords.latitude,
            pos.coords.longitude
          );
          setAreaId(match.area.id);
          setManualAreaPinned(false);
          setAreaStatusNote(`Located: ${match.area.shortLabel}`);
          try {
            window.localStorage.setItem(AREA_STORAGE_KEY, match.area.id);
          } catch {
            // ignore
          }
          setDetectingArea(false);
        },
        () => {
          setDetectingArea(false);
          if (!opts?.silentOnDeny) {
            setAreaStatusNote('Location denied — select your area manually');
          }
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
      );
    },
    []
  );

  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true);
    let baseList = EVENTS;
    try {
      const res = await fetch('/api/catalog');
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && Array.isArray(data.events)) {
          baseList = data.events;
        }
      }
    } catch {
      // keep initial bundled catalog on transient network error
    }

    try {
      const merged = await fetchLiveFirestoreEvents(baseList);
      setEvents(merged);
    } catch {
      setEvents(baseList);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const eventsRef = useRef(events);
  eventsRef.current = events;

  const mergeBookings = useCallback((incoming: ConfirmedBooking[]) => {
    if (incoming.length === 0) return;
    setBookings((prev) => {
      const byId = new Map(prev.map((b) => [b.bookingId, b]));
      for (const b of incoming) {
        byId.set(b.bookingId, b);
      }
      return Array.from(byId.values());
    });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) return;
      try {
        const session = await ensureFirebaseUserSession(user);
        setPartnerToken((prev) => prev ?? `${FIREBASE_TOKEN_PREFIX}${user.uid}`);
        setPartnerSession((prev) => prev ?? session);

        const cloudBookings = await fetchUserBookingsFromFirestore(user.uid, eventsRef.current);
        mergeBookings(cloudBookings);
      } catch {
        // ignore background auth sync error; UI remains interactive
      }
    });
    return unsubscribe;
  }, [mergeBookings]);

  const hydrateCustomerBookings = useCallback(
    async (token: string) => {
      const res = await safeFetchJson<{ ok?: boolean; bookings?: ConfirmedBooking[] }>(
        '/api/customer/bookings',
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok && res.data?.ok && Array.isArray(res.data.bookings)) {
        mergeBookings(res.data.bookings);
      }
    },
    [mergeBookings]
  );

  const handleSelectCategory = useCallback((cat: CategoryFilter) => {
    setAppMode('catalog');
    setActiveCategory(cat);
  }, []);

  const handleConfirmVenue = useCallback(
    (event: EventItem, venue: VenueLocationOption, showtime: string) => {
      setPickerEvent(null);
      setActiveSession({ event, venue, showtime });
    },
    []
  );

  const handlePartnerSignOut = useCallback(() => {
    if (isFirebaseToken(partnerToken) || auth.currentUser) {
      void signOut(auth);
    }
    setPartnerToken(null);
    setPartnerSession(null);
  }, [partnerToken]);

  const handleCatalogUpdated = useCallback((nextEvents: EventItem[]) => {
    setEvents(nextEvents);
  }, []);

  const handlePreviewIn3D = useCallback(
    (eventId: string, venueId: string) => {
      const ev = events.find((e) => e.id === eventId);
      const v = ev?.venues.find((ven) => ven.id === venueId);
      if (!ev || !v) return;
      setActiveSession({
        event: ev,
        venue: v,
        showtime: v.showtimes[0] ?? ev.showtimes[0],
      });
    },
    [events]
  );

  const handleChangeShowtime = useCallback((showtime: string) => {
    setActiveSession((prev) => (prev ? { ...prev, showtime } : prev));
  }, []);

  const handleBookingConfirmed = useCallback((booking: ConfirmedBooking) => {
    const venuePart = booking.venueId ?? booking.venueName;
    const slotKey = `${booking.eventId}::${venuePart}::${booking.showtime}`;
    const newSeatIds = booking.seats.map((s) => s.id);
    setBookedBySlot((prev) => {
      const next = new Map(prev);
      const existing = next.get(slotKey) ?? [];
      next.set(slotKey, Array.from(new Set([...existing, ...newSeatIds])));
      return next;
    });
    setBookings((prev) => [booking, ...prev.filter((b) => b.bookingId !== booking.bookingId)]);

    if (auth.currentUser) {
      void persistFirestoreBooking(auth.currentUser.uid, booking).catch(() => {});
    }
  }, []);

  const handleBookingUpdated = useCallback((updated: ConfirmedBooking) => {
    setBookings((prev) =>
      prev.map((b) => (b.bookingId === updated.bookingId ? updated : b))
    );
  }, []);

  const releaseLocalBookedSeats = useCallback((booking: ConfirmedBooking) => {
    const venuePart = booking.venueId ?? booking.venueName;
    const slotKey = `${booking.eventId}::${venuePart}::${booking.showtime}`;
    const cancelSet = new Set(booking.seats.map((s) => s.id));
    setBookedBySlot((prev) => {
      const next = new Map(prev);
      const existing = next.get(slotKey) ?? [];
      next.set(
        slotKey,
        existing.filter((sid) => !cancelSet.has(sid))
      );
      return next;
    });
  }, []);

  const handleCancelBooking = useCallback(
    async (booking: ConfirmedBooking): Promise<{ ok: boolean; error?: string }> => {
      if (booking.isDemo && booking.passSignature?.startsWith('DEMO-')) {
        const updated: ConfirmedBooking = {
          ...booking,
          paymentStatus: 'cancelled',
          cancelledAt: new Date().toISOString(),
        };
        handleBookingUpdated(updated);
        releaseLocalBookedSeats(booking);
        if (auth.currentUser) {
          void cancelFirestoreBooking(booking).catch(() => {});
        }
        return { ok: true };
      }

      if (!customerSession?.token) {
        setCustomerAuthOpen(true);
        return {
          ok: false,
          error: 'Please sign in with your booking mobile number (screen OTP) to cancel this ticket.',
        };
      }

      const res = await safeFetchJson<{
        ok?: boolean;
        booking?: ConfirmedBooking;
        error?: string;
      }>(`/api/bookings/${encodeURIComponent(booking.bookingId)}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerSession.token}`,
        },
      });

      if (!res.ok || !res.data?.ok) {
        return {
          ok: false,
          error: res.error || res.data?.error || 'Could not cancel this booking.',
        };
      }

      const updated = res.data.booking ?? {
        ...booking,
        paymentStatus: 'cancelled' as const,
        cancelledAt: new Date().toISOString(),
      };
      handleBookingUpdated(updated);
      releaseLocalBookedSeats(booking);
      if (auth.currentUser) {
        void cancelFirestoreBooking(booking).catch(() => {});
      }
      return { ok: true };
    },
    [customerSession?.token, handleBookingUpdated, releaseLocalBookedSeats]
  );

  const activeSlotKey = activeSession
    ? `${activeSession.event.id}::${activeSession.venue.id}::${activeSession.showtime}`
    : '';

  const handleExitVerifyView = useCallback(() => {
    setVerifyRoute(null);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState(null, '', '/');
    }
  }, []);

  if (verifyRoute) {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <TicketVerifyView
          initialBookingId={verifyRoute.bookingId}
          initialCode={verifyRoute.code}
          onBackToCatalog={handleExitVerifyView}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900">
      {!activeSession && (
        <>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-slate-950 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-xl"
          >
            Skip to main content
          </a>
          <TopNav
            appMode={appMode}
            activeCategory={activeCategory}
            onSelectCategory={handleSelectCategory}
            onSelectPartnerMode={() => setAppMode('partner')}
            bookingCount={bookings.length}
            onOpenBookings={() => setBookingsOpen(true)}
            customerMaskedPhone={customerSession?.maskedPhone ?? null}
            onOpenCustomerAuth={() => setCustomerAuthOpen(true)}
            onCustomerSignOut={() => setCustomerSession(null)}
          />

          {appMode === 'catalog' ? (
            <EventCatalog
              events={events}
              loading={catalogLoading}
              activeCategory={activeCategory}
              onSelectCategory={handleSelectCategory}
              areaId={areaId}
              onChangeArea={handleManualAreaChange}
              sortBy={sortBy}
              onChangeSortBy={setSortBy}
              onDetectArea={() => detectAreaFromBrowser({ silentOnDeny: false })}
              detectingArea={detectingArea}
              areaStatusNote={areaStatusNote}
              onWatchMovieClip={(ev) => setClipEvent(ev)}
              onOpenVenuePicker={(ev) => setPickerEvent(ev)}
              onOpenPartnerStudio={() => setAppMode('partner')}
            />
          ) : (
            <Suspense fallback={<ViewLoadingFallback />}>
              <PartnerStudio
                events={events}
                authToken={partnerToken}
                session={partnerSession}
                onAuthenticated={(token, session) => {
                  setPartnerToken(token);
                  setPartnerSession(session);
                }}
                onSignOut={handlePartnerSignOut}
                onCatalogUpdated={handleCatalogUpdated}
                onPreviewIn3D={handlePreviewIn3D}
                onBackToCatalog={() => setAppMode('catalog')}
              />
            </Suspense>
          )}
        </>
      )}

      {activeSession && (
        <Suspense fallback={<ViewLoadingFallback />}>
          <VenueBookingView
            event={activeSession.event}
            venueChoice={activeSession.venue}
            showtime={activeSession.showtime}
            bookedSeatIds={bookedBySlot.get(activeSlotKey) ?? []}
            customerRawPhone={customerSession?.rawPhone ?? ''}
            onChangeShowtime={handleChangeShowtime}
            onBack={() => setActiveSession(null)}
            onWatchMovieClip={(ev) => setClipEvent(ev)}
            onBookingConfirmed={handleBookingConfirmed}
            onBookingUpdated={handleBookingUpdated}
            onCancelBooking={handleCancelBooking}
          />
        </Suspense>
      )}

      {pickerEvent && (
        <Suspense fallback={null}>
          <VenuePickerModal
            event={pickerEvent}
            areaId={areaId}
            onChangeArea={handleManualAreaChange}
            onDetectArea={() => detectAreaFromBrowser({ silentOnDeny: false })}
            detectingArea={detectingArea}
            sortBy={sortBy}
            onChangeSortBy={setSortBy}
            onConfirmVenue={handleConfirmVenue}
            onClose={() => setPickerEvent(null)}
          />
        </Suspense>
      )}

      {clipEvent && (
        <Suspense fallback={null}>
          <MovieClipModal
            event={clipEvent}
            onClose={() => setClipEvent(null)}
            onBookMovie={
              activeSession
                ? undefined
                : (ev) => {
                    setClipEvent(null);
                    setPickerEvent(ev);
                  }
            }
          />
        </Suspense>
      )}

      {bookingsOpen && (
        <Suspense fallback={null}>
          <MyBookingsModal
            isOpen={bookingsOpen}
            bookings={bookings}
            customerMaskedPhone={customerSession?.maskedPhone ?? null}
            onOpenCustomerLogin={() => setCustomerAuthOpen(true)}
            onBookingUpdated={handleBookingUpdated}
            onCancelBooking={handleCancelBooking}
            onClose={() => setBookingsOpen(false)}
          />
        </Suspense>
      )}

      {customerAuthOpen && (
        <Suspense fallback={null}>
          <CustomerAuthModal
            isOpen={customerAuthOpen}
            initialPhone={customerSession?.rawPhone ?? ''}
            onClose={() => setCustomerAuthOpen(false)}
            onAuthenticated={(sess) => {
              setCustomerSession(sess);
              void hydrateCustomerBookings(sess.token);
              if (!manualAreaPinned) {
                detectAreaFromBrowser({ silentOnDeny: true });
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
