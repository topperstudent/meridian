import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Film,
  LocateFixed,
  MapPin,
  Music,
  Navigation,
  Play,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import {
  AREA_OPTIONS,
  type EventCategory,
  type EventItem,
} from '../data/events';
import {
  formatINR,
  getAreaOption,
  getEventLowestPrice,
  getNearbyVenuesForEvent,
  sortEventsByArea,
} from '../utils/bookingLogic';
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

function getDisplayCategoryLabel(category: EventCategory): string {
  if (category === 'Football') return 'Sports · Football';
  if (category === 'Basketball') return 'Sports · Basketball';
  return category;
}

function CategoryIcon({ category }: { category: EventCategory }) {
  if (category === 'Movies') {
    return <Film className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />;
  }
  if (category === 'Football') {
    return <Trophy className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
  }
  if (category === 'Basketball') {
    return <Trophy className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />;
  }
  return <Music className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />;
}

function getCategoryStyle(category: EventCategory) {
  if (category === 'Movies') {
    return {
      topStripe: 'bg-gradient-to-r from-rose-600 via-orange-500 to-amber-500',
      buttonClass: 'bg-rose-600 hover:bg-rose-500 text-white focus-visible:outline-rose-600',
      distanceClass: 'text-rose-700',
      pinClass: 'text-rose-600',
    };
  }
  if (category === 'Football') {
    return {
      topStripe: 'bg-gradient-to-r from-emerald-600 via-teal-500 to-sky-500',
      buttonClass: 'bg-emerald-600 hover:bg-emerald-500 text-white focus-visible:outline-emerald-600',
      distanceClass: 'text-emerald-700',
      pinClass: 'text-emerald-600',
    };
  }
  if (category === 'Basketball') {
    return {
      topStripe: 'bg-gradient-to-r from-orange-500 via-amber-500 to-rose-600',
      buttonClass: 'bg-orange-600 hover:bg-orange-500 text-white focus-visible:outline-orange-600',
      distanceClass: 'text-orange-700',
      pinClass: 'text-orange-600',
    };
  }
  return {
    topStripe: 'bg-gradient-to-r from-blue-600 via-indigo-500 to-amber-500',
    buttonClass: 'bg-blue-600 hover:bg-blue-500 text-white focus-visible:outline-blue-600',
    distanceClass: 'text-blue-700',
    pinClass: 'text-blue-600',
  };
}

function EventPoster({
  src,
  alt,
  aspectClass,
  priority = false,
  width,
  height,
}: {
  src: string;
  alt: string;
  aspectClass: string;
  priority?: boolean;
  width: number;
  height: number;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${aspectClass} w-full bg-gradient-to-br from-slate-900 via-slate-800 to-rose-950 flex items-center justify-center`}
      >
        <Film className="h-10 w-10 text-slate-300" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${aspectClass} w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]`}
    />
  );
}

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
      {/* Subtle Multi-Hue Daylight Atmospheric Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-16 h-[360px] bg-[radial-gradient(ellipse_80%_65%_at_20%_-10%,rgba(225,29,72,0.08),transparent_55%),radial-gradient(ellipse_70%_60%_at_80%_-10%,rgba(37,99,235,0.08),transparent_55%)]"
      />

      <main className="relative mx-auto max-w-7xl px-3 pb-20 pt-4 sm:px-6 sm:pt-7 lg:px-8">
        {/* Mobile Category Tabs + Crisp White Area Bar + Search Input */}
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

          {/* Neighborhood / City Area Bar + Auto-Detect + Sort */}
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
              <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                {areaStatusNote}
              </span>
            )}
          </div>

          {/* Sort + Event & Venue Search */}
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

        {/* Sport Differentiation Sub-Filters when Sports is Active */}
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

        {/* High-Contrast Dark Obsidian Hero Showcase on All Events */}
        {showFeaturedHero && featuredEvent && (
          <section
            aria-label="Featured premiere"
            className="group relative mb-12 overflow-hidden rounded-2xl bg-[#0e1526] text-white shadow-xl ring-1 ring-slate-900/10"
          >
            <div className="h-1 w-full bg-gradient-to-r from-rose-500 via-amber-400 to-blue-500" />
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="relative lg:col-span-7 overflow-hidden">
                <EventPoster
                  src={featuredEvent.image}
                  alt={`${featuredEvent.title} feature artwork`}
                  aspectClass="aspect-[16/9] lg:h-full lg:aspect-auto"
                  priority
                  width={1120}
                  height={625}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0e1526] via-[#0e1526]/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-[#0e1526]"
                />
              </div>

              <div className="relative flex flex-col justify-between p-4 sm:p-8 lg:col-span-5 lg:p-10">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-300">
                    <Film className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    <span>
                      Featured Premiere · {featuredEvent.venues.length}{' '}
                      {featuredEvent.venues.length === 1 ? 'Nearby Theater' : 'Nearby Theaters'}
                    </span>
                  </div>

                  <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
                    {featuredEvent.title}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    {featuredEvent.subtitle}
                  </p>

                  <div className="mt-5 space-y-2 text-xs font-medium text-slate-200">
                    {featuredNearest && (
                      <div className="flex items-center gap-2 text-slate-100">
                        <MapPin
                          className="h-3.5 w-3.5 text-rose-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Nearest: {featuredNearest.name} (
                          {featuredNearest.distanceKm.toFixed(1)} km from{' '}
                          {areaOption.shortLabel})
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-slate-300">
                      <Calendar className="h-3.5 w-3.5 text-slate-300 shrink-0" aria-hidden="true" />
                      <span>
                        {featuredEvent.dateLabel} · {featuredEvent.metaLine}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-5">
                  <div>
                    <span className="block text-xs text-slate-300">Tickets from</span>
                    <span className="font-mono text-xl font-bold text-white tabular-nums">
                      {formatINR(getEventLowestPrice(featuredEvent))}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {featuredEvent.venueType === 'cinema' && (
                      <button
                        type="button"
                        data-testid={`watch-clip-${featuredEvent.id}`}
                        onClick={() => onWatchMovieClip(featuredEvent)}
                        className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-bold text-white whitespace-nowrap hover:bg-white/20 transition-colors cursor-pointer"
                      >
                        <Play className="h-4 w-4 text-amber-300" aria-hidden="true" />
                        <span>Watch Clip</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`select-event-${featuredEvent.id}`}
                      onClick={() => onOpenVenuePicker(featuredEvent)}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white whitespace-nowrap shadow-md hover:bg-rose-500 active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                    >
                      <span>Find Nearby Theaters</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Crisp Light Editorial Events Grid */}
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
            <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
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
            {gridEvents.map((event) => {
              const nearest = getNearbyVenuesForEvent(event, areaId)[0];
              const style = getCategoryStyle(event.category);
              const ctaLabel =
                event.venueType === 'cinema'
                  ? 'Nearby Theaters'
                  : event.venueType === 'football'
                  ? 'Match Grounds'
                  : event.venueType === 'basketball'
                  ? 'Hoops Arenas'
                  : 'Arena Venues';
              const nounSingular =
                event.venueType === 'cinema'
                  ? 'theater'
                  : event.venueType === 'football'
                  ? 'ground'
                  : event.venueType === 'basketball'
                  ? 'court'
                  : 'arena';
              const nounPlural = `${nounSingular}s`;

              return (
                <article
                  key={event.id}
                  data-testid={`event-card-${event.id}`}
                  className="group min-w-0 flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
                >
                  <div className={`h-1 w-full ${style.topStripe}`} />
                  <div className="relative overflow-hidden bg-slate-900">
                    <EventPoster
                      src={event.image}
                      alt={`${event.title} poster`}
                      aspectClass="aspect-[4/3]"
                      width={760}
                      height={568}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent"
                    />
                    <div className="absolute bottom-3 left-4 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-white">
                      <CategoryIcon category={event.category} />
                      <span>{getDisplayCategoryLabel(event.category)}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-100 font-medium">
                        {event.venues.length}{' '}
                        {event.venues.length === 1 ? nounSingular : nounPlural}
                      </span>
                    </div>

                    {event.venueType === 'cinema' && (
                      <button
                        type="button"
                        data-testid={`watch-clip-${event.id}`}
                        onClick={() => onWatchMovieClip(event)}
                        className="absolute right-3 top-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/25 bg-slate-950/80 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-xs hover:bg-rose-600 transition-colors cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>Watch Clip</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                    <div>
                      <h3 className="font-display text-xl font-bold tracking-tight text-slate-950">
                        {event.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                        {event.subtitle}
                      </p>

                      {nearest && (
                        <div className="mt-3 flex items-start gap-2 text-xs text-slate-700">
                          <MapPin
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${style.pinClass}`}
                            aria-hidden="true"
                          />
                          <span>
                            {nearest.name} ·{' '}
                            <span
                              className={`font-mono font-semibold tabular-nums ${style.distanceClass}`}
                            >
                              {nearest.distanceKm.toFixed(1)} km away
                            </span>
                          </span>
                        </div>
                      )}

                      <p className="mt-1.5 text-xs text-slate-600">
                        {event.dateLabel} · {event.metaLine}
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <div>
                        <span className="block text-[11px] font-medium text-slate-600">
                          From
                        </span>
                        <span className="font-mono text-lg font-bold text-slate-950 tabular-nums">
                          {formatINR(getEventLowestPrice(event))}
                        </span>
                      </div>

                      <button
                        type="button"
                        data-testid={`select-event-${event.id}`}
                        onClick={() => onOpenVenuePicker(event)}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold whitespace-nowrap shadow-xs active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${style.buttonClass}`}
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
          )}
        </section>
      </main>
    </div>
  );
}
