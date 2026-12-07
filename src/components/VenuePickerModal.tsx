import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, LocateFixed, MapPin, Sparkles, X } from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../data/events';
import { useDialogA11y } from '../hooks/useDialogA11y';
import {
  CITY_SUGGESTIONS,
  formatINR,
  getNearbyVenuesForEvent,
  getVenueLowestPrice,
} from '../utils/bookingLogic';

interface VenuePickerModalProps {
  event: EventItem | null;
  areaId: string;
  cityQuery: string;
  onChangeCityQuery: (city: string) => void;
  onDetectArea?: () => void;
  detectingArea?: boolean;
  sortBy?: 'nearest' | 'cheapest';
  onChangeSortBy?: (sort: 'nearest' | 'cheapest') => void;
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
  cityQuery,
  onChangeCityQuery,
  onDetectArea,
  detectingArea = false,
  sortBy = 'nearest',
  onChangeSortBy,
  onConfirmVenue,
  onClose,
}: VenuePickerModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [localSort, setLocalSort] = useState<'nearest' | 'cheapest'>(sortBy);
  useEffect(() => {
    setLocalSort(sortBy);
  }, [sortBy]);

  const activeSort = onChangeSortBy ? sortBy : localSort;
  const setSort = (next: 'nearest' | 'cheapest') => {
    if (onChangeSortBy) {
      onChangeSortBy(next);
    } else {
      setLocalSort(next);
    }
  };

  const nearbyVenues = useMemo(() => {
    if (!event) return [];
    const list = getNearbyVenuesForEvent(event, areaId, cityQuery);
    if (activeSort === 'cheapest') {
      return [...list].sort((a, b) => {
        const priceDiff =
          getVenueLowestPrice(a, event.startingPrice) -
          getVenueLowestPrice(b, event.startingPrice);
        if (priceDiff !== 0) return priceDiff;
        return a.distanceKm - b.distanceKm;
      });
    }
    return list;
  }, [event, areaId, cityQuery, activeSort]);

  const [selectedVenueId, setSelectedVenueId] = useState<string>('');
  const [selectedShowtime, setSelectedShowtime] = useState<string>('');

  useEffect(() => {
    if (!event || nearbyVenues.length === 0) return;
    const first = nearbyVenues[0];
    setSelectedVenueId(first.id);
    setSelectedShowtime(first.showtimes[0] ?? event.showtimes[0]);
  }, [event, areaId, cityQuery, nearbyVenues]);

  useDialogA11y({
    isOpen: Boolean(event),
    dialogRef,
    onClose,
  });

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
      ? 'Select Match Ground & City'
      : event.venueType === 'cricket'
      ? 'Select Cricket Stadium & City'
      : event.venueType === 'basketball'
      ? 'Select Basketball Court & City'
      : event.venueType === 'tennis'
      ? 'Select Tennis Court & City'
      : event.venueType === 'badminton'
      ? 'Select Badminton Hall & City'
      : event.venueType === 'volleyball'
      ? 'Select Volleyball Court & City'
      : event.venueType === 'kabaddi'
      ? 'Select Kabaddi Arena & City'
      : 'Nearby Live Arenas';

  const ctaColor =
    event.venueType === 'cinema'
      ? 'bg-rose-600 hover:bg-rose-500 text-white'
      : event.venueType === 'football' ||
        event.venueType === 'cricket' ||
        event.venueType === 'badminton' ||
        event.venueType === 'tennis'
      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
      : event.venueType === 'basketball' ||
        event.venueType === 'volleyball' ||
        event.venueType === 'kabaddi'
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
        ref={dialogRef}
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl focus:outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark Obsidian Header Band */}
        <div className="bg-[#0e1526] text-white">
          <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-white/25" />
          </div>

          <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
            <div className="flex min-w-0 items-center gap-3">
              <img
                src={event.image}
                alt={event.title}
                referrerPolicy="no-referrer"
                className="h-14 w-14 shrink-0 rounded-xl object-cover border border-white/15 sm:w-16"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-amber-300">
                  {headingNoun}
                </p>
                <h2
                  id="venue-picker-title"
                  className="font-display text-base font-bold text-white truncate sm:text-xl"
                >
                  {event.title}
                </h2>
                <p className="text-xs text-slate-300 truncate">
                  {event.dateLabel} · {event.metaLine}
                </p>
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

        {/* Manual City Search & Sort Bar */}
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <MapPin
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rose-600"
                aria-hidden="true"
              />
              <input
                type="text"
                list="meridian-picker-city-list"
                aria-label="Enter city or neighborhood"
                placeholder="Search city / area (e.g. Pune, Mumbai)..."
                value={cityQuery}
                onChange={(e) => onChangeCityQuery(e.target.value)}
                className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white pl-8 pr-8 text-base text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-xs"
              />
              {cityQuery.trim().length > 0 && (
                <button
                  type="button"
                  aria-label="Clear city filter"
                  onClick={() => onChangeCityQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <datalist id="meridian-picker-city-list">
                {CITY_SUGGESTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            {onDetectArea && (
              <button
                type="button"
                onClick={onDetectArea}
                disabled={detectingArea}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 whitespace-nowrap hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
              >
                <LocateFixed className={`h-3.5 w-3.5 ${detectingArea ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{detectingArea ? 'Locating...' : 'GPS'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600">
              Sort venues by:
            </span>
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setSort('nearest')}
                aria-pressed={activeSort === 'nearest'}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  activeSort === 'nearest' ? 'bg-slate-950 text-white' : 'text-slate-600'
                }`}
              >
                Nearest
              </button>
              <button
                type="button"
                onClick={() => setSort('cheapest')}
                aria-pressed={activeSort === 'cheapest'}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  activeSort === 'cheapest' ? 'bg-emerald-700 text-white' : 'text-slate-600'
                }`}
              >
                Cheapest
              </button>
            </div>
          </div>
        </div>

        {/* Nearby Venues List */}
        <div className="light-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
          {nearbyVenues.map((venue, idx) => {
            const isSelected = activeVenue?.id === venue.id;
            const lowestVenuePrice = getVenueLowestPrice(venue, event.startingPrice);
            return (
              <div
                key={venue.id}
                data-testid={`venue-option-${venue.id}`}
                className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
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
                          {activeSort === 'cheapest' ? 'Cheapest' : 'Best Match'}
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
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        From {formatINR(lowestVenuePrice)}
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
                        className={`min-h-[42px] rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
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
                    className="ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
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
          <div className="border-t border-slate-200 bg-slate-50 px-4 pt-3.5 pb-safe sm:px-6 sm:pb-4">
            <button
              type="button"
              data-testid="open-3d-venue-btn"
              onClick={() => onConfirmVenue(event, activeVenue, activeShowtime)}
              className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-sm active:scale-[0.99] transition-all cursor-pointer ${ctaColor}`}
            >
              <span className="truncate">
                Open Seat Map · {activeVenue.name.split('·')[0].trim()} ({activeShowtime})
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
