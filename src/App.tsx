/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import EventCatalog from './components/EventCatalog';
import MyBookingsModal from './components/MyBookingsModal';
import TopNav, { type CategoryFilter } from './components/TopNav';
import VenueBookingView from './components/VenueBookingView';
import VenuePickerModal from './components/VenuePickerModal';
import {
  AREA_OPTIONS,
  EVENTS,
  type EventItem,
  type VenueLocationOption,
} from './data/events';
import type { ConfirmedBooking } from './utils/bookingLogic';

interface ActiveBookingSession {
  event: EventItem;
  venue: VenueLocationOption;
  showtime: string;
}

export default function App() {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('All');
  const [areaId, setAreaId] = useState<string>(AREA_OPTIONS[0].id);
  const [pickerEvent, setPickerEvent] = useState<EventItem | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveBookingSession | null>(
    null
  );
  const [bookedBySlot, setBookedBySlot] = useState<Record<string, string[]>>({});
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [bookingsOpen, setBookingsOpen] = useState(false);

  const handleConfirmVenue = (
    event: EventItem,
    venue: VenueLocationOption,
    showtime: string
  ) => {
    setPickerEvent(null);
    setActiveSession({ event, venue, showtime });
  };

  const handleChangeShowtime = (showtime: string) => {
    setActiveSession((prev) => (prev ? { ...prev, showtime } : prev));
  };

  const handleBookingConfirmed = (booking: ConfirmedBooking) => {
    const venuePart = booking.venueId ?? booking.venueName;
    const slotKey = `${booking.eventId}::${venuePart}::${booking.showtime}`;
    const newSeatIds = booking.seats.map((s) => s.id);
    setBookedBySlot((prev) => {
      const existing = prev[slotKey] ?? [];
      return {
        ...prev,
        [slotKey]: Array.from(new Set([...existing, ...newSeatIds])),
      };
    });
    setBookings((prev) => [booking, ...prev]);
  };

  const activeSlotKey = activeSession
    ? `${activeSession.event.id}::${activeSession.venue.id}::${activeSession.showtime}`
    : '';

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900">
      {!activeSession && (
        <>
          <TopNav
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            bookingCount={bookings.length}
            onOpenBookings={() => setBookingsOpen(true)}
          />
          <EventCatalog
            events={EVENTS}
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            areaId={areaId}
            onChangeArea={setAreaId}
            onOpenVenuePicker={(ev) => setPickerEvent(ev)}
          />
        </>
      )}

      {activeSession && (
        <VenueBookingView
          event={activeSession.event}
          venueChoice={activeSession.venue}
          showtime={activeSession.showtime}
          bookedSeatIds={bookedBySlot[activeSlotKey] ?? []}
          onChangeShowtime={handleChangeShowtime}
          onBack={() => setActiveSession(null)}
          onBookingConfirmed={handleBookingConfirmed}
        />
      )}

      <VenuePickerModal
        event={pickerEvent}
        areaId={areaId}
        onChangeArea={setAreaId}
        onConfirmVenue={handleConfirmVenue}
        onClose={() => setPickerEvent(null)}
      />

      <MyBookingsModal
        isOpen={bookingsOpen}
        bookings={bookings}
        onClose={() => setBookingsOpen(false)}
      />
    </div>
  );
}
