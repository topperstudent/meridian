import { ArrowRight, Film, MapPin, Music, Play, Trophy } from 'lucide-react';
import type { EventCategory, EventItem } from '../../data/events';
import { formatINR, getEventLowestPrice, type NearbyVenueItem } from '../../utils/bookingLogic';
import EventPoster from './EventPoster';

interface EventCardProps {
  event: EventItem;
  nearest?: NearbyVenueItem;
  onWatchMovieClip: (event: EventItem) => void;
  onOpenVenuePicker: (event: EventItem) => void;
}

function getDisplayCategoryLabel(category: EventCategory): string {
  if (
    category === 'Football' ||
    category === 'Cricket' ||
    category === 'Basketball' ||
    category === 'Tennis' ||
    category === 'Badminton' ||
    category === 'Volleyball' ||
    category === 'Kabaddi'
  ) {
    return `Sports · ${category}`;
  }
  return category;
}

function CategoryIcon({ category }: { category: EventCategory }) {
  if (category === 'Movies') return <Film className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />;
  if (category === 'Football') return <Trophy className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
  if (category === 'Cricket' || category === 'Tennis' || category === 'Volleyball') {
    return <Trophy className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />;
  }
  if (category === 'Basketball' || category === 'Kabaddi') {
    return <Trophy className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />;
  }
  if (category === 'Badminton') {
    return <Trophy className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />;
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
  if (
    category === 'Football' ||
    category === 'Cricket' ||
    category === 'Badminton' ||
    category === 'Tennis'
  ) {
    return {
      topStripe: 'bg-gradient-to-r from-emerald-600 via-teal-500 to-sky-500',
      buttonClass: 'bg-emerald-600 hover:bg-emerald-500 text-white focus-visible:outline-emerald-600',
      distanceClass: 'text-emerald-700',
      pinClass: 'text-emerald-600',
    };
  }
  if (category === 'Basketball' || category === 'Volleyball' || category === 'Kabaddi') {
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

export default function EventCard({
  event,
  nearest,
  onWatchMovieClip,
  onOpenVenuePicker,
}: EventCardProps) {
  const style = getCategoryStyle(event.category);
  const ctaLabel =
    event.venueType === 'cinema'
      ? 'Nearby Theaters'
      : event.venueType === 'football'
      ? 'Match Grounds'
      : event.venueType === 'cricket'
      ? 'Cricket Stadiums'
      : event.venueType === 'basketball'
      ? 'Hoops Arenas'
      : event.venueType === 'tennis'
      ? 'Tennis Courts'
      : event.venueType === 'badminton'
      ? 'Shuttle Halls'
      : event.venueType === 'volleyball'
      ? 'Volley Arenas'
      : event.venueType === 'kabaddi'
      ? 'Kabaddi Mats'
      : 'Arena Venues';
  const nounSingular =
    event.venueType === 'cinema'
      ? 'theater'
      : event.venueType === 'football'
      ? 'ground'
      : event.venueType === 'cricket'
      ? 'stadium'
      : event.venueType === 'basketball' ||
        event.venueType === 'tennis' ||
        event.venueType === 'badminton' ||
        event.venueType === 'volleyball'
      ? 'court'
      : event.venueType === 'kabaddi'
      ? 'mat arena'
      : 'arena';
  const nounPlural = `${nounSingular}s`;

  return (
    <article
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
            {event.venues.length} {event.venues.length === 1 ? nounSingular : nounPlural}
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
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{event.subtitle}</p>

          {nearest && (
            <div className="mt-3 flex items-start gap-2 text-xs text-slate-700">
              <MapPin
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${style.pinClass}`}
                aria-hidden="true"
              />
              <span>
                {nearest.name} ·{' '}
                <span className={`font-mono font-semibold tabular-nums ${style.distanceClass}`}>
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
            <span className="block text-[11px] font-medium text-slate-600">From</span>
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
}
