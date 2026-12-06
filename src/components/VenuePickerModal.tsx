import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, MapPin, Navigation, Sparkles, X } from 'lucide-react';
import {
  AREA_OPTIONS,
  type EventItem,
  type VenueLocationOption,
} from '../data/events';
import { getNearbyVenuesForEvent } from '../utils/bookingLogic';

interface VenuePickerModalProps {
  event: EventItem | null;
  areaId: string;
  onChangeArea: (areaId: string) => void;
  onConfirmVenue: (
    event: EventItem,
    venue: VenueLocationOption,
    showtime: string
  ) => void;
  onClose: () => void;
}

export default function VenuePickerModal({
  event,
  areaId,
  onChangeArea,
  onConfirmVenue,
  onClose,
}: VenuePickerModalProps) {
  const nearbyVenues = useMemo(
    () => (event ? getNearbyVenuesForEvent(event, areaId) : []),
    [event, areaId]
  );

  const [selectedVenueId, setSelectedVenueId] = useState<string>('');
  const [selectedShowtime, setSelectedShowtime] = useState<string>('');

  useEffect(() => {
    if (!event || nearbyVenues.length === 0) return;
    const first = nearbyVenues[0];
    setSelectedVenueId(first.id);
    setSelectedShowtime(first.showtimes[0] ?? event.showtimes[0]);
  }, [event, areaId, nearbyVenues]);

  if (!event) return null;

  const activeVenue =
    nearbyVenues.find((v) => v.id === selectedVenueId) ?? nearbyVenues[0];
  const activeShowtime =
    activeVenue && activeVenue.showtimes.includes(selectedShowtime)
      ? selectedShowtime
      : activeVenue?.showtimes[0] ?? event.showtimes[0];

  const headingNoun =
    event.venueType === 'cinema'
      ? 'Nearby Theaters & Formats'
      : event.venueType === 'football'
      ? 'Select Match Ground & Area'
      : event.venueType === 'basketball'
      ? 'Select Basketball Court & Area'
      : 'Nearby Live Arenas';

  const ctaColor =
    event.venueType === 'cinema'
      ? 'bg-rose-600 hover:bg-rose-500 text-white'
      : event.venueType === 'football'
      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
      : event.venueType === 'basketball'
      ? 'bg-orange-600 hover:bg-orange-500 text-white'
      : 'bg-blue-600 hover:bg-blue-500 text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="venue-picker-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark Obsidian Header Band */}
        <div className="bg-[#0e1526] text-white">
          <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-white/25" />
          </div>

          <div className="flex items-start justify-between gap-3 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3.5">
              <img
                src={event.image}
                alt={event.title}
                referrerPolicy="no-referrer"
                className="h-14 w-16 shrink-0 rounded-xl object-cover border border-white/15"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-amber-300">
                  {headingNoun}
                </p>
                <h2
                  id="venue-picker-title"
                  className="font-display text-lg font-bold text-white truncate sm:text-xl"
                >
                  {event.title}
                </h2>
                <p className="text-xs text-slate-300 truncate">{event.metaLine}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close venue selector"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Crisp Light Area Switcher Bar */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 sm:px-6">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Navigation className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
              Area:
            </span>
            {AREA_OPTIONS.map((area) => {
              const isActive = area.id === areaId;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => onChangeArea(area.id)}
                  aria-pressed={isActive}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-950 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {area.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Nearby Venues List */}
        <div className="light-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          {nearbyVenues.map((venue, idx) => {
            const isSelected = activeVenue?.id === venue.id;
            return (
              <div
                key={venue.id}
                data-testid={`venue-option-${venue.id}`}
                className={`rounded-2xl border p-4 transition-colors ${
                  isSelected
                    ? 'border-slate-950 bg-slate-50/90 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-slate-950">
                        {venue.name}
                      </h3>
                      {idx === 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Nearest
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-500" aria-hidden="true" />
                        {venue.areaTag}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-rose-700 tabular-nums">
                        {venue.distanceKm.toFixed(1)} km away
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">
                        {venue.hallOrGround}
                      </span>
                      {' · '}
                      {venue.features}
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  {venue.showtimes.map((st) => {
                    const active = isSelected && activeShowtime === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setSelectedVenueId(venue.id);
                          setSelectedShowtime(st);
                        }}
                        aria-pressed={active}
                        className={`min-h-[40px] rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'border-slate-950 bg-slate-950 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    data-testid={`enter-venue-${venue.id}`}
                    onClick={() =>
                      onConfirmVenue(
                        event,
                        venue,
                        venue.showtimes.includes(activeShowtime)
                          ? activeShowtime
                          : venue.showtimes[0]
                      )
                    }
                    className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <span>View 3D Hall</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Sticky Thumb-Zone Primary CTA */}
        {activeVenue && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
            <button
              type="button"
              data-testid="open-3d-venue-btn"
              onClick={() => onConfirmVenue(event, activeVenue, activeShowtime)}
              className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold shadow-sm active:scale-[0.99] transition-all cursor-pointer ${ctaColor}`}
            >
              <span>
                Open 3D Seat Map · {activeVenue.name.split('·')[0].trim()} ({activeShowtime})
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
