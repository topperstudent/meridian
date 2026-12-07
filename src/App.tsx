/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, signOut } from 'firebase/auth';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  resolveAreaFromCityInput,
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
const CITY_STORAGE_KEY = 'meridian_user_city_v1';
const CUSTOMER_SESSION_STORAGE_KEY = 'meridian_customer_session_v1';
const BOOKINGS_STORAGE_KEY = 'meridian_my_bookings_v1';
const LOCATION_PROMPT_KEY = 'meridian_location_prompted_v1';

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

function readInitialCityQuery(): string {
  try {
    return window.localStorage.getItem(CITY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function readSavedCustomerSession(): CustomerSession | null {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomerSession>;
    if (
      typeof parsed?.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed?.maskedPhone === 'string' &&
      typeof parsed?.rawPhone === 'string'
    ) {
      return {
        token: parsed.token,
        maskedPhone: parsed.maskedPhone,
        rawPhone: parsed.rawPhone,
        city: typeof parsed.city === 'string' ? parsed.city : '',
      };
    }
  } catch {
    // ignore malformed cache
  }
  return null;
}

function readSavedBookings(): ConfirmedBooking[] {
  try {
    const raw = window.localStorage.getItem(BOOKINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (b): b is ConfirmedBooking =>
          Boolean(b && typeof b.bookingId === 'string' && Array.isArray(b.seats))
      );
    }
  } catch {
    // ignore malformed cache
  }
  return [];
}

function buildSlotMapFromBookings(bookings: ConfirmedBooking[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const b of bookings) {
    if (b.paymentStatus === 'cancelled') continue;
    const venuePart = b.venueId ?? b.venueName;
    const slotKey = `${b.eventId}::${venuePart}::${b.showtime}`;
    const existing = map.get(slotKey) ?? [];
    map.set(slotKey, Array.from(new Set([...existing, ...b.seats.map((s) => s.id)])));
  }
  return map;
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
  const [cityQuery, setCityQuery] = useState<string>(readInitialCityQuery);
  const [showLocationPrompt, setShowLocationPrompt] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(LOCATION_PROMPT_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [manualAreaPinned, setManualAreaPinned] = useState(() => readInitialCityQuery().length > 0);
  const [detectingArea, setDetectingArea] = useState(false);
  const [areaStatusNote, setAreaStatusNote] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'nearest' | 'cheapest'>('nearest');
  const [clipEvent, setClipEvent] = useState<EventItem | null>(null);
  const [pickerEvent, setPickerEvent] = useState<EventItem | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveBookingSession | null>(null);
  const [bookings, setBookings] = useState<ConfirmedBooking[]>(readSavedBookings);
  const [bookedBySlot, setBookedBySlot] = useState<Map<string, string[]>>(() =>
    buildSlotMapFromBookings(readSavedBookings())
  );
  const [bookingsOpen, setBookingsOpen] = useState(false);
  const [verifyRoute, setVerifyRoute] = useState<VerifyRouteState | null>(
    parseVerifyRouteFromLocation
  );

  useEffect(() => {
    const onPopState = () => setVerifyRoute(parseVerifyRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Persisted customer mobile + city session (survives page reloads)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(
    readSavedCustomerSession
  );
  const [customerAuthOpen, setCustomerAuthOpen] = useState(false);

  // Partner / Admin auth token kept strictly in JS memory
  const [partnerToken, setPartnerToken] = useState<string | null>(null);
  const [partnerSession, setPartnerSession] = useState<PartnerSession | null>(null);

  useEffect(() => {
    try {
      if (customerSession) {
        window.localStorage.setItem(CUSTOMER_SESSION_STORAGE_KEY, JSON.stringify(customerSession));
      } else {
        window.localStorage.removeItem(CUSTOMER_SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore storage write failures
    }
  }, [customerSession]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify(bookings.slice(0, 50)));
    } catch {
      // ignore storage write failures
    }
  }, [bookings]);

  const dismissLocationPrompt = useCallback(() => {
    setShowLocationPrompt(false);
    try {
      window.localStorage.setItem(LOCATION_PROMPT_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleManualCityChange = useCallback(
    (nextCity: string) => {
      setCityQuery(nextCity);
      const clean = nextCity.trim();
      if (clean) {
        const matched = resolveAreaFromCityInput(clean);
        setAreaId(matched.id);
        setManualAreaPinned(true);
        try {
          window.localStorage.setItem(AREA_STORAGE_KEY, matched.id);
        } catch {
          // ignore
        }
      } else {
        setManualAreaPinned(false);
      }
      setAreaStatusNote(null);
      try {
        window.localStorage.setItem(CITY_STORAGE_KEY, nextCity);
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  const detectAreaFromBrowser = useCallback(
    (opts?: { silentOnDeny?: boolean }) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!opts?.silentOnDeny) {
          setAreaStatusNote('GPS unavailable — type your city above');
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
          setCityQuery(match.area.city);
          setManualAreaPinned(false);
          setAreaStatusNote(`Located: ${match.area.shortLabel}`);
          dismissLocationPrompt();
          try {
            window.localStorage.setItem(AREA_STORAGE_KEY, match.area.id);
            window.localStorage.setItem(CITY_STORAGE_KEY, match.area.city);
          } catch {
            // ignore
          }
          setDetectingArea(false);
        },
        () => {
          setDetectingArea(false);
          if (!opts?.silentOnDeny) {
            setAreaStatusNote('Location denied — enter your city manually');
          }
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
      );
    },
    [dismissLocationPrompt]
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
    setBookedBySlot((prev) => {
      const next = new Map(prev);
      for (const b of incoming) {
        if (b.paymentStatus === 'cancelled') continue;
        const venuePart = b.venueId ?? b.venueName;
        const slotKey = `${b.eventId}::${venuePart}::${b.showtime}`;
        const existing = next.get(slotKey) ?? [];
        next.set(slotKey, Array.from(new Set([...existing, ...b.seats.map((s) => s.id)])));
      }
      return next;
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
      if (res.status === 401) {
        setCustomerSession(null);
        return;
      }
      if (res.ok && res.data?.ok && Array.isArray(res.data.bookings)) {
        mergeBookings(res.data.bookings);
      }
    },
    [mergeBookings]
  );

  // Automatically hydrate bookings on page load whenever a saved login token exists
  useEffect(() => {
    if (customerSession?.token) {
      void hydrateCustomerBookings(customerSession.token);
    }
  }, [customerSession?.token, hydrateCustomerBookings]);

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

  const activeMyBookedSeatIds = useMemo(() => {
    if (!activeSession) return [];
    const ids = new Set<string>();
    for (const b of bookings) {
      if (b.paymentStatus === 'cancelled') continue;
      if (
        b.eventId === activeSession.event.id &&
        (b.venueId === activeSession.venue.id || b.venueName === activeSession.venue.name) &&
        b.showtime === activeSession.showtime
      ) {
        for (const s of b.seats) ids.add(s.id);
      }
    }
    return Array.from(ids);
  }, [activeSession, bookings]);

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
              cityQuery={cityQuery}
              onChangeCityQuery={handleManualCityChange}
              sortBy={sortBy}
              onChangeSortBy={setSortBy}
              onDetectArea={() => detectAreaFromBrowser({ silentOnDeny: false })}
              detectingArea={detectingArea}
              areaStatusNote={areaStatusNote}
              showLocationPrompt={showLocationPrompt}
              onDismissLocationPrompt={dismissLocationPrompt}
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
            myBookedSeatIds={activeMyBookedSeatIds}
            customerRawPhone={customerSession?.rawPhone ?? ''}
            customerToken={customerSession?.token ?? null}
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
            cityQuery={cityQuery}
            onChangeCityQuery={handleManualCityChange}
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
            customerToken={customerSession?.token ?? null}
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
            initialCity={customerSession?.city || cityQuery}
            onClose={() => setCustomerAuthOpen(false)}
            onAuthenticated={(sess) => {
              setCustomerSession(sess);
              if (sess.city.trim()) {
                handleManualCityChange(sess.city.trim());
              } else if (!manualAreaPinned) {
                detectAreaFromBrowser({ silentOnDeny: true });
              }
              void hydrateCustomerBookings(sess.token);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
