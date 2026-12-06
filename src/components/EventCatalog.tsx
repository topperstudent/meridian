import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Film,
  MapPin,
  Music,
  Navigation,
  Trophy,
} from 'lucide-react';
import {
  AREA_OPTIONS,
  type EventCategory,
  type EventItem,
} from '../data/events';
import {
  formatINR,
  getAreaOption,
  getNearbyVenuesForEvent,
  sortEventsByArea,
} from '../utils/bookingLogic';
import type { CategoryFilter } from './TopNav';

interface EventCatalogProps {
  events: EventItem[];
  activeCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  areaId: string;
  onChangeArea: (areaId: string) => void;
  onOpenVenuePicker: (event: EventItem) => void;
}

const MOBILE_FILTERS: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'All', label: 'All Events' },
  { value: 'Movies', label: 'Movies' },
  { value: 'Football', label: 'Football' },
  { value: 'Shows', label: 'Shows' },
];

function CategoryIcon({ category }: { category: EventCategory }) {
  if (category === 'Movies') {
    return <Film className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />;
  }
  if (category === 'Football') {
    return <Trophy className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
  }
  return <Music className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />;
}

function EventPoster({
  src,
  alt,
  aspectClass,
}: {
  src: string;
  alt: string;
  aspectClass: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${aspectClass} w-full bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950/50 flex items-center justify-center`}
      >
        <Film className="h-10 w-10 text-slate-600" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${aspectClass} w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]`}
    />
  );
}

export default function EventCatalog({
  events,
  activeCategory,
  onSelectCategory,
  areaId,
  onChangeArea,
  onOpenVenuePicker,
}: EventCatalogProps) {
  const areaOption = useMemo(() => getAreaOption(areaId), [areaId]);

  const orderedEvents = useMemo(
    () => sortEventsByArea(events, areaId),
    [events, areaId]
  );

  const featuredEvent =
    events.find((e) => e.featured) ?? orderedEvents[0];
  const featuredNearest = getNearbyVenuesForEvent(featuredEvent, areaId)[0];

  const gridEvents =
    activeCategory === 'All'
      ? orderedEvents.filter((e) => e.id !== featuredEvent.id)
      : orderedEvents.filter((e) => e.category === activeCategory);

  const gridColsClass =
    gridEvents.length === 1
      ? 'grid-cols-1 max-w-2xl'
      : gridEvents.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="relative">
      {/* Atmospheric Ambient Venue Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[440px] bg-[radial-gradient(ellipse_75%_60%_at_50%_-10%,rgba(245,158,11,0.14),rgba(14,165,233,0.06)_50%,transparent_80%)]"
      />

      <main className="relative mx-auto max-w-7xl px-4 pb-20 pt-5 sm:px-6 sm:pt-7 lg:px-8">
        {/* Mobile Category Tabs + Nearby Area Strip */}
        <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden">
            {MOBILE_FILTERS.map((f) => {
              const isActive = activeCategory === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => onSelectCategory(f.value)}
                  aria-pressed={isActive}
                  className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Neighborhood / City Area Bar */}
          <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-white/10 bg-[#0b101c]/90 px-3 py-2 sm:px-4">
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-400">
              <Navigation className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Your Area:</span>
            </span>
            <div className="flex items-center gap-1.5">
              {AREA_OPTIONS.map((area) => {
                const active = area.id === areaId;
                return (
                  <button
                    key={area.id}
                    type="button"
                    data-testid={`area-btn-${area.id}`}
                    onClick={() => onChangeArea(area.id)}
                    aria-pressed={active}
                    className={`min-h-[36px] shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                        : 'text-slate-300 hover:bg-white/6 hover:text-white border border-transparent'
                    }`}
                  >
                    {area.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Hero Showcase on All Events */}
        {activeCategory === 'All' && (
          <section
            aria-label="Featured premiere"
            className="group relative mb-12 overflow-hidden rounded-2xl border border-white/12 bg-[#0b101c] shadow-2xl"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="relative lg:col-span-7 overflow-hidden">
                <EventPoster
                  src={featuredEvent.image}
                  alt={`${featuredEvent.title} feature artwork`}
                  aspectClass="aspect-[16/9] lg:h-full lg:aspect-auto"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b101c] via-[#0b101c]/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-[#0b101c]"
                />
              </div>

              <div className="relative flex flex-col justify-between p-5 sm:p-8 lg:col-span-5 lg:p-10">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-400">
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Featured Premiere · {featuredEvent.venues.length} Nearby Theaters</span>
                  </div>

                  <h1 className="mt-2.5 font-display text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
                    {featuredEvent.title}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {featuredEvent.subtitle}
                  </p>

                  <div className="mt-5 space-y-2 text-xs font-medium text-slate-400">
                    {featuredNearest && (
                      <div className="flex items-center gap-2 text-slate-200">
                        <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                        <span>
                          Nearest: {featuredNearest.name} ({featuredNearest.distanceKm.toFixed(1)} km from{' '}
                          {areaOption.shortLabel})
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                      <span>{featuredEvent.metaLine}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
                  <div>
                    <span className="block text-xs text-slate-400">Tickets from</span>
                    <span className="font-mono text-xl font-bold text-slate-50 tabular-nums">
                      {formatINR(featuredEvent.startingPrice)}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-testid={`select-event-${featuredEvent.id}`}
                    onClick={() => onOpenVenuePicker(featuredEvent)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 whitespace-nowrap hover:bg-amber-400 active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                  >
                    <span>Find Nearby Theaters</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Events Grid Section */}
        <section aria-labelledby="catalog-heading">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="catalog-heading"
                className="font-display text-2xl font-bold tracking-tight text-slate-50"
              >
                {activeCategory === 'All'
                  ? `Showing Near ${areaOption.shortLabel}`
                  : `${activeCategory} Near ${areaOption.shortLabel}`}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Choose a theater, match ground, or live arena nearby to explore its 3D interior &amp; human-eye seat view.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {gridEvents.length} {gridEvents.length === 1 ? 'listing' : 'listings'}
            </span>
          </div>

          <div className={`grid gap-6 ${gridColsClass}`}>
            {gridEvents.map((event) => {
              const nearest = getNearbyVenuesForEvent(event, areaId)[0];
              const ctaLabel =
                event.venueType === 'cinema'
                  ? 'Nearby Theaters'
                  : event.venueType === 'football'
                  ? 'Match Grounds'
                  : 'Arena Venues';

              return (
                <article
                  key={event.id}
                  data-testid={`event-card-${event.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b101c] transition-colors hover:border-white/22"
                >
                  <div className="relative overflow-hidden">
                    <EventPoster
                      src={event.image}
                      alt={`${event.title} poster`}
                      aspectClass="aspect-[4/3]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b101c] via-transparent to-transparent"
                    />
                    <div className="absolute bottom-3 left-4 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-100">
                      <CategoryIcon category={event.category} />
                      <span>{event.category}</span>
                      <span aria-hidden="true" className="text-slate-500">·</span>
                      <span className="text-slate-300 font-medium normal-case tracking-normal">
                        {event.venues.length}{' '}
                        {event.venueType === 'cinema'
                          ? 'theaters'
                          : event.venueType === 'football'
                          ? 'grounds'
                          : 'arenas'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <h3 className="font-display text-xl font-bold tracking-tight text-slate-50">
                        {event.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                        {event.subtitle}
                      </p>

                      {nearest && (
                        <div className="mt-3 flex items-start gap-2 text-xs text-slate-300">
                          <MapPin
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                            aria-hidden="true"
                          />
                          <span>
                            {nearest.name} ·{' '}
                            <span className="font-mono text-amber-300 tabular-nums">
                              {nearest.distanceKm.toFixed(1)} km away
                            </span>
                          </span>
                        </div>
                      )}

                      <p className="mt-1.5 text-xs text-slate-400">
                        {event.dateLabel} · {event.metaLine}
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                      <div>
                        <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                          From
                        </span>
                        <span className="font-mono text-lg font-bold text-slate-50 tabular-nums">
                          {formatINR(event.startingPrice)}
                        </span>
                      </div>

                      <button
                        type="button"
                        data-testid={`select-event-${event.id}`}
                        onClick={() => onOpenVenuePicker(event)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 whitespace-nowrap hover:bg-amber-400 active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                      >
                        <span>{ctaLabel}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
