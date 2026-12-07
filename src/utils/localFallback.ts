import {
  AREA_OPTIONS,
  EVENTS,
  type EventCategory,
  type EventItem,
  type TierPrices,
  type VenueLocationOption,
  type VenueStyleKey,
  type VenueType,
  type VenueVibeKey,
} from '../data/events';
import type { ManagedListingView, PartnerSession } from '../components/PartnerStudio';
import {
  calculatePricing,
  generateBookingId,
  generateVenueSeats,
  type ConfirmedBooking,
  type PaymentMethodType,
  type SeatData,
} from './bookingLogic';

interface LocalPartnerRecord {
  id: string;
  organizationName: string;
  email: string;
  salt: string;
  passwordHash: string;
}

interface LocalStoreState {
  partners: LocalPartnerRecord[];
  customListings: ManagedListingView[];
  pausedVenueIds: string[];
}

const STORAGE_KEY = 'meridian_local_fallback_v1';
export const LOCAL_TOKEN_PREFIX = 'local.';

function readStore(): LocalStoreState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { partners: [], customListings: [], pausedVenueIds: [] };
    const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
    return {
      partners: Array.isArray(parsed.partners) ? parsed.partners : [],
      customListings: Array.isArray(parsed.customListings) ? parsed.customListings : [],
      pausedVenueIds: Array.isArray(parsed.pausedVenueIds) ? parsed.pausedVenueIds : [],
    };
  } catch {
    return { partners: [], customListings: [], pausedVenueIds: [] };
  }
}

function writeStore(state: LocalStoreState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

async function hashSecret(salt: string, secret: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${secret}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261 >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return h.toString(16);
}

function randomHex(len = 8): string {
  const buf = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < len; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isLocalFallbackToken(token: string | null): boolean {
  return typeof token === 'string' && token.startsWith(LOCAL_TOKEN_PREFIX);
}

export async function localRegisterPartner(input: {
  organizationName: string;
  email: string;
  password: string;
}): Promise<{ ok: boolean; token?: string; session?: PartnerSession; error?: string }> {
  const org = input.organizationName.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (org.length < 2 || org.length > 64) {
    return { ok: false, error: 'Theater or organization name must be 2–64 characters.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  const store = readStore();
  if (store.partners.some((p) => p.email === email)) {
    return {
      ok: false,
      error: 'An organizer account with this email already exists. Please sign in.',
    };
  }

  const id = `ptr_${randomHex(6)}`;
  const salt = randomHex(8);
  const passwordHash = await hashSecret(salt, password);
  store.partners.push({
    id,
    organizationName: org,
    email,
    salt,
    passwordHash,
  });
  writeStore(store);

  const session: PartnerSession = {
    partnerId: id,
    organizationName: org,
    email,
    role: 'partner',
  };
  return {
    ok: true,
    token: `${LOCAL_TOKEN_PREFIX}${id}`,
    session,
  };
}

export async function localLoginPartner(input: {
  email: string;
  password: string;
}): Promise<{ ok: boolean; token?: string; session?: PartnerSession; error?: string }> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  if (!email || !password) {
    return { ok: false, error: 'Email and password are required.' };
  }

  const store = readStore();
  const rec = store.partners.find((p) => p.email === email);
  if (!rec) {
    return { ok: false, error: 'No account found for this email. Please sign up first.' };
  }
  const candidate = await hashSecret(rec.salt, password);
  if (candidate !== rec.passwordHash) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const session: PartnerSession = {
    partnerId: rec.id,
    organizationName: rec.organizationName,
    email: rec.email,
    role: 'partner',
  };
  return {
    ok: true,
    token: `${LOCAL_TOKEN_PREFIX}${rec.id}`,
    session,
  };
}

export function localQuickPartnerAccess(organizationName?: string): {
  ok: boolean;
  token: string;
  session: PartnerSession;
} {
  const cleanOrg = (organizationName || '').trim().slice(0, 64) || 'Meridian Partner Theater';
  const id = `ptr_local_${cleanOrg.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20) || 'hub'}`;
  const session: PartnerSession = {
    partnerId: id,
    organizationName: cleanOrg,
    email: 'partner@meridian.local',
    role: 'partner',
  };
  return {
    ok: true,
    token: `${LOCAL_TOKEN_PREFIX}${id}`,
    session,
  };
}

export function localGetListings(session: PartnerSession): ManagedListingView[] {
  const store = readStore();
  return store.customListings
    .filter((l) => session.role === 'admin' || l.ownerId === session.partnerId)
    .map((l) => ({
      ...l,
      status: store.pausedVenueIds.includes(l.venueId) ? 'paused' : 'live',
    }));
}

export function localCreateListing(
  events: EventItem[],
  session: PartnerSession,
  input: {
    mode: 'new_event' | 'add_venue';
    existingEventId?: string;
    category: EventCategory;
    title: string;
    subtitle: string;
    venueName: string;
    areaId: string;
    distanceKm: number;
    hallOrGround: string;
    features: string;
    vibe: VenueVibeKey;
    venueStyle?: VenueStyleKey;
    showtimes: string[];
    seatCount?: number;
    tierPrices: TierPrices;
  }
): { ok: boolean; listing?: ManagedListingView; events?: EventItem[]; error?: string } {
  const areaObj = AREA_OPTIONS.find((a) => a.id === input.areaId) ?? AREA_OPTIONS[0];
  const venueId = `v_loc_${randomHex(4)}`;
  const distanceKmByArea: Record<string, number> = Object.fromEntries(
    AREA_OPTIONS.map((a, idx) => [
      a.id,
      a.id === areaObj.id
        ? Number(input.distanceKm.toFixed(1))
        : Number((input.distanceKm + 6.5 + idx * 3.1).toFixed(1)),
    ])
  );
  const cleanSeatCount =
    typeof input.seatCount === 'number' && Number.isFinite(input.seatCount)
      ? Math.max(40, Math.min(400, Math.round(input.seatCount)))
      : undefined;

  const newVenue: VenueLocationOption = {
    id: venueId,
    name: input.venueName.trim(),
    areaTag: areaObj.label,
    hallOrGround: input.hallOrGround.trim(),
    features: input.features.trim() || '3D Interactive Sightlines · Verified Seating',
    vibe: input.vibe,
    ...(input.venueStyle ? { venueStyle: input.venueStyle } : {}),
    distanceKmByArea,
    showtimes: input.showtimes.length > 0 ? input.showtimes : ['19:30'],
    ...(cleanSeatCount !== undefined ? { seatCount: cleanSeatCount } : {}),
    tierPrices: input.tierPrices,
    ownerId: session.partnerId,
    ownerName: session.organizationName,
  };

  let eventId = input.existingEventId || '';
  let eventTitle = '';
  let category: EventCategory = input.category;
  let venueType: VenueType =
    category === 'Movies'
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

  const baseEvents = events.length > 0 ? events : EVENTS;
  let nextEvents = [...baseEvents];

  if (input.mode === 'add_venue') {
    const idx = nextEvents.findIndex((e) => e.id === eventId);
    if (idx < 0) {
      return { ok: false, error: 'Target movie or event not found.' };
    }
    const target = nextEvents[idx];
    eventTitle = target.title;
    category = target.category;
    venueType = target.venueType;
    nextEvents[idx] = {
      ...target,
      venues: [newVenue, ...target.venues],
    };
  } else {
    eventId = `ev_loc_${randomHex(4)}`;
    eventTitle = input.title.trim();
    if (eventTitle.length < 2) {
      return { ok: false, error: 'Event title must be at least 2 characters.' };
    }
    const image =
      category === 'Movies'
        ? '/src/assets/images/hero_eetha_cinema_1796533406131.webp'
        : category === 'Football'
        ? '/src/assets/images/football_stadium_night_1796533408139.webp'
        : category === 'Cricket' || category === 'Tennis' || category === 'Kabaddi'
        ? '/src/assets/images/concert_arena_show_1796533408837.webp'
        : category === 'Basketball' || category === 'Badminton' || category === 'Volleyball'
        ? '/src/assets/images/basketball_arena_night_1796548121549.jpg'
        : '/src/assets/images/concert_arena_show_1796533408837.webp';

    const parts = eventTitle.split(/\s+vs\s+/i);
    const matchMeta =
      venueType === 'football' ||
      venueType === 'basketball' ||
      venueType === 'cricket' ||
      venueType === 'tennis' ||
      venueType === 'badminton' ||
      venueType === 'volleyball' ||
      venueType === 'kabaddi'
        ? {
            competition:
              venueType === 'basketball'
                ? 'PRO HARDWOOD SERIES · LIVE FIXTURE'
                : venueType === 'cricket'
                ? 'CRICKET STADIUM SERIES · LIVE FIXTURE'
                : venueType === 'tennis'
                ? 'CENTER COURT TENNIS · LIVE MATCH'
                : venueType === 'badminton'
                ? 'BWF BADMINTON SERIES · SHOW COURT'
                : venueType === 'volleyball'
                ? 'PRO VOLLEYBALL · LIVE MATCH'
                : venueType === 'kabaddi'
                ? 'PRO KABADDI LEAGUE · LIVE RAID'
                : 'MATCHDAY · FLOODLIGHT FIXTURE',
            homeTeam: (parts[0] || 'Home Squad').trim().slice(0, 28),
            awayTeam: (parts[1] || 'Visitors').trim().slice(0, 28),
            homeShort:
              (parts[0] || 'HOME').replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'HOME',
            awayShort:
              (parts[1] || 'AWAY').replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'AWAY',
            homeColor: venueType === 'badminton' ? '#059669' : '#0284c7',
            awayColor:
              venueType === 'basketball' || venueType === 'volleyball'
                ? '#ea580c'
                : venueType === 'cricket'
                ? '#eab308'
                : '#e11d48',
          }
        : undefined;

    const newEvent: EventItem = {
      id: eventId,
      title: eventTitle,
      subtitle: input.subtitle.trim() || `Hosted by ${session.organizationName}`,
      category,
      venueType,
      venueName: newVenue.name,
      city: areaObj.city,
      dateLabel: 'Live Partner Listing · Dec 2026',
      showtimes: newVenue.showtimes,
      image,
      metaLine: `${category} · ${newVenue.hallOrGround} · Listed by ${session.organizationName}`,
      startingPrice: Math.min(input.tierPrices.front, input.tierPrices.mid, input.tierPrices.vip),
      ...(matchMeta ? { matchMeta } : {}),
      venues: [newVenue],
    };
    nextEvents = [newEvent, ...nextEvents];
  }

  const listing: ManagedListingView = {
    venueId,
    eventId,
    eventTitle,
    category,
    venueType,
    venueName: newVenue.name,
    areaTag: areaObj.label,
    hallOrGround: newVenue.hallOrGround,
    features: newVenue.features,
    vibe: newVenue.vibe,
    showtimes: newVenue.showtimes,
    ...(cleanSeatCount !== undefined ? { seatCount: cleanSeatCount } : {}),
    tierPrices: input.tierPrices,
    status: 'live',
    ownerId: session.partnerId,
    ownerName: session.organizationName,
    createdAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
  };

  const store = readStore();
  store.customListings.unshift(listing);
  writeStore(store);

  return { ok: true, listing, events: nextEvents };
}

export function localConfirmDirectBooking(params: {
  event: EventItem;
  venueChoice: VenueLocationOption;
  showtime: string;
  selectedSeats: SeatData[];
  paymentMethod: PaymentMethodType;
  phone: string;
  customerName?: string;
  customerEmail?: string;
}): ConfirmedBooking {
  const slotKey = `${params.event.id}::${params.venueChoice.id}::${params.showtime}`;
  const validSeats = generateVenueSeats(
    params.event.venueType,
    slotKey,
    new Set(),
    params.venueChoice.tierPrices,
    params.venueChoice.seatCount
  );
  const byId = new Map(validSeats.map((s) => [s.id, s]));
  const cappedSeats = params.selectedSeats.slice(0, 10);
  const reserved: SeatData[] = cappedSeats.map((s) => {
    const authSeat = byId.get(s.id) ?? s;
    return { ...authSeat, status: 'booked' };
  });
  const pricing = calculatePricing(reserved);
  const digits = params.phone.replace(/\D/g, '');
  const maskedPhone =
    digits.length >= 4 ? `+91 •••••${digits.slice(-4)}` : 'Demo Pass';

  return {
    bookingId: generateBookingId('MRD'),
    eventId: params.event.id,
    eventTitle: params.event.title,
    eventDateLabel: params.event.dateLabel,
    venueId: params.venueChoice.id,
    venueName: params.venueChoice.name,
    venueAreaTag: params.venueChoice.areaTag,
    venueType: params.event.venueType,
    showtime: params.showtime,
    seats: reserved,
    pricing,
    ...(params.customerName ? { customerName: params.customerName } : {}),
    ...(params.customerEmail ? { customerEmail: params.customerEmail } : {}),
    verifiedPhoneMasked: maskedPhone,
    passSignature: `DEMO-${randomHex(3).toUpperCase()}`,
    paymentMethod: params.paymentMethod,
    paymentStatus: 'demo',
    isDemo: true,
    createdAt: new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

