import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  AREA_OPTIONS,
  type EventCategory,
  type EventItem,
  type VenueLocationOption,
  type VenueStyleKey,
  type VenueVibeKey,
} from '../src/data/events.ts';

const VALID_VENUE_STYLES: ReadonlySet<VenueStyleKey> = new Set([
  'imax_classic',
  'epiq_slope',
  'luxury_dome',
  'bowl_night',
  'box_stadium',
  'cricket_day',
  'hoops_dome',
  'tennis_open',
  'badminton_indoor',
  'volleyball_arena',
  'kabaddi_mat',
  'concert_bowl',
]);
import {
  categoryToVenueType,
  cloneDefaultEvents,
  defaultPosterForCategory,
  defaultTiersForVenue,
  hashPasswordScrypt,
  isPlainRecord,
  issuePartnerAuthToken,
  slugify,
  validateSafePosterUrl,
  validateTierPrices,
  verifyPartnerAuthToken,
  verifyPasswordScrypt,
  type CreateListingInput,
  type ListingSnapshotPayload,
  type ManagedListingView,
  type PartnerAccountRecord,
  type PartnerAuthSession,
  type UpdateListingInput,
} from './listingHelpers.ts';
import { atomicWriteFileSync, type DurableStorageAdapter } from './storage.ts';

export { validateSafePosterUrl };
export type {
  CreateListingInput,
  ManagedListingView,
  PartnerAuthSession,
  UpdateListingInput,
};

/** Manages organizer/admin accounts and CRUD operations over Meridian's live venue catalog. */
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

  private applySnapshot(raw: ListingSnapshotPayload): void {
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
      const snap = await this.storage.getJson<ListingSnapshotPayload>('listings-state');
      if (snap && typeof snap === 'object') this.applySnapshot(snap);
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
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as ListingSnapshotPayload;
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

  public verifyAuthToken(authHeader: string | undefined): PartnerAuthSession | null {
    return verifyPartnerAuthToken(this.secret, authHeader);
  }

  public getAdminAuthStatus(): {
    envConfigured: boolean;
    claimed: boolean;
    needsFirstRunClaim: boolean;
  } {
    const envConfigured = this.envAdminPasscodeFn().length > 0;
    const claimed = this.claimedAdminHash !== null;
    return { envConfigured, claimed, needsFirstRunClaim: !envConfigured && !claimed };
  }

  public claimFirstRunAdmin(passcode: string): {
    ok: boolean;
    status: number;
    token?: string;
    session?: PartnerAuthSession;
    error?: string;
  } {
    if (!this.getAdminAuthStatus().needsFirstRunClaim) {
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
    this.claimedAdminHash = hashPasswordScrypt(passcode.trim());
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
      token: issuePartnerAuthToken(this.secret, session),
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
      const a = crypto.createHash('sha256').update(passcode.trim()).digest();
      const b = crypto.createHash('sha256').update(envPasscode).digest();
      valid = crypto.timingSafeEqual(a, b);
    } else if (this.claimedAdminHash) {
      valid = verifyPasswordScrypt(passcode.trim(), this.claimedAdminHash);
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
      token: issuePartnerAuthToken(this.secret, session),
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
      return { ok: false, status: 400, error: 'Password must be at least 6 characters.' };
    }
    if (this.partnersByEmail.has(email)) {
      return {
        ok: false,
        status: 409,
        error: 'An organizer account with this email already exists. Please sign in.',
      };
    }

    const id = `ptr_${crypto.randomBytes(8).toString('hex')}`;
    this.partnersByEmail.set(email, {
      id,
      organizationName: org,
      email,
      passwordHash: hashPasswordScrypt(password),
      createdAt: new Date().toISOString(),
    });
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
      token: issuePartnerAuthToken(this.secret, session),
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
    if (!rec || !verifyPasswordScrypt(password, rec.passwordHash)) {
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
      token: issuePartnerAuthToken(this.secret, session),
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
        passwordHash: hashPasswordScrypt(crypto.randomBytes(16).toString('hex')),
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
      token: issuePartnerAuthToken(this.secret, session),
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
        return { ...ev, startingPrice: minPrice, venues: liveVenues };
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
      ...(venue.venueStyle ? { venueStyle: venue.venueStyle } : {}),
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
        if (session.role !== 'admin' && meta.ownerId !== session.partnerId) continue;
        out.push(this.toManagedListingView(ev, v, meta));
      }
    }
    return out.reverse();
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
    if (!areaObj) return { ok: false, status: 400, error: 'Select a valid service area.' };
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

    const tierCheck = validateTierPrices(input.tierPrices);
    if (!tierCheck.valid || !tierCheck.clean) {
      return { ok: false, status: 400, error: tierCheck.error };
    }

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

    const venueStyle: VenueStyleKey | undefined =
      input.venueStyle && VALID_VENUE_STYLES.has(input.venueStyle) ? input.venueStyle : undefined;

    const venueId = `v_${slugify(venueName)}_${crypto.randomBytes(3).toString('hex')}`;
    const newVenue: VenueLocationOption = {
      id: venueId,
      name: venueName,
      areaTag: areaObj.label,
      hallOrGround,
      features: features.length >= 2 ? features : '3D Interactive Sightlines · Verified Seating',
      vibe,
      ...(venueStyle ? { venueStyle } : {}),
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
      if (!targetEvent) return { ok: false, status: 404, error: 'Target movie/event not found.' };
      targetEvent.venues.unshift(newVenue);
      targetEvent.startingPrice = Math.min(
        targetEvent.startingPrice,
        tierCheck.clean.front,
        tierCheck.clean.mid,
        tierCheck.clean.vip
      );
    } else {
      const category: EventCategory =
        input.category &&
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
        ].includes(input.category)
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
      if (
        venueType === 'football' ||
        venueType === 'basketball' ||
        venueType === 'cricket' ||
        venueType === 'tennis' ||
        venueType === 'badminton' ||
        venueType === 'volleyball' ||
        venueType === 'kabaddi'
      ) {
        const parts = title.split(/\s+vs\s+/i);
        const home = (input.homeTeam || parts[0] || 'Home Squad').trim().slice(0, 28);
        const away = (input.awayTeam || parts[1] || 'Visitors').trim().slice(0, 28);
        matchMeta = {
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
              : 'PARTNER MATCHDAY · FLOODLIGHT FIXTURE',
          homeTeam: home,
          awayTeam: away,
          homeShort: home.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'HOME',
          awayShort: away.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'AWAY',
          homeColor: venueType === 'badminton' ? '#059669' : '#0284c7',
          awayColor:
            venueType === 'basketball' || venueType === 'volleyball'
              ? '#ea580c'
              : venueType === 'cricket'
              ? '#eab308'
              : '#e11d48',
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
    if (!authCheck.ok) return { ok: false, status: authCheck.status, error: authCheck.error };
    const { meta } = authCheck;

    const ev = this.events.find((e) => e.id === meta.eventId);
    const venue = ev?.venues.find((v) => v.id === venueId);
    if (!ev || !venue) return { ok: false, status: 404, error: 'Event venue record missing.' };

    if (typeof updates.hallOrGround === 'string' && updates.hallOrGround.trim().length >= 2) {
      venue.hallOrGround = updates.hallOrGround.trim().slice(0, 60);
    }
    if (typeof updates.features === 'string' && updates.features.trim().length >= 2) {
      venue.features = updates.features.trim().slice(0, 120);
    }
    if (updates.vibe && ['crimson', 'cobalt', 'emerald'].includes(updates.vibe)) {
      venue.vibe = updates.vibe;
    }
    if (updates.venueStyle && VALID_VENUE_STYLES.has(updates.venueStyle)) {
      venue.venueStyle = updates.venueStyle;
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
      const check = validateTierPrices(updates.tierPrices);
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
    if (updates.status === 'paused') this.pausedVenueIds.add(venueId);
    else if (updates.status === 'live') this.pausedVenueIds.delete(venueId);

    this.saveToDisk();
    return { ok: true, status: 200, listing: this.toManagedListingView(ev, venue, meta) };
  }

  public deleteListing(
    session: PartnerAuthSession,
    venueId: string
  ): { ok: boolean; status: number; error?: string } {
    const authCheck = this.getAuthorizedMeta(session, venueId, 'remove');
    if (!authCheck.ok) return { ok: false, status: authCheck.status, error: authCheck.error };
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
      if (ev.venues.length === 0) this.events.splice(evIndex, 1);
    }

    this.pausedVenueIds.delete(venueId);
    this.listingMeta.delete(venueId);
    this.saveToDisk();
    return { ok: true, status: 200 };
  }
}
