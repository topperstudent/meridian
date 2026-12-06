/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, signOut } from 'firebase/auth';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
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
import type { ConfirmedBooking } from './utils/bookingLogic';

const VenueBookingView = lazy(() => import('./components/VenueBookingView'));
const PartnerStudio = lazy(() => import('./components/PartnerStudio'));
const VenuePickerModal = lazy(() => import('./components/VenuePickerModal'));
const MyBookingsModal = lazy(() => import('./components/MyBookingsModal'));
const CustomerAuthModal = lazy(() => import('./components/CustomerAuthModal'));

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
  const [areaId, setAreaId] = useState<string>(AREA_OPTIONS[0].id);
  const [pickerEvent, setPickerEvent] = useState<EventItem | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveBookingSession | null>(null);
  const [bookedBySlot, setBookedBySlot] = useState<Map<string, string[]>>(() => new Map());
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [bookingsOpen, setBookingsOpen] = useState(false);

  // Customer mobile session (screen-based OTP, kept in JS memory)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const [customerAuthOpen, setCustomerAuthOpen] = useState(false);

  // Partner / Admin auth token kept strictly in JS memory
  const [partnerToken, setPartnerToken] = useState<string | null>(null);
  const [partnerSession, setPartnerSession] = useState<PartnerSession | null>(null);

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

  const eventsRef = { current: events };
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

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900">
      {!activeSession && (
        <>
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
              onChangeArea={setAreaId}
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
            onChangeArea={setAreaId}
            onConfirmVenue={handleConfirmVenue}
            onClose={() => setPickerEvent(null)}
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
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
