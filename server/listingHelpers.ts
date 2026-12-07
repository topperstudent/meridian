import crypto from 'node:crypto';
import {
  EVENTS,
  type EventCategory,
  type EventItem,
  type TierPrices,
  type VenueStyleKey,
  type VenueType,
  type VenueVibeKey,
} from '../src/data/events.ts';

export interface PartnerAuthSession {
  partnerId: string;
  organizationName: string;
  email: string;
  role: 'partner' | 'admin';
}

export interface PartnerAccountRecord {
  id: string;
  organizationName: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface ManagedListingView {
  venueId: string;
  eventId: string;
  eventTitle: string;
  category: EventCategory;
  venueType: VenueType;
  venueName: string;
  areaTag: string;
  hallOrGround: string;
  features: string;
  vibe: VenueVibeKey;
  venueStyle?: VenueStyleKey;
  showtimes: string[];
  seatCount?: number;
  tierPrices: TierPrices;
  status: 'live' | 'paused';
  ownerId: string;
  ownerName: string;
  distanceKmByArea: Record<string, number>;
  createdAt: string;
}

export interface CreateListingInput {
  mode: 'new_event' | 'add_venue';
  existingEventId?: string;
  category?: EventCategory;
  title?: string;
  subtitle?: string;
  metaLine?: string;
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
  homeTeam?: string;
  awayTeam?: string;
}

export interface UpdateListingInput {
  hallOrGround?: string;
  features?: string;
  vibe?: VenueVibeKey;
  venueStyle?: VenueStyleKey;
  showtimes?: string[];
  seatCount?: number;
  tierPrices?: TierPrices;
  status?: 'live' | 'paused';
}

export interface ListingSnapshotPayload {
  claimedAdminHash?: string | null;
  partners?: PartnerAccountRecord[];
  events?: EventItem[];
  pausedVenueIds?: string[];
  listingMeta?: Array<[string, { ownerId: string; ownerName: string; createdAt: string; eventId: string }]>;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Validate poster URLs strictly against local asset paths or public HTTPS endpoints (SSRF guard). */
export function validateSafePosterUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return !trimmed.includes('..') && !trimmed.includes('//');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return false;
    }
    if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^0\./.test(host)) {
      return false;
    }
    const octets = host.split('.');
    if (octets.length === 4 && octets[0] === '172') {
      const second = Number(octets[1]);
      if (second >= 16 && second <= 31) return false;
    }
    if (host.includes(':')) {
      const lowerHex = host.replace(/^\[|\]$/g, '');
      if (/^(fc|fd|fe80|::1$)/i.test(lowerHex)) return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

export function defaultTiersForVenue(venueType: VenueType): TierPrices {
  if (venueType === 'cinema') return { front: 350, mid: 550, vip: 950 };
  if (venueType === 'football') return { front: 750, mid: 1500, vip: 3200 };
  if (venueType === 'cricket') return { front: 900, mid: 1800, vip: 4200 };
  if (venueType === 'basketball') return { front: 800, mid: 1600, vip: 3600 };
  if (venueType === 'tennis') return { front: 950, mid: 2100, vip: 4600 };
  if (venueType === 'badminton') return { front: 700, mid: 1450, vip: 3100 };
  if (venueType === 'volleyball') return { front: 600, mid: 1250, vip: 2700 };
  if (venueType === 'kabaddi') return { front: 650, mid: 1400, vip: 3100 };
  return { front: 600, mid: 1200, vip: 2500 };
}

export function categoryToVenueType(category: EventCategory): VenueType {
  if (category === 'Movies') return 'cinema';
  if (category === 'Football') return 'football';
  if (category === 'Cricket') return 'cricket';
  if (category === 'Basketball') return 'basketball';
  if (category === 'Tennis') return 'tennis';
  if (category === 'Badminton') return 'badminton';
  if (category === 'Volleyball') return 'volleyball';
  if (category === 'Kabaddi') return 'kabaddi';
  return 'show';
}

export function defaultPosterForCategory(category: EventCategory): string {
  if (category === 'Movies') return '/src/assets/images/hero_eetha_cinema_1796533406131.webp';
  if (category === 'Football') return '/src/assets/images/football_stadium_night_1796533408139.webp';
  if (category === 'Cricket' || category === 'Tennis' || category === 'Kabaddi') {
    return '/src/assets/images/concert_arena_show_1796533408837.webp';
  }
  if (category === 'Basketball' || category === 'Badminton' || category === 'Volleyball') {
    return '/src/assets/images/basketball_arena_night_1796548121549.jpg';
  }
  return '/src/assets/images/concert_arena_show_1796533408837.webp';
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function cloneDefaultEvents(): EventItem[] {
  return EVENTS.map((ev) => ({
    ...ev,
    showtimes: [...ev.showtimes],
    venues: ev.venues.map((v) => ({
      ...v,
      distanceKmByArea: { ...v.distanceKmByArea },
      showtimes: [...v.showtimes],
      tierPrices: v.tierPrices ? { ...v.tierPrices } : defaultTiersForVenue(ev.venueType),
      ownerId: v.ownerId ?? 'platform',
      ownerName: v.ownerName ?? 'Meridian Verified',
    })),
  }));
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const candidate = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (candidate.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidate, storedBuf);
}

export function issuePartnerAuthToken(secret: string, session: PartnerAuthSession): string {
  const payload = {
    ...session,
    exp: Date.now() + 8 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`auth:${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyPartnerAuthToken(
  secret: string,
  authHeader: string | undefined
): PartnerAuthSession | null {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`auth:${payloadB64}`)
    .digest('base64url');

  const a = Buffer.from(sigB64, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as PartnerAuthSession & { exp?: number };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (!parsed.partnerId || !parsed.organizationName || !parsed.role) return null;
    return {
      partnerId: parsed.partnerId,
      organizationName: parsed.organizationName,
      email: parsed.email,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function validateTierPrices(
  tp: TierPrices | undefined
): { valid: boolean; error?: string; clean?: TierPrices } {
  if (!tp || typeof tp !== 'object') {
    return { valid: false, error: 'Ticket tier prices are required.' };
  }
  const front = Math.round(Number(tp.front));
  const mid = Math.round(Number(tp.mid));
  const vip = Math.round(Number(tp.vip));
  for (const val of [front, mid, vip]) {
    if (!Number.isFinite(val) || val < 100 || val > 25000) {
      return {
        valid: false,
        error: 'Each ticket tier price must be between ₹100 and ₹25,000.',
      };
    }
  }
  return { valid: true, clean: { front, mid, vip } };
}
