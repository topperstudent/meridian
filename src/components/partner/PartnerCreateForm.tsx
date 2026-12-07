import { useMemo, useState, type FormEvent } from 'react';
import { Film, Music, Plus, Trophy } from 'lucide-react';
import {
  AREA_OPTIONS,
  type EventCategory,
  type EventItem,
  type VenueStyleKey,
  type VenueVibeKey,
} from '../../data/events';
import { createFirestoreListing, isFirebaseToken } from '../../services/firestoreService';
import { safeFetchJson } from '../../utils/apiClient';
import { isLocalFallbackToken, localCreateListing } from '../../utils/localFallback';
import type { ManagedListingView, PartnerSession } from '../PartnerStudio';

interface PartnerCreateFormProps {
  events: EventItem[];
  authToken: string;
  session: PartnerSession;
  onCreated: (listing: ManagedListingView, nextEvents: EventItem[] | undefined) => void;
  onError: (msg: string) => void;
}

const INPUT_CLASS =
  'mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-950 focus:border-slate-950 focus:outline-none';
const PRICE_INPUT_CLASS =
  'mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-950';

const CATEGORY_PRESETS: Record<
  EventCategory,
  {
    hall: string;
    features: string;
    showtimes: string;
    front: string;
    mid: string;
    vip: string;
    seatCount: string;
    venueStyle: VenueStyleKey;
  }
> = {
  Movies: {
    hall: 'EPIQ Laser · Audi 1',
    features: 'Dolby Atmos · Curved Projection · Royal Recliners',
    showtimes: '17:30, 20:45',
    front: '380',
    mid: '620',
    vip: '1050',
    seatCount: '158',
    venueStyle: 'epiq_slope',
  },
  Football: {
    hall: 'Main Pitch · West Stand',
    features: 'Hybrid Natural Turf · Floodlight Towers · Pitchside VIP',
    showtimes: '19:30 Kick-off',
    front: '800',
    mid: '1600',
    vip: '3400',
    seatCount: '232',
    venueStyle: 'bowl_night',
  },
  Cricket: {
    hall: 'Daylight Oval · 22-Yard Pitch',
    features: 'Daylight Sky Canopy · 360° Bowl · VIP Pavilion',
    showtimes: '14:30 IST, 19:30 IST',
    front: '900',
    mid: '1800',
    vip: '4200',
    seatCount: '240',
    venueStyle: 'cricket_day',
  },
  Basketball: {
    hall: 'Center Court · Hardwood 4D Bowl',
    features: 'Maple Hardwood · 4-Sided Jumbotron · Courtside VIP',
    showtimes: '19:00 Tip-off, 21:15 Tip-off',
    front: '800',
    mid: '1600',
    vip: '3600',
    seatCount: '200',
    venueStyle: 'hoops_dome',
  },
  Tennis: {
    hall: 'Center Court · Blue Hard Surface',
    features: 'Open-Air Canopy Ring · Umpire High-Chair · Baseline VIP',
    showtimes: '18:00 First Serve, 20:30 Night Session',
    front: '950',
    mid: '2100',
    vip: '4600',
    seatCount: '200',
    venueStyle: 'tennis_open',
  },
  Badminton: {
    hall: 'Show Court 1 · Emerald BWF Mat',
    features: 'Draft-Free Indoor Bowl · Overhead Cube · Netline VIP',
    showtimes: '17:30 Session, 20:00 Prime Court',
    front: '700',
    mid: '1450',
    vip: '3100',
    seatCount: '200',
    venueStyle: 'badminton_indoor',
  },
  Volleyball: {
    hall: 'Taraflex Court · Indoor Bowl',
    features: 'Two-Tone Pro Court · Net Antennas · Courtside VIP',
    showtimes: '19:00 First Serve',
    front: '600',
    mid: '1250',
    vip: '2700',
    seatCount: '200',
    venueStyle: 'volleyball_arena',
  },
  Kabaddi: {
    hall: 'Raid Championship Mat · Bowl',
    features: 'Baulk & Bonus Line Mat · Raid Clock Cube · Matside VIP',
    showtimes: '20:00 Raid Kick-off',
    front: '650',
    mid: '1400',
    vip: '3100',
    seatCount: '200',
    venueStyle: 'kabaddi_mat',
  },
  Shows: {
    hall: 'Main Pavilion · Thrust Stage',
    features: '360° Line-Array Audio · VIP Floor Rings · IMAG Wings',
    showtimes: '20:00 Doors',
    front: '650',
    mid: '1300',
    vip: '2600',
    seatCount: '258',
    venueStyle: 'concert_bowl',
  },
};

export default function PartnerCreateForm({
  events,
  authToken,
  session,
  onCreated,
  onError,
}: PartnerCreateFormProps) {
  const [mode, setMode] = useState<'new_event' | 'add_venue'>('new_event');
  const [existingEventId, setExistingEventId] = useState(events[0]?.id ?? '');
  const [category, setCategory] = useState<EventCategory>('Movies');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [venueName, setVenueName] = useState('');
  const [areaId, setAreaId] = useState(AREA_OPTIONS[0].id);
  const [distanceKm, setDistanceKm] = useState('1.5');
  const [hallOrGround, setHallOrGround] = useState(CATEGORY_PRESETS.Movies.hall);
  const [features, setFeatures] = useState(CATEGORY_PRESETS.Movies.features);
  const [vibe, setVibe] = useState<VenueVibeKey>('crimson');
  const [venueStyle, setVenueStyle] = useState<VenueStyleKey>('epiq_slope');
  const [showtimesText, setShowtimesText] = useState(CATEGORY_PRESETS.Movies.showtimes);
  const [seatCount, setSeatCount] = useState(CATEGORY_PRESETS.Movies.seatCount);
  const [priceFront, setPriceFront] = useState(CATEGORY_PRESETS.Movies.front);
  const [priceMid, setPriceMid] = useState(CATEGORY_PRESETS.Movies.mid);
  const [priceVip, setPriceVip] = useState(CATEGORY_PRESETS.Movies.vip);
  const [submitting, setSubmitting] = useState(false);

  const handleCategoryChange = (nextCat: EventCategory) => {
    setCategory(nextCat);
    const preset = CATEGORY_PRESETS[nextCat];
    setHallOrGround(preset.hall);
    setFeatures(preset.features);
    setShowtimesText(preset.showtimes);
    setSeatCount(preset.seatCount);
    setPriceFront(preset.front);
    setPriceMid(preset.mid);
    setPriceVip(preset.vip);
    setVenueStyle(preset.venueStyle);
  };

  const tierLabels = useMemo(() => {
    const targetType =
      mode === 'add_venue'
        ? events.find((e) => e.id === existingEventId)?.venueType ?? 'cinema'
        : category === 'Movies'
        ? 'cinema'
        : category === 'Football'
        ? 'football'
        : category === 'Cricket'
        ? 'cricket'
        : category === 'Basketball'
        ? 'basketball'
        : category === 'Tennis'
        ? 'tennis'
        : category === 'Badminton'
        ? 'badminton'
        : category === 'Volleyball'
        ? 'volleyball'
        : category === 'Kabaddi'
        ? 'kabaddi'
        : 'show';

    if (targetType === 'cinema') return ['Standard (₹)', 'Club (₹)', 'Recliner (₹)'];
    if (targetType === 'football') return ['Upper Stand (₹)', 'Lower (₹)', 'Pitch VIP (₹)'];
    if (targetType === 'cricket') return ['Upper Deck (₹)', 'Lower Bowl (₹)', 'Pavilion VIP (₹)'];
    if (targetType === 'basketball') return ['Upper Deck (₹)', 'Lower Bowl (₹)', 'Courtside (₹)'];
    if (targetType === 'tennis') return ['Upper Ring (₹)', 'Lower Bowl (₹)', 'Baseline VIP (₹)'];
    if (targetType === 'badminton') return ['Upper Deck (₹)', 'Lower Bowl (₹)', 'Netline VIP (₹)'];
    if (targetType === 'volleyball') return ['Upper Deck (₹)', 'Lower Bowl (₹)', 'Courtside (₹)'];
    if (targetType === 'kabaddi') return ['Upper Gallery (₹)', 'Lower Bowl (₹)', 'Matside VIP (₹)'];
    return ['Balcony (₹)', 'Lower Bowl (₹)', 'VIP Floor (₹)'];
  }, [mode, existingEventId, events, category]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onError('');
    setSubmitting(true);

    const parsedShowtimes = showtimesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const payload = {
        mode,
        existingEventId: mode === 'add_venue' ? existingEventId : undefined,
        category,
        title,
        subtitle,
        venueName,
        areaId,
        distanceKm: Number(distanceKm),
        hallOrGround,
        features,
        vibe,
        venueStyle,
        showtimes: parsedShowtimes,
        seatCount: Math.max(40, Math.min(400, Math.round(Number(seatCount) || 160))),
        tierPrices: {
          front: Number(priceFront),
          mid: Number(priceMid),
          vip: Number(priceVip),
        },
      };

      if (isFirebaseToken(authToken)) {
        const fbRes = await createFirestoreListing(session, events, payload);
        setTitle('');
        setSubtitle('');
        setVenueName('');
        onCreated(fbRes.listing, fbRes.events);
        return;
      }

      if (isLocalFallbackToken(authToken)) {
        const localRes = localCreateListing(events, session, payload);
        if (!localRes.ok || !localRes.listing) {
          onError(localRes.error || 'Could not publish listing.');
          return;
        }
        setTitle('');
        setSubtitle('');
        setVenueName('');
        onCreated(localRes.listing, localRes.events);
        return;
      }

      const res = await safeFetchJson<{
        ok?: boolean;
        listing?: ManagedListingView;
        events?: EventItem[];
        error?: string;
      }>('/api/partner/listings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.networkUnreachable) {
        const localRes = localCreateListing(events, session, payload);
        if (!localRes.ok || !localRes.listing) {
          onError(localRes.error || 'Could not publish listing.');
          return;
        }
        setTitle('');
        setSubtitle('');
        setVenueName('');
        onCreated(localRes.listing, localRes.events);
        return;
      }

      if (!res.ok || !res.data?.ok || !res.data.listing) {
        onError(res.error || res.data?.error || 'Could not publish listing.');
        return;
      }

      setTitle('');
      setSubtitle('');
      setVenueName('');
      onCreated(
        res.data.listing,
        Array.isArray(res.data.events) ? res.data.events : undefined
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="create-listing-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5"
    >
      <h2 id="create-listing-heading" className="font-display text-lg font-bold text-slate-950">
        Add Theater, Ground &amp; Tickets
      </h2>
      <p className="mt-0.5 text-xs text-slate-600">
        Publish a brand-new show or add your screen to an existing release.
      </p>

      <div role="group" aria-label="Listing mode" className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setMode('new_event')}
          aria-pressed={mode === 'new_event'}
          className={`min-h-[36px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            mode === 'new_event' ? 'bg-slate-950 text-white' : 'text-slate-700 hover:text-slate-950'
          }`}
        >
          New Movie / Event
        </button>
        <button
          type="button"
          onClick={() => setMode('add_venue')}
          aria-pressed={mode === 'add_venue'}
          className={`min-h-[36px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
            mode === 'add_venue' ? 'bg-slate-950 text-white' : 'text-slate-700 hover:text-slate-950'
          }`}
        >
          Add Screen to Existing
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        {mode === 'new_event' ? (
          <>
            <div>
              <span id="listing-category-label" className="block text-xs font-semibold text-slate-800">Category</span>
              <div role="group" aria-labelledby="listing-category-label" className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {(
                  [
                    'Movies',
                    'Football',
                    'Cricket',
                    'Basketball',
                    'Tennis',
                    'Badminton',
                    'Volleyball',
                    'Kabaddi',
                    'Shows',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={category === cat}
                    onClick={() => handleCategoryChange(cat)}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors cursor-pointer ${
                      category === cat
                        ? 'border-slate-950 bg-slate-950 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat === 'Movies' ? (
                      <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : cat === 'Shows' ? (
                      <Music className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{cat}</span>
                  </button>
                ))}
              </div>

        <div>
          <label htmlFor="listing-venue-style" className="block text-xs font-semibold text-slate-800">
            3D Venue Architecture
          </label>
          <select
            id="listing-venue-style"
            value={venueStyle}
            onChange={(e) => setVenueStyle(e.target.value as VenueStyleKey)}
            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 focus:border-slate-950 focus:outline-none"
          >
            <option value="epiq_slope">Cinema · E-SQUARE EPIQ Slope</option>
            <option value="luxury_dome">Cinema · Luxury Chandelier Dome</option>
            <option value="imax_classic">Cinema · Classic IMAX Multiplex</option>
            <option value="bowl_night">Football · Oval Night Bowl + Golden Arcade</option>
            <option value="box_stadium">Football · Compact 4-Sided Box Stadium</option>
            <option value="cricket_day">Cricket · Open-Sky Daylight Oval</option>
            <option value="hoops_dome">Basketball · Pro Hardwood Arena</option>
            <option value="tennis_open">Tennis · Center Court Hard/Clay Bowl</option>
            <option value="badminton_indoor">Badminton · Emerald Shuttle Indoor Dome</option>
            <option value="volleyball_arena">Volleyball · Taraflex Pro Arena</option>
            <option value="kabaddi_mat">Kabaddi · Pro Raid Mat Arena</option>
            <option value="concert_bowl">Concert · 360° Arena Stage</option>
          </select>
        </div>
            </div>

            <div>
              <label htmlFor="listing-title" className="block text-xs font-semibold text-slate-800">
                {category === 'Movies'
                  ? 'Movie Title'
                  : category === 'Football'
                  ? 'Football Match Fixture (e.g. Goa FC vs Chennaiyin)'
                  : category === 'Cricket'
                  ? 'Cricket Match Fixture (e.g. India vs Australia)'
                  : category === 'Basketball'
                  ? 'Basketball Match (e.g. Mumbai Surge vs Pune Hoop)'
                  : category === 'Tennis'
                  ? 'Tennis Match (e.g. Nagal vs De Minaur)'
                  : category === 'Badminton'
                  ? 'Badminton Tie (e.g. Sindhu vs Yamaguchi)'
                  : category === 'Volleyball'
                  ? 'Volleyball Match (e.g. Bengaluru vs Mumbai)'
                  : category === 'Kabaddi'
                  ? 'Kabaddi Match (e.g. Puneri Paltan vs U Mumba)'
                  : 'Concert / Show Title'}
              </label>
              <input
                id="listing-title"
                data-testid="listing-title-input"
                type="text"
                required
                placeholder={
                  category === 'Movies'
                    ? 'e.g. Chhaava IMAX'
                    : category === 'Football'
                    ? 'e.g. FC Goa vs Odisha FC'
                    : category === 'Cricket'
                    ? 'e.g. IND vs AUS · 2nd T20I'
                    : category === 'Basketball'
                    ? 'e.g. Mumbai Surge vs Bengaluru Ballers'
                    : category === 'Tennis'
                    ? 'e.g. Mumbai Open · Singles Final'
                    : category === 'Badminton'
                    ? 'e.g. India Masters · Show Court 1'
                    : category === 'Volleyball'
                    ? 'e.g. Bengaluru Torpedoes vs Mumbai Meteors'
                    : category === 'Kabaddi'
                    ? 'e.g. U Mumba vs Puneri Paltan'
                    : 'e.g. Arijit Symphony Live'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="listing-subtitle"
                className="block text-xs font-semibold text-slate-800"
              >
                Cast / Event Details
              </label>
              <input
                id="listing-subtitle"
                type="text"
                placeholder="e.g. Hindi · Dolby Atmos · 2h 25m"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </>
        ) : (
          <div>
            <label htmlFor="existing-event" className="block text-xs font-semibold text-slate-800">
              Select Existing Release
            </label>
            <select
              id="existing-event"
              value={existingEventId}
              onChange={(e) => setExistingEventId(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 focus:border-slate-950 focus:outline-none"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.category})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="listing-venue" className="block text-xs font-semibold text-slate-800">
              Theater / Ground Name
            </label>
            <input
              id="listing-venue"
              data-testid="listing-venue-input"
              type="text"
              required
              placeholder="e.g. Regal Luxe · Bandra"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="listing-hall" className="block text-xs font-semibold text-slate-800">
              Screen / Ground Spec
            </label>
            <input
              id="listing-hall"
              data-testid="listing-hall-input"
              type="text"
              required
              value={hallOrGround}
              onChange={(e) => setHallOrGround(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="listing-area" className="block text-xs font-semibold text-slate-800">
              Neighborhood Area
            </label>
            <select
              id="listing-area"
              value={areaId}
              onChange={(e) => setAreaId(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 focus:border-slate-950 focus:outline-none"
            >
              {AREA_OPTIONS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="listing-distance" className="block text-xs font-semibold text-slate-800">
              Distance (km)
            </label>
            <input
              id="listing-distance"
              type="number"
              step="0.1"
              min="0.1"
              max="60"
              required
              value={distanceKm}
              onChange={(e) => setDistanceKm(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm text-slate-950 focus:border-slate-950 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="listing-showtimes"
              className="block text-xs font-semibold text-slate-800"
            >
              Showtimes (comma)
            </label>
            <input
              id="listing-showtimes"
              type="text"
              required
              value={showtimesText}
              onChange={(e) => setShowtimesText(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-950 focus:border-slate-950 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="listing-seat-count"
              className="block text-xs font-semibold text-slate-800"
            >
              Total 3D Seats (40–400)
            </label>
            <input
              id="listing-seat-count"
              data-testid="listing-seat-count-input"
              type="number"
              min={40}
              max={400}
              required
              value={seatCount}
              onChange={(e) => setSeatCount(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm font-bold text-slate-950 focus:border-slate-950 focus:outline-none"
            />
          </div>

          <div>
            <span id="listing-vibe-label" className="block text-xs font-semibold text-slate-800">3D Hall Vibe</span>
            <div role="group" aria-labelledby="listing-vibe-label" className="mt-1 grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'crimson', label: 'Crimson' },
                  { id: 'cobalt', label: 'Cobalt' },
                  { id: 'emerald', label: 'Emerald' },
                ] as const
              ).map((vb) => (
                <button
                  key={vb.id}
                  type="button"
                  aria-pressed={vibe === vb.id}
                  onClick={() => setVibe(vb.id)}
                  className={`min-h-[42px] rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                    vibe === vb.id
                      ? 'border-slate-950 bg-slate-950 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {vb.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-bold text-slate-900">Ticket Tier Prices</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="price-front" className="block text-[11px] font-medium text-slate-700">
                {tierLabels[0]}
              </label>
              <input
                id="price-front"
                data-testid="price-front-input"
                type="number"
                min={100}
                max={25000}
                required
                value={priceFront}
                onChange={(e) => setPriceFront(e.target.value)}
                className={PRICE_INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="price-mid" className="block text-[11px] font-medium text-slate-700">
                {tierLabels[1]}
              </label>
              <input
                id="price-mid"
                data-testid="price-mid-input"
                type="number"
                min={100}
                max={25000}
                required
                value={priceMid}
                onChange={(e) => setPriceMid(e.target.value)}
                className={PRICE_INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="price-vip" className="block text-[11px] font-medium text-slate-700">
                {tierLabels[2]}
              </label>
              <input
                id="price-vip"
                data-testid="price-vip-input"
                type="number"
                min={100}
                max={25000}
                required
                value={priceVip}
                onChange={(e) => setPriceVip(e.target.value)}
                className={PRICE_INPUT_CLASS}
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          data-testid="publish-listing-btn"
          disabled={submitting}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-xs hover:bg-emerald-600 disabled:bg-slate-300 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{submitting ? 'Publishing...' : 'Publish Theater & Tickets'}</span>
        </button>
      </form>
    </section>
  );
}
