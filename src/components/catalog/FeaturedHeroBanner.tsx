import { ArrowRight, Calendar, Film, MapPin, Play } from 'lucide-react';
import type { AreaOption, EventItem } from '../../data/events';
import { formatINR, getEventLowestPrice, type NearbyVenueItem } from '../../utils/bookingLogic';
import EventPoster from './EventPoster';

interface FeaturedHeroBannerProps {
  featuredEvent: EventItem;
  featuredNearest?: NearbyVenueItem;
  areaOption: AreaOption;
  onWatchMovieClip: (event: EventItem) => void;
  onOpenVenuePicker: (event: EventItem) => void;
}

export default function FeaturedHeroBanner({
  featuredEvent,
  featuredNearest,
  areaOption,
  onWatchMovieClip,
  onOpenVenuePicker,
}: FeaturedHeroBannerProps) {
  return (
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
            <p className="mt-2 text-sm leading-relaxed text-slate-200">{featuredEvent.subtitle}</p>

            <div className="mt-5 space-y-2 text-xs font-medium text-slate-200">
              {featuredNearest && (
                <div className="flex items-center gap-2 text-slate-100">
                  <MapPin className="h-3.5 w-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                  <span>
                    Nearest: {featuredNearest.name} ({featuredNearest.distanceKm.toFixed(1)} km from{' '}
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
  );
}
