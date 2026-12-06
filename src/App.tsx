/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import EventCatalog from './components/EventCatalog';
import type { PartnerSession } from './components/PartnerStudio';
import TopNav, { type AppMode, type CategoryFilter } from './components/TopNav';
import {
  AREA_OPTIONS,
  EVENTS,
  type EventItem,
  type VenueLocationOption,
} from './data/events';
import type { ConfirmedBooking } from './utils/bookingLogic';

const VenueBookingView = lazy(() => import('./components/VenueBookingView'));
const PartnerStudio = lazy(() => import('./components/PartnerStudio'));
const VenuePickerModal = lazy(() => import('./components/VenuePickerModal'));
const MyBookingsModal = lazy(() => import('./components/MyBookingsModal'));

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
  const [appMode, setAppMode] = useState<AppMode>('catalog');
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('All');
  const [areaId, setAreaId] = useState<string>(AREA_OPTIONS[0].id);
  const [pickerEvent, setPickerEvent] = useState<EventItem | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveBookingSession | null>(
    null
  );
  const [bookedBySlot, setBookedBySlot] = useState<Map<string, string[]>>(
    () => new Map()
  );
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [bookingsOpen, setBookingsOpen] = useState(false);

  // Partner / Admin auth token kept strictly in JS memory
  const [partnerToken, setPartnerToken] = useState<string | null>(null);
  const [partnerSession, setPartnerSession] = useState<PartnerSession | null>(null);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.events)) {
        setEvents(data.events);
      }
    } catch {
      // keep initial bundled catalog on transient network error
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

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
    setPartnerToken(null);
    setPartnerSession(null);
  }, []);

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
    setBookings((prev) => [booking, ...prev]);
  }, []);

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
          />

          {appMode === 'catalog' ? (
            <EventCatalog
              events={events}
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
            onChangeShowtime={handleChangeShowtime}
            onBack={() => setActiveSession(null)}
            onBookingConfirmed={handleBookingConfirmed}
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
            onClose={() => setBookingsOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
