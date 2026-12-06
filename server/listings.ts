import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  AREA_OPTIONS,
  EVENTS,
  type EventCategory,
  type EventItem,
  type TierPrices,
  type VenueLocationOption,
  type VenueType,
  type VenueVibeKey,
} from '../src/data/events.ts';
import { atomicWriteFileSync, type DurableStorageAdapter } from './storage.ts';

export interface PartnerAuthSession {
  partnerId: string;
  organizationName: string;
  email: string;
  role: 'partner' | 'admin';
}

interface PartnerAccountRecord {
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
  showtimes?: string[];
  seatCount?: number;
  tierPrices?: TierPrices;
  status?: 'live' | 'paused';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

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

function defaultTiersForVenue(venueType: VenueType): TierPrices {
  if (venueType === 'cinema') return { front: 350, mid: 550, vip: 950 };
  if (venueType === 'football') return { front: 750, mid: 1500, vip: 3200 };
  if (venueType === 'basketball') return { front: 800, mid: 1600, vip: 3600 };
  return { front: 600, mid: 1200, vip: 2500 };
}

function categoryToVenueType(category: EventCategory): VenueType {
  if (category === 'Movies') return 'cinema';
  if (category === 'Football') return 'football';
  if (category === 'Basketball') return 'basketball';
  return 'show';
}

function defaultPosterForCategory(category: EventCategory): string {
  if (category === 'Movies') return '/src/assets/images/hero_eetha_cinema_1796533406131.webp';
  if (category === 'Football') return '/src/assets/images/football_stadium_night_1796533408139.webp';
  if (category === 'Basketball') return '/src/assets/images/basketball_arena_night_1796548121549.jpg';
  return '/src/assets/images/concert_arena_show_1796533408837.webp';
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function cloneDefaultEvents(): EventItem[] {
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

export class PartnerListingService {
  private readonly secret: string;
  private readonly envAdminPasscodeFn: () => string;
  private readonly persistPath?: string;
  private readonly storage?: DurableStorageAdapter;
  private claimedAdminHash: string | null = null;

  private readonly partnersByEmail = new Map<string, PartnerAccountRecord>();
  private readonly events: EventItem[];
  private readonly pausedVenueIds = new Set<string>();
  private readonly listingMeta = new Map<
    string,
    { ownerId: string; ownerName: string; createdAt: string; eventId: string }
  >();

  constructor(
    options: {
      hmacSecret?: string;
      getEnvAdminPasscode?: () => string;
      persistPath?: string;
      storage?: DurableStorageAdapter;
    } = {}
  ) {
    this.secret =
      options.hmacSecret && options.hmacSecret.length >= 16
        ? options.hmacSecret
        : process.env.OTP_HMAC_SECRET && process.env.OTP_HMAC_SECRET.length >= 16
        ? process.env.OTP_HMAC_SECRET
        : crypto.randomBytes(32).toString('hex');

    this.envAdminPasscodeFn =
      options.getEnvAdminPasscode ?? (() => (process.env.ADMIN_PASSCODE || '').trim());
    this.persistPath = options.persistPath;
    this.storage = options.storage;

    this.events = cloneDefaultEvents();
    for (const ev of this.events) {
      for (const v of ev.venues) {
        this.listingMeta.set(v.id, {
          ownerId: v.ownerId ?? 'platform',
          ownerName: v.ownerName ?? 'Meridian Verified',
          createdAt: '2026-12-01',
          eventId: ev.id,
        });
      }
    }
    this.loadFromDisk();
  }

  private applySnapshot(raw: {
    claimedAdminHash?: string | null;
    partners?: PartnerAccountRecord[];
    events?: EventItem[];
    pausedVenueIds?: string[];
    listingMeta?: Array<[string, { ownerId: string; ownerName: string; createdAt: string; eventId: string }]>;
  }): void {
    if (typeof raw.claimedAdminHash === 'string' && raw.claimedAdminHash.startsWith('scrypt:')) {
      this.claimedAdminHash = raw.claimedAdminHash;
    }
    if (Array.isArray(raw.partners)) {
      for (const p of raw.partners) {
        if (p && typeof p.email === 'string' && typeof p.passwordHash === 'string') {
          this.partnersByEmail.set(p.email, p);
        }
      }
    }
    if (Array.isArray(raw.events) && raw.events.length > 0) {
      this.events.splice(0, this.events.length, ...raw.events);
    }
    if (Array.isArray(raw.pausedVenueIds)) {
      this.pausedVenueIds.clear();
      for (const id of raw.pausedVenueIds) {
        if (typeof id === 'string') this.pausedVenueIds.add(id);
      }
    }
    if (Array.isArray(raw.listingMeta)) {
      for (const [k, v] of raw.listingMeta) {
        if (typeof k === 'string' && v && typeof v.ownerId === 'string') {
          this.listingMeta.set(k, v);
        }
      }
    }
  }

  public async hydrateFromStorage(): Promise<void> {
    if (!this.storage) return;
    try {
      const snap = await this.storage.getJson<{
        claimedAdminHash?: string | null;
        partners?: PartnerAccountRecord[];
        events?: EventItem[];
        pausedVenueIds?: string[];
        listingMeta?: Array<[string, { ownerId: string; ownerName: string; createdAt: string; eventId: string }]>;
      }>('listings-state');
      if (snap && typeof snap === 'object') {
        this.applySnapshot(snap);
      }
    } catch {
      // Keep local catalog operational
    }
  }

  public async flushToStorage(): Promise<void> {
    if (!this.storage) return;
    try {
      await this.storage.setJson('listings-state', {
        claimedAdminHash: this.claimedAdminHash,
        partners: Array.from(this.partnersByEmail.values()),
        events: this.events,
        pausedVenueIds: Array.from(this.pausedVenueIds),
        listingMeta: Array.from(this.listingMeta.entries()),
      });
    } catch {
      // Ignore write error
    }
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as {
        claimedAdminHash?: string | null;
        partners?: PartnerAccountRecord[];
        events?: EventItem[];
        pausedVenueIds?: string[];
        listingMeta?: Array<[string, { ownerId: string; ownerName: string; createdAt: string; eventId: string }]>;
      };
      this.applySnapshot(raw);
    } catch {
      // ignore corrupt or unreadable state file
    }
  }

  private saveToDisk(): void {
    const payload = {
      claimedAdminHash: this.claimedAdminHash,
      partners: Array.from(this.partnersByEmail.values()),
      events: this.events,
      pausedVenueIds: Array.from(this.pausedVenueIds),
      listingMeta: Array.from(this.listingMeta.entries()),
    };
    if (this.persistPath) {
      try {
        atomicWriteFileSync(this.persistPath, JSON.stringify(payload));
      } catch {
        // ignore write errors on ephemeral/read-only filesystems
      }
    }
    if (this.storage?.isShared) {
      void this.storage.setJson('listings-state', payload).catch(() => {});
    }
  }

  private hashPasswordScrypt(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt:${salt}:${derived}`;
  }

  private verifyPasswordScrypt(password: string, stored: string): boolean {
    const parts = stored.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hashHex] = parts;
    const candidate = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hashHex, 'hex');
    if (candidate.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(candidate, storedBuf);
  }

  private issueAuthToken(session: PartnerAuthSession): string {
    const payload = {
      ...session,
      exp: Date.now() + 8 * 60 * 60 * 1000,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.secret)
      .update(`auth:${payloadB64}`)
      .digest('base64url');
    return `${payloadB64}.${sig}`;
  }

  public verifyAuthToken(authHeader: string | undefined): PartnerAuthSession | null {
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', this.secret)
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

  public getAdminAuthStatus(): {
    envConfigured: boolean;
    claimed: boolean;
    needsFirstRunClaim: boolean;
  } {
    const envCode = this.envAdminPasscodeFn();
    const envConfigured = envCode.length > 0;
    const claimed = this.claimedAdminHash !== null;
    return {
      envConfigured,
      claimed,
      needsFirstRunClaim: !envConfigured && !claimed,
    };
  }

  public claimFirstRunAdmin(passcode: string): {
    ok: boolean;
    status: number;
    token?: string;
    session?: PartnerAuthSession;
    error?: string;
  } {
    const status = this.getAdminAuthStatus();
    if (!status.needsFirstRunClaim) {
      return {
        ok: false,
        status: 409,
        error: 'Admin passcode is already configured. Please sign in.',
      };
    }
    if (typeof passcode !== 'string' || passcode.trim().length < 6) {
      return {
        ok: false,
        status: 400,
        error: 'Admin passcode must be at least 6 characters.',
      };
    }
    this.claimedAdminHash = this.hashPasswordScrypt(passcode.trim());
    this.saveToDisk();
    const session: PartnerAuthSession = {
      partnerId: 'admin',
      organizationName: 'Meridian Platform Admin',
      email: 'admin@meridian.local',
      role: 'admin',
    };
    return {
      ok: true,
      status: 201,
      token: this.issueAuthToken(session),
      session,
    };
  }

  public loginAdmin(passcode: string): {
    ok: boolean;
    status: number;
    token?: string;
    session?: PartnerAuthSession;
    error?: string;
  } {
    if (typeof passcode !== 'string' || passcode.trim().length === 0) {
      return { ok: false, status: 400, error: 'Enter the admin passcode.' };
    }

    const envPasscode = this.envAdminPasscodeFn();
    let valid = false;

    if (envPasscode.length > 0) {
      // Env secret always overrides claimed fallback hash
      const a = crypto.createHash('sha256').update(passcode.trim()).digest();
      const b = crypto.createHash('sha256').update(envPasscode).digest();
      valid = crypto.timingSafeEqual(a, b);
    } else if (this.claimedAdminHash) {
      valid = this.verifyPasswordScrypt(passcode.trim(), this.claimedAdminHash);
    } else {
      return {
        ok: false,
        status: 409,
        error: 'Admin passcode not yet claimed. Set up your admin passcode first.',
      };
    }

    if (!valid) {
      return { ok: false, status: 401, error: 'Incorrect admin passcode.' };
    }

    const session: PartnerAuthSession = {
      partnerId: 'admin',
      organizationName: 'Meridian Platform Admin',
      email: 'admin@meridian.local',
      role: 'admin',
    };
    return {
      ok: true,
      status: 200,
      token: this.issueAuthToken(session),
      session,
    };
  }

  public registerPartner(input: {
    organizationName: string;
    email: string;
    password: string;
  }): {
    ok: boolean;
    status: number;
    token?: string;
    session?: PartnerAuthSession;
    error?: string;
  } {
    const org = typeof input.organizationName === 'string' ? input.organizationName.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = typeof input.password === 'string' ? input.password : '';

    if (org.length < 2 || org.length > 64) {
      return {
        ok: false,
        status: 400,
        error: 'Theater or organization name must be 2–64 characters.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
      return { ok: false, status: 400, error: 'Enter a valid email address.' };
    }
    if (password.length < 6 || password.length > 100) {
      return {
        ok: false,
        status: 400,
        error: 'Password must be at least 6 characters.',
      };
    }
    if (this.partnersByEmail.has(email)) {
      return {
        ok: false,
        status: 409,
        error: 'An organizer account with this email already exists. Please sign in.',
      };
    }

    const id = `ptr_${crypto.randomBytes(8).toString('hex')}`;
    const record: PartnerAccountRecord = {
      id,
      organizationName: org,
      email,
      passwordHash: this.hashPasswordScrypt(password),
      createdAt: new Date().toISOString(),
    };
    this.partnersByEmail.set(email, record);
    this.saveToDisk();

    const session: PartnerAuthSession = {
      partnerId: id,
      organizationName: org,
      email,
      role: 'partner',
    };
    return {
      ok: true,
      status: 201,
      token: this.issueAuthToken(session),
      session,
    };
  }

  public loginPartner(input: { email: string; password: string }): {
    ok: boolean;
    status: number;
    token?: string;
    session?: PartnerAuthSession;
    error?: string;
  } {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = typeof input.password === 'string' ? input.password : '';
    if (!email || !password) {
      return { ok: false, status: 400, error: 'Email and password are required.' };
    }

    const rec = this.partnersByEmail.get(email);
    if (!rec || !this.verifyPasswordScrypt(password, rec.passwordHash)) {
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    const session: PartnerAuthSession = {
      partnerId: rec.id,
      organizationName: rec.organizationName,
      email: rec.email,
      role: 'partner',
    };
    return {
      ok: true,
      status: 200,
      token: this.issueAuthToken(session),
      session,
    };
  }

  public quickPartnerAccess(organizationName?: string): {
    ok: boolean;
    status: number;
    token?: string;
    session?: PartnerAuthSession;
    error?: string;
  } {
    const rawOrg = typeof organizationName === 'string' ? organizationName.trim() : '';
    const org = rawOrg.length >= 2 ? rawOrg.slice(0, 64) : 'Meridian Partner Theater';
    const cleanSlug = slugify(org) || 'partner';
    const email = `partner+${cleanSlug}@meridian.local`;
    let rec = this.partnersByEmail.get(email);
    if (!rec) {
      rec = {
        id: `ptr_${cleanSlug}_${crypto.randomBytes(3).toString('hex')}`,
        organizationName: org,
        email,
        passwordHash: this.hashPasswordScrypt(crypto.randomBytes(16).toString('hex')),
        createdAt: new Date().toISOString(),
      };
      this.partnersByEmail.set(email, rec);
      this.saveToDisk();
    }
    const session: PartnerAuthSession = {
      partnerId: rec.id,
      organizationName: rec.organizationName,
      email: rec.email,
      role: 'partner',
    };
    return {
      ok: true,
      status: 200,
      token: this.issueAuthToken(session),
      session,
    };
  }

  public getPublicCatalog(): EventItem[] {
    return this.events
      .map((ev) => {
        const liveVenues = ev.venues.filter((v) => !this.pausedVenueIds.has(v.id));
        if (liveVenues.length === 0) return null;
        const minPrice = Math.min(
          ...liveVenues.map((v) =>
            v.tierPrices
              ? Math.min(v.tierPrices.front, v.tierPrices.mid, v.tierPrices.vip)
              : ev.startingPrice
          )
        );
        return {
          ...ev,
          startingPrice: minPrice,
          venues: liveVenues,
        };
      })
      .filter((e): e is EventItem => e !== null);
  }

  public getAllEventsForValidation(): EventItem[] {
    return this.events;
  }

  private toManagedListingView(
    ev: EventItem,
    venue: VenueLocationOption,
    meta: { ownerId: string; ownerName: string; createdAt: string; eventId: string }
  ): ManagedListingView {
    return {
      venueId: venue.id,
      eventId: ev.id,
      eventTitle: ev.title,
      category: ev.category,
      venueType: ev.venueType,
      venueName: venue.name,
      areaTag: venue.areaTag,
      hallOrGround: venue.hallOrGround,
      features: venue.features,
      vibe: venue.vibe,
      showtimes: venue.showtimes,
      ...(typeof venue.seatCount === 'number' ? { seatCount: venue.seatCount } : {}),
      tierPrices: venue.tierPrices ?? defaultTiersForVenue(ev.venueType),
      status: this.pausedVenueIds.has(venue.id) ? 'paused' : 'live',
      ownerId: meta.ownerId,
      ownerName: meta.ownerName,
      distanceKmByArea: venue.distanceKmByArea,
      createdAt: meta.createdAt,
    };
  }

  public getManagedListings(session: PartnerAuthSession): ManagedListingView[] {
    const out: ManagedListingView[] = [];
    for (const ev of this.events) {
      for (const v of ev.venues) {
        const meta = this.listingMeta.get(v.id) ?? {
          ownerId: v.ownerId ?? 'platform',
          ownerName: v.ownerName ?? 'Meridian Verified',
          createdAt: '2026-12-01',
          eventId: ev.id,
        };
        if (session.role !== 'admin' && meta.ownerId !== session.partnerId) {
          continue;
        }
        out.push(this.toManagedListingView(ev, v, meta));
      }
    }
    return out.reverse();
  }

  private validateTierPrices(tp: TierPrices | undefined): { valid: boolean; error?: string; clean?: TierPrices } {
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

  public createListing(
    session: PartnerAuthSession,
    input: CreateListingInput & { posterUrl?: string }
  ): { ok: boolean; status: number; listing?: ManagedListingView; eventId?: string; error?: string } {
    if (!isPlainRecord(input)) {
      return { ok: false, status: 400, error: 'Invalid listing payload.' };
    }
    if (typeof input.posterUrl === 'string' && input.posterUrl.trim().length > 0) {
      if (!validateSafePosterUrl(input.posterUrl)) {
        return {
          ok: false,
          status: 400,
          error: 'Poster URL must be a valid public https:// image URL or local asset path.',
        };
      }
    }

    const venueName = typeof input.venueName === 'string' ? input.venueName.trim() : '';
    const hallOrGround = typeof input.hallOrGround === 'string' ? input.hallOrGround.trim() : '';
    const features = typeof input.features === 'string' ? input.features.trim() : '';
    const areaObj = AREA_OPTIONS.find((a) => a.id === input.areaId);
    const distanceKm = Number(input.distanceKm);
    const vibe: VenueVibeKey = ['crimson', 'cobalt', 'emerald'].includes(input.vibe)
      ? input.vibe
      : 'crimson';

    if (venueName.length < 2 || venueName.length > 80) {
      return { ok: false, status: 400, error: 'Theater/ground name must be 2–80 characters.' };
    }
    if (!areaObj) {
      return { ok: false, status: 400, error: 'Select a valid service area.' };
    }
    if (!Number.isFinite(distanceKm) || distanceKm < 0.1 || distanceKm > 60) {
      return { ok: false, status: 400, error: 'Distance from area must be 0.1–60 km.' };
    }
    if (hallOrGround.length < 2 || hallOrGround.length > 60) {
      return { ok: false, status: 400, error: 'Hall or ground specification must be 2–60 characters.' };
    }

    const cleanShowtimes = Array.isArray(input.showtimes)
      ? Array.from(
          new Set(
            input.showtimes
              .map((s) => (typeof s === 'string' ? s.trim() : ''))
              .filter((s) => s.length >= 3 && s.length <= 24)
          )
        ).slice(0, 6)
      : [];
    if (cleanShowtimes.length === 0) {
      return { ok: false, status: 400, error: 'Provide at least one showtime or kick-off slot.' };
    }

    const tierCheck = this.validateTierPrices(input.tierPrices);
    if (!tierCheck.valid || !tierCheck.clean) {
      return { ok: false, status: 400, error: tierCheck.error };
    }

    // Build realistic distances across all 4 service areas anchored around selected area
    const distanceKmByArea: Record<string, number> = Object.fromEntries(
      AREA_OPTIONS.map((a, idx) => [
        a.id,
        a.id === areaObj.id
          ? Number(distanceKm.toFixed(1))
          : Number((distanceKm + 6.5 + idx * 3.1).toFixed(1)),
      ])
    );

    const rawSeatCount =
      typeof input.seatCount === 'number' && Number.isFinite(input.seatCount)
        ? Math.round(input.seatCount)
        : undefined;
    const cleanSeatCount =
      rawSeatCount !== undefined ? Math.max(40, Math.min(400, rawSeatCount)) : undefined;

    const venueId = `v_${slugify(venueName)}_${crypto.randomBytes(3).toString('hex')}`;
    const newVenue: VenueLocationOption = {
      id: venueId,
      name: venueName,
      areaTag: areaObj.label,
      hallOrGround,
      features: features.length >= 2 ? features : '3D Interactive Sightlines · Verified Seating',
      vibe,
      distanceKmByArea,
      showtimes: cleanShowtimes,
      ...(cleanSeatCount !== undefined ? { seatCount: cleanSeatCount } : {}),
      tierPrices: tierCheck.clean,
      ownerId: session.partnerId,
      ownerName: session.organizationName,
    };

    let targetEvent: EventItem | undefined;

    if (input.mode === 'add_venue') {
      targetEvent = this.events.find((e) => e.id === input.existingEventId);
      if (!targetEvent) {
        return { ok: false, status: 404, error: 'Target movie/event not found.' };
      }
      targetEvent.venues.unshift(newVenue);
      targetEvent.startingPrice = Math.min(
        targetEvent.startingPrice,
        tierCheck.clean.front,
        tierCheck.clean.mid,
        tierCheck.clean.vip
      );
    } else {
      const category: EventCategory =
        input.category && ['Movies', 'Football', 'Basketball', 'Shows'].includes(input.category)
          ? input.category
          : 'Movies';
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      const subtitle = typeof input.subtitle === 'string' ? input.subtitle.trim() : '';
      if (title.length < 2 || title.length > 80) {
        return { ok: false, status: 400, error: 'Event title must be 2–80 characters.' };
      }

      const venueType = categoryToVenueType(category);
      const eventId = `ev_${slugify(title)}_${crypto.randomBytes(3).toString('hex')}`;
      const minP = Math.min(tierCheck.clean.front, tierCheck.clean.mid, tierCheck.clean.vip);

      let matchMeta: EventItem['matchMeta'];
      if (venueType === 'football' || venueType === 'basketball') {
        const parts = title.split(/\s+vs\s+/i);
        const home = (input.homeTeam || parts[0] || 'Home Squad').trim().slice(0, 28);
        const away = (input.awayTeam || parts[1] || 'Visitors').trim().slice(0, 28);
        matchMeta = {
          competition:
            venueType === 'basketball'
              ? 'PRO HARDWOOD SERIES · LIVE FIXTURE'
              : 'PARTNER MATCHDAY · FLOODLIGHT FIXTURE',
          homeTeam: home,
          awayTeam: away,
          homeShort: home.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'HOME',
          awayShort: away.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'AWAY',
          homeColor: '#0284c7',
          awayColor: venueType === 'basketball' ? '#ea580c' : '#e11d48',
        };
      }

      targetEvent = {
        id: eventId,
        title,
        subtitle:
          subtitle.length >= 2
            ? subtitle
            : `Hosted by ${session.organizationName} · Interactive 3D Seat Booking`,
        category,
        venueType,
        venueName,
        city: areaObj.city,
        dateLabel: 'Live Partner Listing · Dec 2026',
        showtimes: cleanShowtimes,
        image:
          typeof input.posterUrl === 'string' &&
          input.posterUrl.trim().length > 0 &&
          validateSafePosterUrl(input.posterUrl)
            ? input.posterUrl.trim()
            : defaultPosterForCategory(category),
        metaLine:
          typeof input.metaLine === 'string' && input.metaLine.trim().length > 2
            ? input.metaLine.trim().slice(0, 90)
            : `${category} · ${hallOrGround} · Listed by ${session.organizationName}`,
        startingPrice: minP,
        ownerId: session.partnerId,
        ownerName: session.organizationName,
        ...(venueType === 'cinema'
          ? {
              screenTheme: {
                primary: vibe === 'cobalt' ? '#38bdf8' : vibe === 'emerald' ? '#10b981' : '#f59e0b',
                secondary: '#be123c',
                label: `${title.toUpperCase().slice(0, 18)} · ${hallOrGround.toUpperCase().slice(0, 10)}`,
              },
            }
          : {}),
        ...(matchMeta ? { matchMeta } : {}),
        venues: [newVenue],
      };

      this.events.unshift(targetEvent);
    }

    const createdAt = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const createdMeta = {
      ownerId: session.partnerId,
      ownerName: session.organizationName,
      createdAt,
      eventId: targetEvent.id,
    };
    this.listingMeta.set(venueId, createdMeta);
    this.saveToDisk();

    return {
      ok: true,
      status: 201,
      eventId: targetEvent.id,
      listing: this.toManagedListingView(targetEvent, newVenue, createdMeta),
    };
  }

  private getAuthorizedMeta(
    session: PartnerAuthSession,
    venueId: string,
    actionVerb: 'modify' | 'remove'
  ) {
    const meta = this.listingMeta.get(venueId);
    if (!meta) {
      return { ok: false as const, status: 404, error: 'Theater or venue listing not found.' };
    }
    if (session.role !== 'admin' && meta.ownerId !== session.partnerId) {
      return {
        ok: false as const,
        status: 403,
        error: `Forbidden: you can only ${actionVerb} listings created by your organization.`,
      };
    }
    return { ok: true as const, meta };
  }

  public updateListing(
    session: PartnerAuthSession,
    venueId: string,
    updates: UpdateListingInput
  ): { ok: boolean; status: number; listing?: ManagedListingView; error?: string } {
    const authCheck = this.getAuthorizedMeta(session, venueId, 'modify');
    if (!authCheck.ok) {
      return { ok: false, status: authCheck.status, error: authCheck.error };
    }
    const { meta } = authCheck;

    const ev = this.events.find((e) => e.id === meta.eventId);
    const venue = ev?.venues.find((v) => v.id === venueId);
    if (!ev || !venue) {
      return { ok: false, status: 404, error: 'Event venue record missing.' };
    }

    if (typeof updates.hallOrGround === 'string' && updates.hallOrGround.trim().length >= 2) {
      venue.hallOrGround = updates.hallOrGround.trim().slice(0, 60);
    }
    if (typeof updates.features === 'string' && updates.features.trim().length >= 2) {
      venue.features = updates.features.trim().slice(0, 120);
    }
    if (updates.vibe && ['crimson', 'cobalt', 'emerald'].includes(updates.vibe)) {
      venue.vibe = updates.vibe;
    }
    if (Array.isArray(updates.showtimes)) {
      const cleanSt = Array.from(
        new Set(
          updates.showtimes
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter((s) => s.length >= 3 && s.length <= 24)
        )
      ).slice(0, 6);
      if (cleanSt.length === 0) {
        return { ok: false, status: 400, error: 'At least one showtime is required.' };
      }
      venue.showtimes = cleanSt;
    }
    if (updates.tierPrices) {
      const check = this.validateTierPrices(updates.tierPrices);
      if (!check.valid || !check.clean) {
        return { ok: false, status: 400, error: check.error };
      }
      venue.tierPrices = check.clean;
    }
    if (typeof updates.seatCount === 'number' && Number.isFinite(updates.seatCount)) {
      const sc = Math.round(updates.seatCount);
      if (sc < 40 || sc > 400) {
        return { ok: false, status: 400, error: 'Seat count must be between 40 and 400.' };
      }
      venue.seatCount = sc;
    }
    if (updates.status === 'paused') {
      this.pausedVenueIds.add(venueId);
    } else if (updates.status === 'live') {
      this.pausedVenueIds.delete(venueId);
    }

    this.saveToDisk();

    return {
      ok: true,
      status: 200,
      listing: this.toManagedListingView(ev, venue, meta),
    };
  }

  public deleteListing(
    session: PartnerAuthSession,
    venueId: string
  ): { ok: boolean; status: number; error?: string } {
    const authCheck = this.getAuthorizedMeta(session, venueId, 'remove');
    if (!authCheck.ok) {
      return { ok: false, status: authCheck.status, error: authCheck.error };
    }
    const { meta } = authCheck;

    const evIndex = this.events.findIndex((e) => e.id === meta.eventId);
    if (evIndex >= 0) {
      const ev = this.events[evIndex];
      if (ev.venues.length <= 1 && this.events.length <= 1) {
        return {
          ok: false,
          status: 400,
          error: 'At least one active listing must remain in the catalog.',
        };
      }
      ev.venues = ev.venues.filter((v) => v.id !== venueId);
      if (ev.venues.length === 0) {
        this.events.splice(evIndex, 1);
      }
    }

    this.pausedVenueIds.delete(venueId);
    this.listingMeta.delete(venueId);
    this.saveToDisk();
    return { ok: true, status: 200 };
  }
}
