import { useMemo, useState } from 'react';
import { LocateFixed, Navigation, Search, Trophy, X } from 'lucide-react';
import { AREA_OPTIONS, type EventItem } from '../data/events';
import {
  getAreaOption,
  getNearbyVenuesForEvent,
  sortEventsByArea,
} from '../utils/bookingLogic';
import EventCard from './catalog/EventCard';
import FeaturedHeroBanner from './catalog/FeaturedHeroBanner';
import type { CategoryFilter } from './TopNav';

type SportSubFilter = 'All' | 'Football' | 'Basketball';

interface EventCatalogProps {
  events: EventItem[];
  loading?: boolean;
  activeCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  areaId: string;
  onChangeArea: (areaId: string) => void;
  sortBy: 'nearest' | 'cheapest';
  onChangeSortBy: (sort: 'nearest' | 'cheapest') => void;
  onDetectArea: () => void;
  detectingArea?: boolean;
  areaStatusNote?: string | null;
  onWatchMovieClip: (event: EventItem) => void;
  onOpenVenuePicker: (event: EventItem) => void;
  onOpenPartnerStudio: () => void;
}

const MOBILE_FILTERS: Array<{
  value: CategoryFilter;
  label: string;
  activeClass: string;
}> = [
  { value: 'All', label: 'All Events', activeClass: 'bg-slate-950 text-white' },
  { value: 'Movies', label: 'Movies', activeClass: 'bg-rose-600 text-white' },
  { value: 'Sports', label: 'Sports', activeClass: 'bg-emerald-600 text-white' },
  { value: 'Shows', label: 'Shows', activeClass: 'bg-blue-600 text-white' },
];

export default function EventCatalog({
  events,
  loading = false,
  activeCategory,
  onSelectCategory,
  areaId,
  onChangeArea,
  sortBy,
  onChangeSortBy,
  onDetectArea,
  detectingArea = false,
  areaStatusNote = null,
  onWatchMovieClip,
  onOpenVenuePicker,
  onOpenPartnerStudio,
}: EventCatalogProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sportSubFilter, setSportSubFilter] = useState<SportSubFilter>('All');
  const areaOption = useMemo(() => getAreaOption(areaId), [areaId]);

  const orderedEvents = useMemo(
    () => sortEventsByArea(events, areaId, sortBy),
    [events, areaId, sortBy]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const featuredEvent = events.find((e) => e.featured) ?? orderedEvents[0];
  const featuredNearest = featuredEvent
    ? getNearbyVenuesForEvent(featuredEvent, areaId)[0]
    : undefined;

  const showFeaturedHero =
    activeCategory === 'All' &&
    sortBy === 'nearest' &&
    normalizedSearch.length === 0 &&
    Boolean(featuredEvent);

  const gridEvents = useMemo(() => {
    const matchesSearch = (ev: EventItem): boolean => {
      if (!normalizedSearch) return true;
      const sportText =
        ev.category === 'Football' || ev.category === 'Basketball' ? 'sports' : '';
      if (
        ev.title.toLowerCase().includes(normalizedSearch) ||
        ev.subtitle.toLowerCase().includes(normalizedSearch) ||
        ev.category.toLowerCase().includes(normalizedSearch) ||
        sportText.includes(normalizedSearch) ||
        ev.city.toLowerCase().includes(normalizedSearch) ||
        ev.metaLine.toLowerCase().includes(normalizedSearch)
      ) {
        return true;
      }
      return ev.venues.some(
        (v) =>
          v.name.toLowerCase().includes(normalizedSearch) ||
          v.areaTag.toLowerCase().includes(normalizedSearch) ||
          v.hallOrGround.toLowerCase().includes(normalizedSearch)
      );
    };

    const byCat =
      activeCategory === 'All'
        ? showFeaturedHero && featuredEvent
          ? orderedEvents.filter((e) => e.id !== featuredEvent.id)
          : orderedEvents
        : activeCategory === 'Sports'
        ? orderedEvents.filter((e) => {
            if (e.category !== 'Football' && e.category !== 'Basketball') return false;
            return sportSubFilter === 'All' ? true : e.category === sportSubFilter;
          })
        : orderedEvents.filter((e) => e.category === activeCategory);
    return normalizedSearch ? byCat.filter(matchesSearch) : byCat;
  }, [
    activeCategory,
    featuredEvent,
    normalizedSearch,
    orderedEvents,
    showFeaturedHero,
    sportSubFilter,
  ]);

  const gridColsClass =
    gridEvents.length === 1
      ? 'grid-cols-1 max-w-2xl'
      : gridEvents.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="relative overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-16 h-[360px] bg-[radial-gradient(ellipse_80%_65%_at_20%_-10%,rgba(225,29,72,0.08),transparent_55%),radial-gradient(ellipse_70%_60%_at_80%_-10%,rgba(37,99,235,0.08),transparent_55%)]"
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="relative mx-auto max-w-7xl px-3 pb-20 pt-4 focus:outline-none sm:px-6 sm:pt-7 lg:px-8"
      >
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden">
            {MOBILE_FILTERS.map((f) => {
              const isActive = activeCategory === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => onSelectCategory(f.value)}
                  aria-pressed={isActive}
                  className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? `${f.activeClass} shadow-sm`
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onOpenPartnerStudio}
              className="min-h-[44px] shrink-0 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 whitespace-nowrap cursor-pointer"
            >
              Partner Studio
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:flex-wrap">
            <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white px-3 py-2 shadow-xs sm:px-4">
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Navigation className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                <span>Area:</span>
              </span>
              <button
                type="button"
                data-testid="detect-area-btn"
                onClick={onDetectArea}
                disabled={detectingArea}
                title="Detect nearest neighborhood using browser location"
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 whitespace-nowrap hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
              >
                <LocateFixed className={`h-3.5 w-3.5 ${detectingArea ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{detectingArea ? 'Locating...' : 'Detect'}</span>
              </button>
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
                      className={`min-h-[40px] shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-950 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                      }`}
                    >
                      {area.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {areaStatusNote && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"
              >
                {areaStatusNote}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div
              role="group"
              aria-label="Sort events"
              className="inline-flex shrink-0 items-center rounded-2xl border border-slate-200/90 bg-white p-1 shadow-xs"
            >
              <button
                type="button"
                data-testid="sort-nearest-btn"
                onClick={() => onChangeSortBy('nearest')}
                aria-pressed={sortBy === 'nearest'}
                className={`min-h-[36px] rounded-xl px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  sortBy === 'nearest' ? 'bg-slate-950 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                Nearest
              </button>
              <button
                type="button"
                data-testid="sort-cheapest-btn"
                onClick={() => onChangeSortBy('cheapest')}
                aria-pressed={sortBy === 'cheapest'}
                className={`min-h-[36px] rounded-xl px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  sortBy === 'cheapest' ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                Cheapest
              </button>
            </div>

            <div className="relative w-full lg:w-64">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="catalog-search-input"
                aria-label="Search movies, matches, concerts, or venues"
                placeholder="Search movie, team, or venue..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-[44px] w-full rounded-2xl border border-slate-200/90 bg-white pl-10 pr-10 text-base text-slate-950 shadow-xs placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {activeCategory === 'Sports' && (
          <div
            data-testid="sports-subfilter-bar"
            className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Trophy className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span>Choose Sport:</span>
            </span>
            {(
              [
                { id: 'All', label: 'All Sports', activeClass: 'bg-slate-950 text-white' },
                { id: 'Football', label: 'Football (Pitch)', activeClass: 'bg-emerald-600 text-white' },
                { id: 'Basketball', label: 'Basketball (Court)', activeClass: 'bg-orange-600 text-white' },
              ] as const
            ).map((sub) => {
              const active = sportSubFilter === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  data-testid={`sport-subfilter-${sub.id.toLowerCase()}`}
                  onClick={() => setSportSubFilter(sub.id)}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? `${sub.activeClass} shadow-xs`
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}

        {showFeaturedHero && featuredEvent && (
          <FeaturedHeroBanner
            featuredEvent={featuredEvent}
            featuredNearest={featuredNearest}
            areaOption={areaOption}
            onWatchMovieClip={onWatchMovieClip}
            onOpenVenuePicker={onOpenVenuePicker}
          />
        )}

        <section aria-labelledby="catalog-heading">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="catalog-heading"
                className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
              >
                {normalizedSearch
                  ? `Search Results for "${searchQuery.trim()}"`
                  : activeCategory === 'All'
                  ? `Showing Near ${areaOption.shortLabel}`
                  : activeCategory === 'Sports' && sportSubFilter !== 'All'
                  ? `${sportSubFilter} Near ${areaOption.shortLabel}`
                  : `${activeCategory} Near ${areaOption.shortLabel}`}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                1. Pick a venue &amp; showtime · 2. Choose seats in 3D or 2D · 3. Pay in Test Mode for an instant QR pass.
              </p>
            </div>
            <span
              role="status"
              aria-live="polite"
              className="font-mono text-xs font-semibold text-slate-700 tabular-nums"
            >
              {loading ? 'Syncing venues · ' : ''}
              {gridEvents.length} {gridEvents.length === 1 ? 'listing' : 'listings'}
            </span>
          </div>

          {loading && events.length === 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm animate-pulse"
                >
                  <div className="aspect-[4/3] w-full rounded-xl bg-slate-200" />
                  <div className="mt-4 h-5 w-2/3 rounded bg-slate-200" />
                  <div className="mt-2 h-4 w-full rounded bg-slate-100" />
                  <div className="mt-5 h-10 w-full rounded-xl bg-slate-200" />
                </div>
              ))}
            </div>
          ) : gridEvents.length === 0 ? (
            <div
              data-testid="catalog-empty-state"
              className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs"
            >
              <p className="font-display text-lg font-bold text-slate-900">
                No matching events or venues found
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Try another keyword or clear your active category &amp; search filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  onSelectCategory('All');
                }}
                className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className={`grid gap-5 sm:gap-6 ${gridColsClass}`}>
              {gridEvents.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  nearest={getNearbyVenuesForEvent(event, areaId)[0]}
                  onWatchMovieClip={onWatchMovieClip}
                  onOpenVenuePicker={onOpenVenuePicker}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
