import crypto from 'node:crypto';
import fs from 'node:fs';
import { EVENTS, type EventItem, type VenueLocationOption } from '../src/data/events.ts';
import {
  calculatePricing,
  generateBookingId,
  generateVenueSeats,
  validateCustomerDetails,
  type ConfirmedBooking,
  type EmailDeliveryInfo,
  type PaymentMethodType,
  type PricingResult,
  type SeatData,
} from '../src/utils/bookingLogic.ts';
import {
  hashHmacHex,
  normalizePhoneNumber,
  OtpChallengeManager,
  safeEqualHex,
  type NormalizedPhoneResult,
  type OtpChallengeRecord,
  type SendOtpResult,
  type VerifyOtpResult,
} from './otpAuth.ts';
import {
  initiateRemoteRazorpayOrder,
  verifyAndParseWebhook,
  verifyRazorpayPaymentSignature,
  type ConfirmBookingPayload,
  type ConfirmBookingResult,
  type CreateRazorpayOrderPayload,
  type CreateRazorpayOrderResult,
  type CreateSeatLockPayload,
  type CreateSeatLockResult,
  type DirectBookingPayload,
  type RazorpayOrderFetcher,
  type RazorpayWebhookResult,
  type SeatLockRecord,
  type VerifyRazorpayPaymentPayload,
} from './razorpayGateway.ts';
import { atomicWriteFileSync, type DurableStorageAdapter } from './storage.ts';

export { normalizePhoneNumber };
export type {
  ConfirmBookingPayload,
  ConfirmBookingResult,
  CreateRazorpayOrderPayload,
  CreateRazorpayOrderResult,
  CreateSeatLockPayload,
  CreateSeatLockResult,
  DirectBookingPayload,
  NormalizedPhoneResult,
  OtpChallengeRecord,
  RazorpayOrderFetcher,
  SeatLockRecord,
  SendOtpResult,
  VerifyOtpResult,
  VerifyRazorpayPaymentPayload,
};

export interface SecurityStoreOptions {
  hmacSecret?: string;
  otpTtlMs?: number;
  tokenTtlMs?: number;
  sessionTtlMs?: number;
  seatLockTtlMs?: number;
  maxAttempts?: number;
  rateWindowMs?: number;
  maxSendsPerWindow?: number;
  resendCooldownMs?: number;
  nowFn?: () => number;
  getEvents?: () => EventItem[];
  persistPath?: string;
  storage?: DurableStorageAdapter;
  getRazorpayKeyId?: () => string;
  getRazorpayKeySecret?: () => string;
  getRazorpayWebhookSecret?: () => string;
  razorpayFetch?: RazorpayOrderFetcher;
}

export interface BookingStoreSnapshot {
  bookedSeatsBySlot?: Record<string, string[]>;
  confirmedBookings?: ConfirmedBooking[];
  bookingOwnerHashes?: Array<[string, string]>;
  seatLocks?: SeatLockRecord[];
}

export interface PartnerPaymentRecord {
  bookingId: string;
  eventId: string;
  eventTitle: string;
  venueId: string;
  venueName: string;
  showtime: string;
  seatCount: number;
  seatIds: string[];
  subtotal: number;
  bookingFee: number;
  total: number;
  paymentMethod: PaymentMethodType;
  paymentStatus: 'paid_test' | 'demo' | 'cancelled' | 'redeemed';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  verifiedPhoneMasked: string;
  createdAt: string;
  isDemo: boolean;
}

export interface PartnerPaymentsSummary {
  grossRevenue: number;
  platformFees: number;
  netPayout: number;
  paidCount: number;
  cancelledCount: number;
  refundedTotal: number;
}

const ALLOWED_PAYMENT_METHODS: ReadonlySet<PaymentMethodType> = new Set([
  'upi',
  'card',
  'netbanking',
  'wallet',
  'emi',
  'paylater',
  'razorpay',
]);

/** Coordinates OTP customer sessions, atomic seat locks, Razorpay checkout verification, and QR passes. */
export class BookingSecurityService {
  private readonly secret: string;
  private readonly seatLockTtlMs: number;
  private readonly nowFn: () => number;
  private readonly getEventsFn: () => EventItem[];
  private readonly persistPath?: string;
  private readonly storage?: DurableStorageAdapter;
  private readonly getRazorpayKeyIdFn: () => string;
  private readonly getRazorpayKeySecretFn: () => string;
  private readonly getRazorpayWebhookSecretFn: () => string;
  private readonly razorpayFetchFn: RazorpayOrderFetcher;
  private readonly otpManager: OtpChallengeManager;

  private readonly bookedSeatsBySlot = new Map<string, Set<string>>();
  private readonly seatLocks = new Map<string, SeatLockRecord>();
  private readonly orderIdToLockId = new Map<string, string>();
  private readonly confirmedBookings = new Map<string, ConfirmedBooking>();
  private readonly bookingOwnerHash = new Map<string, string>();
  private readonly processedPaymentIds = new Map<string, ConfirmedBooking>();
  private readonly processedOrderIds = new Map<string, ConfirmedBooking>();

  constructor(options: SecurityStoreOptions = {}) {
    this.secret =
      options.hmacSecret && options.hmacSecret.length >= 16
        ? options.hmacSecret
        : process.env.OTP_HMAC_SECRET && process.env.OTP_HMAC_SECRET.length >= 16
        ? process.env.OTP_HMAC_SECRET
        : crypto.randomBytes(32).toString('hex');

    this.seatLockTtlMs = options.seatLockTtlMs ?? 5 * 60 * 1000;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.getEventsFn = options.getEvents ?? (() => EVENTS);
    this.persistPath = options.persistPath;
    this.storage = options.storage;
    this.getRazorpayKeyIdFn =
      options.getRazorpayKeyId ?? (() => (process.env.RAZORPAY_KEY_ID || '').trim());
    this.getRazorpayKeySecretFn =
      options.getRazorpayKeySecret ?? (() => (process.env.RAZORPAY_KEY_SECRET || '').trim());
    this.getRazorpayWebhookSecretFn =
      options.getRazorpayWebhookSecret ??
      (() =>
        (process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || '').trim());
    this.razorpayFetchFn =
      options.razorpayFetch ??
      (async (url, init) => {
        const res = await fetch(url, {
          ...init,
          signal: AbortSignal.timeout(10_000),
        });
        return {
          ok: res.ok,
          status: res.status,
          json: async () => (await res.json()) as Record<string, unknown>,
        };
      });

    this.otpManager = new OtpChallengeManager({
      secret: this.secret,
      otpTtlMs: options.otpTtlMs ?? 5 * 60 * 1000,
      tokenTtlMs: options.tokenTtlMs ?? 15 * 60 * 1000,
      sessionTtlMs: options.sessionTtlMs ?? 30 * 24 * 60 * 60 * 1000,
      maxAttempts: options.maxAttempts ?? 5,
      rateWindowMs: options.rateWindowMs ?? 10 * 60 * 1000,
      maxSendsPerWindow: options.maxSendsPerWindow ?? 10,
      resendCooldownMs: options.resendCooldownMs ?? 12 * 1000,
      nowFn: this.nowFn,
    });

    this.loadFromDisk();
  }

  public exportSnapshot(): BookingStoreSnapshot {
    const now = this.nowFn();
    this.cleanupExpired(now);
    return {
      bookedSeatsBySlot: Object.fromEntries(
        Array.from(this.bookedSeatsBySlot.entries()).map(([k, v]) => [k, Array.from(v)])
      ),
      confirmedBookings: Array.from(this.confirmedBookings.values()),
      bookingOwnerHashes: Array.from(this.bookingOwnerHash.entries()),
      seatLocks: Array.from(this.seatLocks.values()).filter(
        (l) => !l.released && !l.consumed && now <= l.expiresAt
      ),
    };
  }

  public importSnapshot(raw: BookingStoreSnapshot): void {
    const now = this.nowFn();
    if (raw.bookedSeatsBySlot && typeof raw.bookedSeatsBySlot === 'object') {
      for (const [slot, seats] of Object.entries(raw.bookedSeatsBySlot)) {
        if (Array.isArray(seats)) {
          const existing = this.bookedSeatsBySlot.get(slot) ?? new Set<string>();
          for (const s of seats) {
            if (typeof s === 'string') existing.add(s);
          }
          this.bookedSeatsBySlot.set(slot, existing);
        }
      }
    }
    if (Array.isArray(raw.confirmedBookings)) {
      for (const b of raw.confirmedBookings) {
        if (b && typeof b.bookingId === 'string') {
          this.confirmedBookings.set(b.bookingId, b);
          if (b.paymentStatus === 'cancelled') {
            const venuePart = b.venueId ?? b.venueName;
            const slotKey = `${b.eventId}::${venuePart}::${b.showtime}`;
            const slotSet = this.bookedSeatsBySlot.get(slotKey);
            if (slotSet) {
              for (const s of b.seats) slotSet.delete(s.id);
            }
          } else {
            if (b.razorpayPaymentId) this.processedPaymentIds.set(b.razorpayPaymentId, b);
            if (b.razorpayOrderId) this.processedOrderIds.set(b.razorpayOrderId, b);
          }
        }
      }
    }
    if (Array.isArray(raw.bookingOwnerHashes)) {
      for (const [bid, hash] of raw.bookingOwnerHashes) {
        if (typeof bid === 'string' && typeof hash === 'string') {
          this.bookingOwnerHash.set(bid, hash);
        }
      }
    }
    if (Array.isArray(raw.seatLocks)) {
      for (const lock of raw.seatLocks) {
        if (
          lock &&
          typeof lock.lockId === 'string' &&
          !lock.released &&
          !lock.consumed &&
          now <= lock.expiresAt &&
          !this.seatLocks.has(lock.lockId)
        ) {
          this.seatLocks.set(lock.lockId, lock);
          if (lock.razorpayOrderId) this.orderIdToLockId.set(lock.razorpayOrderId, lock.lockId);
        }
      }
    }
  }

  public async hydrateFromStorage(): Promise<void> {
    if (!this.storage) return;
    try {
      const snap = await this.storage.getJson<BookingStoreSnapshot>('bookings-state');
      if (snap && typeof snap === 'object') this.importSnapshot(snap);
    } catch {
      // Keep local memory state operational if remote store is temporarily unreachable
    }
  }

  public async flushToStorage(): Promise<void> {
    if (!this.storage) return;
    try {
      await this.storage.setJson('bookings-state', this.exportSnapshot());
    } catch {
      // Non-fatal fallback
    }
  }

  public async acquireDistributedSeatLocks(
    slotKey: string,
    seatIds: string[],
    ownerId: string
  ): Promise<{ acquired: boolean; conflictSeatId?: string }> {
    if (!this.storage || !this.storage.isShared || seatIds.length === 0) {
      return { acquired: true };
    }
    const keys = seatIds.map((sid) => `seat:${slotKey}:${sid}`);
    const res = await this.storage.acquireLocks(keys, ownerId, this.seatLockTtlMs);
    if (res.acquired) return { acquired: true };
    return { acquired: false, conflictSeatId: res.conflictKey?.split(':').pop() };
  }

  public async releaseDistributedSeatLocks(
    slotKey: string,
    seatIds: string[],
    ownerId: string
  ): Promise<void> {
    if (!this.storage || !this.storage.isShared || seatIds.length === 0) return;
    const keys = seatIds.map((sid) => `seat:${slotKey}:${sid}`);
    await this.storage.releaseLocks(keys, ownerId);
  }

  public getLockSnapshot(lockId: string): SeatLockRecord | undefined {
    return this.seatLocks.get(lockId);
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as BookingStoreSnapshot;
      this.importSnapshot(raw);
    } catch {
      // ignore corrupt or unreadable persistence file
    }
  }

  private saveToDisk(): void {
    const payload = this.exportSnapshot();
    if (this.persistPath) {
      try {
        atomicWriteFileSync(this.persistPath, JSON.stringify(payload));
      } catch {
        // ignore write errors on ephemeral/read-only filesystems
      }
    }
    if (this.storage?.isShared) {
      void this.storage.setJson('bookings-state', payload).catch(() => {});
    }
  }

  private cleanupExpired(now: number): string[] {
    this.otpManager.cleanupExpired(now);
    const expiredSlots: string[] = [];
    for (const [lockId, lock] of this.seatLocks.entries()) {
      if (lock.released || lock.consumed || now > lock.expiresAt) {
        if (!lock.released && !lock.consumed && now > lock.expiresAt) {
          expiredSlots.push(lock.slotKey);
        }
        if (lock.razorpayOrderId) this.orderIdToLockId.delete(lock.razorpayOrderId);
        this.seatLocks.delete(lockId);
      }
    }
    return expiredSlots;
  }

  public purgeExpiredLocks(): string[] {
    return this.cleanupExpired(this.nowFn());
  }

  public getPublicPaymentConfig(): {
    razorpayKeyId: string;
    razorpayConfigured: boolean;
    mode: 'razorpay_test' | 'test_simulator';
  } {
    const razorpayKeyId = this.getRazorpayKeyIdFn();
    const configured = this.getRazorpayKeySecretFn().length > 0;
    return {
      razorpayKeyId,
      razorpayConfigured: configured,
      mode: configured ? 'razorpay_test' : 'test_simulator',
    };
  }

  public sendOtp(rawPhone: string, clientKey = 'local'): SendOtpResult {
    return this.otpManager.sendOtp(rawPhone, clientKey);
  }

  public verifyOtp(challengeId: string, rawPhone: string, rawOtp: string): VerifyOtpResult {
    return this.otpManager.verifyOtp(challengeId, rawPhone, rawOtp);
  }

  public verifyToken(
    token: string
  ): { valid: boolean; maskedPhone?: string; phoneHash?: string; error?: string } {
    return this.otpManager.verifyToken(token);
  }

  public verifyCustomerAuthHeader(authHeader: string | undefined): {
    valid: boolean;
    phoneHash?: string;
    maskedPhone?: string;
    error?: string;
  } {
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return { valid: false, error: 'Customer sign-in required.' };
    }
    return this.otpManager.verifyToken(authHeader.slice(7).trim());
  }

  private getActiveLockedSeatIdsForSlot(slotKey: string, now: number): Set<string> {
    const locked = new Set<string>();
    for (const lock of this.seatLocks.values()) {
      if (!lock.released && !lock.consumed && now <= lock.expiresAt && lock.slotKey === slotKey) {
        for (const sid of lock.seatIds) locked.add(sid);
      }
    }
    return locked;
  }

  public getSlotBookedSeatIds(eventId: string, venueId: string, showtime: string): string[] {
    const now = this.nowFn();
    this.cleanupExpired(now);
    const slotKey = `${eventId}::${venueId}::${showtime}`;
    const permanent = this.bookedSeatsBySlot.get(slotKey) ?? new Set<string>();
    const activeLocks = this.getActiveLockedSeatIdsForSlot(slotKey, now);
    return Array.from(new Set([...permanent, ...activeLocks]));
  }

  public getCustomerSlotBookedSeatIds(
    eventId: string,
    venueId: string,
    showtime: string,
    phoneHash: string
  ): string[] {
    const now = this.nowFn();
    this.cleanupExpired(now);
    const slotKey = `${eventId}::${venueId}::${showtime}`;
    const mine = new Set<string>();
    for (const [bookingId, ownerHash] of this.bookingOwnerHash.entries()) {
      if (ownerHash !== phoneHash) continue;
      const booking = this.confirmedBookings.get(bookingId);
      if (!booking || booking.paymentStatus === 'cancelled') continue;
      if (
        booking.eventId === eventId &&
        (booking.venueId ?? '') === venueId &&
        booking.showtime === showtime
      ) {
        for (const seat of booking.seats) {
          mine.add(seat.id);
        }
      }
    }
    for (const lock of this.seatLocks.values()) {
      if (
        !lock.released &&
        !lock.consumed &&
        now <= lock.expiresAt &&
        lock.slotKey === slotKey &&
        lock.phoneHash === phoneHash
      ) {
        for (const sid of lock.seatIds) {
          mine.add(sid);
        }
      }
    }
    return Array.from(mine);
  }

  private validateVenueAndSeats(params: {
    eventId: string;
    venueId: string;
    showtime: string;
    seatIds: string[];
  }):
    | {
        ok: true;
        event: EventItem;
        venue: VenueLocationOption;
        slotKey: string;
        uniqueSeatIds: string[];
        reservedSeats: SeatData[];
        pricing: PricingResult;
      }
    | { ok: false; status: number; error: string } {
    const now = this.nowFn();
    this.cleanupExpired(now);

    const event = this.getEventsFn().find((e) => e.id === params.eventId);
    if (!event) return { ok: false, status: 404, error: 'Selected event not found.' };

    const venue = event.venues.find((v) => v.id === params.venueId);
    if (!venue) return { ok: false, status: 404, error: 'Selected theater or ground not found.' };

    if (typeof params.showtime !== 'string' || !venue.showtimes.includes(params.showtime)) {
      return { ok: false, status: 400, error: 'Invalid showtime for this venue.' };
    }
    if (!Array.isArray(params.seatIds) || params.seatIds.length === 0) {
      return { ok: false, status: 400, error: 'Select at least one seat before booking.' };
    }
    if (params.seatIds.length > 10) {
      return { ok: false, status: 400, error: 'Maximum 10 seats allowed per booking.' };
    }

    const uniqueSeatIds = Array.from(
      new Set(
        params.seatIds.filter(
          (s): s is string => typeof s === 'string' && /^[A-Za-z0-9-]{2,20}$/.test(s)
        )
      )
    );
    if (uniqueSeatIds.length !== params.seatIds.length) {
      return { ok: false, status: 400, error: 'Duplicate or invalid seat IDs detected.' };
    }

    const slotKey = `${event.id}::${venue.id}::${params.showtime}`;
    const permanentBooked = this.bookedSeatsBySlot.get(slotKey) ?? new Set<string>();
    const unavailable = new Set([
      ...permanentBooked,
      ...this.getActiveLockedSeatIdsForSlot(slotKey, now),
    ]);

    const authoritativeSeats = generateVenueSeats(
      event.venueType,
      slotKey,
      unavailable,
      venue.tierPrices,
      venue.seatCount
    );
    const byId = new Map<string, SeatData>(authoritativeSeats.map((s) => [s.id, s]));

    const reservedSeats: SeatData[] = [];
    for (const sid of uniqueSeatIds) {
      const seat = byId.get(sid);
      if (!seat) {
        return { ok: false, status: 400, error: `Seat ${sid} does not exist in this venue.` };
      }
      if (seat.status === 'booked' || unavailable.has(sid)) {
        return {
          ok: false,
          status: 409,
          error: `Seat ${sid} is already booked or reserved by another checkout. Please pick another seat.`,
        };
      }
      reservedSeats.push({ ...seat, status: 'booked' });
    }

    return {
      ok: true,
      event,
      venue,
      slotKey,
      uniqueSeatIds,
      reservedSeats,
      pricing: calculatePricing(reservedSeats),
    };
  }

  public createSeatLock(payload: CreateSeatLockPayload): CreateSeatLockResult {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Invalid seat lock request.' };
    }

    const cust = validateCustomerDetails({
      fullName: payload.customerName,
      mobile: payload.phone,
      email: payload.email,
    });
    if (!cust.valid) {
      const firstError =
        cust.errors.fullName || cust.errors.mobile || cust.errors.email || 'Invalid customer details.';
      return { ok: false, status: 400, error: firstError };
    }

    const seatCheck = this.validateVenueAndSeats({
      eventId: payload.eventId,
      venueId: payload.venueId,
      showtime: payload.showtime,
      seatIds: payload.seatIds,
    });
    if (!seatCheck.ok) return seatCheck;

    const now = this.nowFn();
    const lockId = `lck_${crypto.randomBytes(10).toString('hex')}`;
    const phoneHash = hashHmacHex(this.secret, `phone:${cust.normalized.mobileE164}`);
    const expiresAt = now + this.seatLockTtlMs;

    const lock: SeatLockRecord = {
      lockId,
      slotKey: seatCheck.slotKey,
      eventId: seatCheck.event.id,
      venueId: seatCheck.venue.id,
      showtime: payload.showtime,
      seatIds: seatCheck.uniqueSeatIds,
      seats: seatCheck.reservedSeats,
      pricing: seatCheck.pricing,
      customerName: cust.normalized.fullName,
      customerEmail: cust.normalized.email,
      phoneHash,
      maskedPhone: cust.normalized.maskedMobile,
      createdAt: now,
      expiresAt,
      released: false,
      consumed: false,
    };

    this.seatLocks.set(lockId, lock);
    return {
      ok: true,
      status: 201,
      lockId,
      slotKey: seatCheck.slotKey,
      seatIds: lock.seatIds,
      pricing: lock.pricing,
      maskedPhone: lock.maskedPhone,
      expiresAt,
      expiresInSeconds: Math.floor(this.seatLockTtlMs / 1000),
    };
  }

  public releaseSeatLock(lockId: string): { ok: boolean; slotKey?: string; released: boolean } {
    if (typeof lockId !== 'string') return { ok: false, released: false };
    const lock = this.seatLocks.get(lockId);
    if (!lock) return { ok: true, released: false };
    lock.released = true;
    if (lock.razorpayOrderId) this.orderIdToLockId.delete(lock.razorpayOrderId);
    this.seatLocks.delete(lockId);
    return { ok: true, slotKey: lock.slotKey, released: true };
  }

  public async createRazorpayOrder(
    payload: CreateRazorpayOrderPayload
  ): Promise<CreateRazorpayOrderResult> {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Invalid order request.' };
    }

    const now = this.nowFn();
    this.cleanupExpired(now);

    let lock: SeatLockRecord | undefined;
    let createdLockHere = false;

    if (typeof payload.lockId === 'string' && payload.lockId.trim().length > 0) {
      const existing = this.seatLocks.get(payload.lockId.trim());
      if (!existing || existing.released || existing.consumed || now > existing.expiresAt) {
        return {
          ok: false,
          status: 410,
          error: 'Seat reservation expired. Please re-select your seats.',
        };
      }
      if (
        (payload.eventId && payload.eventId !== existing.eventId) ||
        (payload.venueId && payload.venueId !== existing.venueId) ||
        (payload.showtime && payload.showtime !== existing.showtime)
      ) {
        return {
          ok: false,
          status: 400,
          error: 'Reservation does not match the selected event, venue, or showtime.',
        };
      }
      lock = existing;
    } else {
      const lockRes = this.createSeatLock(payload);
      if (!lockRes.ok || !lockRes.lockId) {
        return { ok: false, status: lockRes.status, error: lockRes.error };
      }
      lock = this.seatLocks.get(lockRes.lockId);
      createdLockHere = true;
    }

    if (!lock) {
      return { ok: false, status: 500, error: 'Unable to reserve seats for checkout.' };
    }

    const keyId = this.getRazorpayKeyIdFn();
    const amountPaise = Math.round(lock.pricing.total * 100);
    const expiresInSeconds = Math.max(1, Math.floor((lock.expiresAt - now) / 1000));

    if (lock.razorpayOrderId && lock.paymentMode) {
      return {
        ok: true,
        status: 200,
        mode: lock.paymentMode,
        razorpayConfigured: lock.paymentMode === 'razorpay_test',
        orderId: lock.razorpayOrderId,
        keyId,
        amountPaise,
        currency: 'INR',
        lockId: lock.lockId,
        slotKey: lock.slotKey,
        pricing: lock.pricing,
        expiresAt: lock.expiresAt,
        expiresInSeconds,
      };
    }

    const keySecret = this.getRazorpayKeySecretFn();
    if (keySecret.length > 0) {
      const remote = await initiateRemoteRazorpayOrder({
        lock,
        keyId,
        keySecret,
        amountPaise,
        razorpayFetch: this.razorpayFetchFn,
      });
      if (!remote.ok) {
        if (createdLockHere) this.releaseSeatLock(lock.lockId);
        return { ok: false, status: 502, error: remote.error };
      }
      lock.razorpayOrderId = remote.orderId;
      lock.paymentMode = 'razorpay_test';
      this.orderIdToLockId.set(remote.orderId, lock.lockId);
      return {
        ok: true,
        status: 201,
        mode: 'razorpay_test',
        razorpayConfigured: true,
        orderId: remote.orderId,
        keyId,
        amountPaise,
        currency: 'INR',
        lockId: lock.lockId,
        slotKey: lock.slotKey,
        pricing: lock.pricing,
        expiresAt: lock.expiresAt,
        expiresInSeconds,
      };
    }

    const simOrderId = `order_testsim_${crypto.randomBytes(8).toString('hex')}`;
    lock.razorpayOrderId = simOrderId;
    lock.paymentMode = 'test_simulator';
    this.orderIdToLockId.set(simOrderId, lock.lockId);

    return {
      ok: true,
      status: 201,
      mode: 'test_simulator',
      razorpayConfigured: false,
      orderId: simOrderId,
      keyId,
      amountPaise,
      currency: 'INR',
      lockId: lock.lockId,
      slotKey: lock.slotKey,
      pricing: lock.pricing,
      expiresAt: lock.expiresAt,
      expiresInSeconds,
    };
  }

  public issueTestSimulatorPayment(lockId: string, orderId: string): {
    ok: boolean;
    status: number;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    error?: string;
  } {
    const now = this.nowFn();
    this.cleanupExpired(now);
    const lock = this.seatLocks.get(lockId);
    if (!lock || lock.released || lock.consumed || now > lock.expiresAt) {
      return { ok: false, status: 410, error: 'Seat reservation expired.' };
    }
    if (lock.paymentMode !== 'test_simulator' || lock.razorpayOrderId !== orderId) {
      return { ok: false, status: 400, error: 'Test simulator is only available for sandbox orders.' };
    }
    const paymentId = `pay_testsim_${crypto.randomBytes(8).toString('hex')}`;
    const sig = hashHmacHex(this.secret, `sim:${orderId}|${paymentId}`);
    return {
      ok: true,
      status: 200,
      razorpayPaymentId: paymentId,
      razorpaySignature: sig,
    };
  }

  public verifyRazorpayPayment(payload: VerifyRazorpayPaymentPayload): ConfirmBookingResult {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Invalid payment verification payload.' };
    }

    const orderId = typeof payload.razorpayOrderId === 'string' ? payload.razorpayOrderId.trim() : '';
    const paymentId =
      typeof payload.razorpayPaymentId === 'string' ? payload.razorpayPaymentId.trim() : '';
    const signature =
      typeof payload.razorpaySignature === 'string' ? payload.razorpaySignature.trim() : '';

    if (!orderId || !paymentId || !signature) {
      return {
        ok: false,
        status: 400,
        error: 'Missing Razorpay order ID, payment ID, or signature.',
      };
    }

    const prior = this.processedPaymentIds.get(paymentId) ?? this.processedOrderIds.get(orderId);
    if (prior) {
      return { ok: true, status: 200, booking: prior, idempotentReplay: true };
    }

    const now = this.nowFn();
    this.cleanupExpired(now);

    const mappedLockId =
      typeof payload.lockId === 'string' && payload.lockId.trim()
        ? payload.lockId.trim()
        : this.orderIdToLockId.get(orderId) ?? '';
    const lock = this.seatLocks.get(mappedLockId);

    if (!lock || lock.released || lock.consumed || now > lock.expiresAt) {
      return {
        ok: false,
        status: 410,
        error: 'Seat hold expired or cancelled before payment verification.',
      };
    }
    if (lock.razorpayOrderId !== orderId) {
      return { ok: false, status: 400, error: 'Payment order ID does not match active reservation.' };
    }

    const expectedAmountPaise = Math.round(lock.pricing.total * 100);
    if (
      typeof payload.clientAmountPaise === 'number' &&
      Number.isFinite(payload.clientAmountPaise) &&
      Math.round(payload.clientAmountPaise) !== expectedAmountPaise
    ) {
      return {
        ok: false,
        status: 400,
        error: 'Payment amount mismatch detected against server-calculated fare.',
      };
    }

    const sigCheck = verifyRazorpayPaymentSignature({
      paymentMode: lock.paymentMode,
      orderId,
      paymentId,
      signature,
      keySecret: this.getRazorpayKeySecretFn(),
      hmacSecret: this.secret,
    });
    if (!sigCheck.ok) {
      return { ok: false, status: sigCheck.status, error: sigCheck.error };
    }

    const allowedMethod: PaymentMethodType =
      payload.paymentMethod && ALLOWED_PAYMENT_METHODS.has(payload.paymentMethod)
        ? payload.paymentMethod
        : 'razorpay';

    return this.commitVerifiedLockBooking(lock, {
      paymentId,
      orderId,
      paymentMethod: allowedMethod,
      paymentStatus: lock.paymentMode === 'razorpay_test' ? 'paid_test' : 'demo',
      isDemo: lock.paymentMode !== 'razorpay_test',
    });
  }

  public handleRazorpayWebhook(
    rawBody: string | Buffer,
    signatureHeader: string
  ): RazorpayWebhookResult {
    const parsed = verifyAndParseWebhook(
      rawBody,
      signatureHeader,
      this.getRazorpayWebhookSecretFn()
    );
    if (!parsed.ok) return parsed;

    const { eventType, orderId, paymentId, paidAmount } = parsed;
    if (eventType === 'payment.failed' && orderId) {
      const lockId = this.orderIdToLockId.get(orderId);
      if (lockId) {
        const released = this.releaseSeatLock(lockId);
        return { ok: true, status: 200, handled: true, event: eventType, slotKey: released.slotKey };
      }
      return { ok: true, status: 200, handled: true, event: eventType };
    }

    if ((eventType === 'payment.captured' || eventType === 'order.paid') && orderId && paymentId) {
      const existing =
        this.processedPaymentIds.get(paymentId) ?? this.processedOrderIds.get(orderId);
      if (existing) {
        return {
          ok: true,
          status: 200,
          handled: true,
          event: eventType,
          booking: existing,
          idempotentReplay: true,
        };
      }
      const lockId = this.orderIdToLockId.get(orderId);
      const lock = lockId ? this.seatLocks.get(lockId) : undefined;
      if (!lock || lock.released || lock.consumed) {
        return { ok: true, status: 200, handled: false, event: eventType };
      }
      if (paidAmount !== Math.round(lock.pricing.total * 100)) {
        return { ok: false, status: 400, error: 'Webhook payment amount mismatch.' };
      }
      const committed = this.commitVerifiedLockBooking(lock, {
        paymentId,
        orderId,
        paymentMethod: 'razorpay',
        paymentStatus: 'paid_test',
        isDemo: false,
      });
      if (!committed.ok) {
        return { ok: false, status: committed.status, error: committed.error };
      }
      return {
        ok: true,
        status: 200,
        handled: true,
        event: eventType,
        booking: committed.booking,
        slotKey: committed.slotKey,
      };
    }

    return { ok: true, status: 200, handled: false, event: eventType };
  }

  private commitVerifiedLockBooking(
    lock: SeatLockRecord,
    opts: {
      paymentId: string;
      orderId: string;
      paymentMethod: PaymentMethodType;
      paymentStatus: 'paid_test' | 'demo';
      isDemo: boolean;
    }
  ): ConfirmBookingResult {
    const event = this.getEventsFn().find((e) => e.id === lock.eventId);
    const venue = event?.venues.find((v) => v.id === lock.venueId);
    if (!event || !venue) {
      return { ok: false, status: 404, error: 'Event or venue no longer exists.' };
    }

    const slotBooked = this.bookedSeatsBySlot.get(lock.slotKey) ?? new Set<string>();
    for (const sid of lock.seatIds) {
      if (slotBooked.has(sid)) {
        return { ok: false, status: 409, error: `Seat ${sid} is already booked.` };
      }
    }
    for (const sid of lock.seatIds) slotBooked.add(sid);
    this.bookedSeatsBySlot.set(lock.slotKey, slotBooked);

    lock.consumed = true;
    this.seatLocks.delete(lock.lockId);
    this.orderIdToLockId.delete(opts.orderId);

    const booking = this.buildConfirmedBooking({
      event,
      venue,
      showtime: lock.showtime,
      reservedSeats: lock.seats,
      pricing: lock.pricing,
      paymentMethod: opts.paymentMethod,
      maskedPhone: lock.maskedPhone,
      phoneHash: lock.phoneHash,
      customerName: lock.customerName,
      customerEmail: lock.customerEmail,
      paymentStatus: opts.paymentStatus,
      isDemo: opts.isDemo,
      razorpayOrderId: opts.orderId,
      razorpayPaymentId: opts.paymentId,
    });

    this.processedPaymentIds.set(opts.paymentId, booking);
    this.processedOrderIds.set(opts.orderId, booking);
    this.saveToDisk();

    return { ok: true, status: 201, booking, slotKey: lock.slotKey };
  }

  public confirmBooking(payload: ConfirmBookingPayload): ConfirmBookingResult {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Invalid booking request.' };
    }
    const tokenCheck = this.verifyToken(payload.verificationToken);
    if (!tokenCheck.valid || !tokenCheck.maskedPhone) {
      return { ok: false, status: 401, error: tokenCheck.error ?? 'OTP verification required.' };
    }
    return this.finalizeBooking({
      eventId: payload.eventId,
      venueId: payload.venueId,
      showtime: payload.showtime,
      seatIds: payload.seatIds,
      paymentMethod: payload.paymentMethod,
      maskedPhone: tokenCheck.maskedPhone,
      phoneHash: tokenCheck.phoneHash ?? 'otp-verified',
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      paymentStatus: 'paid_test',
      isDemo: false,
    });
  }

  public confirmDirectBooking(payload: DirectBookingPayload): ConfirmBookingResult {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Invalid booking request.' };
    }
    const rawPhone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
    let maskedPhone = 'Instant Pass';
    let phoneHash = 'direct-pass';
    if (rawPhone.length > 0) {
      const normalized = normalizePhoneNumber(rawPhone);
      if (!normalized.valid) return { ok: false, status: 400, error: normalized.error };
      maskedPhone = normalized.masked;
      phoneHash = hashHmacHex(this.secret, `phone:${normalized.e164}`);
    }
    return this.finalizeBooking({
      eventId: payload.eventId,
      venueId: payload.venueId,
      showtime: payload.showtime,
      seatIds: payload.seatIds,
      paymentMethod: payload.paymentMethod,
      maskedPhone,
      phoneHash,
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      paymentStatus: 'demo',
      isDemo: true,
    });
  }

  private finalizeBooking(params: {
    eventId: string;
    venueId: string;
    showtime: string;
    seatIds: string[];
    paymentMethod: 'upi' | 'card' | 'netbanking';
    maskedPhone: string;
    phoneHash: string;
    customerName?: string;
    customerEmail?: string;
    paymentStatus: 'paid_test' | 'demo';
    isDemo: boolean;
  }): ConfirmBookingResult {
    if (!['upi', 'card', 'netbanking'].includes(params.paymentMethod)) {
      return { ok: false, status: 400, error: 'Invalid payment method.' };
    }
    const seatCheck = this.validateVenueAndSeats({
      eventId: params.eventId,
      venueId: params.venueId,
      showtime: params.showtime,
      seatIds: params.seatIds,
    });
    if (!seatCheck.ok) return seatCheck;

    const serverBookedSet = this.bookedSeatsBySlot.get(seatCheck.slotKey) ?? new Set<string>();
    for (const s of seatCheck.reservedSeats) serverBookedSet.add(s.id);
    this.bookedSeatsBySlot.set(seatCheck.slotKey, serverBookedSet);

    const booking = this.buildConfirmedBooking({
      event: seatCheck.event,
      venue: seatCheck.venue,
      showtime: params.showtime,
      reservedSeats: seatCheck.reservedSeats,
      pricing: seatCheck.pricing,
      paymentMethod: params.paymentMethod,
      maskedPhone: params.maskedPhone,
      phoneHash: params.phoneHash,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      paymentStatus: params.paymentStatus,
      isDemo: params.isDemo,
    });

    this.saveToDisk();
    return { ok: true, status: 201, booking, slotKey: seatCheck.slotKey };
  }

  private buildConfirmedBooking(params: {
    event: EventItem;
    venue: VenueLocationOption;
    showtime: string;
    reservedSeats: SeatData[];
    pricing: PricingResult;
    paymentMethod: PaymentMethodType;
    maskedPhone: string;
    phoneHash: string;
    customerName?: string;
    customerEmail?: string;
    paymentStatus: 'paid_test' | 'demo';
    isDemo: boolean;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
  }): ConfirmedBooking {
    const slotKey = `${params.event.id}::${params.venue.id}::${params.showtime}`;
    const bookingId = generateBookingId('MRD');
    const passSignature = hashHmacHex(
      this.secret,
      `${bookingId}:${slotKey}:${params.reservedSeats.map((s) => s.id).join(',')}:${params.pricing.total}:${params.phoneHash}`
    )
      .slice(0, 12)
      .toUpperCase();
    const qrVerificationToken = hashHmacHex(this.secret, `qr:${bookingId}:${passSignature}`)
      .slice(0, 20)
      .toUpperCase();

    const booking: ConfirmedBooking = {
      bookingId,
      eventId: params.event.id,
      eventTitle: params.event.title,
      eventDateLabel: params.event.dateLabel,
      venueId: params.venue.id,
      venueName: params.venue.name,
      venueAreaTag: params.venue.areaTag,
      venueType: params.event.venueType,
      showtime: params.showtime,
      seats: params.reservedSeats,
      pricing: params.pricing,
      ...(params.customerName ? { customerName: params.customerName } : {}),
      ...(params.customerEmail ? { customerEmail: params.customerEmail } : {}),
      verifiedPhoneMasked: params.maskedPhone,
      passSignature,
      qrVerificationToken,
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      ...(params.razorpayOrderId ? { razorpayOrderId: params.razorpayOrderId } : {}),
      ...(params.razorpayPaymentId ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
      ...(params.isDemo ? { isDemo: true } : {}),
      createdAt: new Date(this.nowFn()).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    this.confirmedBookings.set(bookingId, booking);
    this.bookingOwnerHash.set(bookingId, params.phoneHash);
    return booking;
  }

  public getCustomerBookings(phoneHash: string): ConfirmedBooking[] {
    const out: ConfirmedBooking[] = [];
    for (const [bid, owner] of this.bookingOwnerHash.entries()) {
      if (owner === phoneHash) {
        const rec = this.confirmedBookings.get(bid);
        if (rec) out.push(rec);
      }
    }
    return out.reverse();
  }

  public getPartnerPayments(
    managedVenueIds: ReadonlySet<string>,
    isAdmin: boolean
  ): { summary: PartnerPaymentsSummary; transactions: PartnerPaymentRecord[] } {
    const transactions: PartnerPaymentRecord[] = [];
    let grossRevenue = 0;
    let platformFees = 0;
    let netPayout = 0;
    let paidCount = 0;
    let cancelledCount = 0;
    let refundedTotal = 0;

    for (const b of Array.from(this.confirmedBookings.values()).reverse()) {
      const venueId = b.venueId ?? '';
      if (!isAdmin && (!venueId || !managedVenueIds.has(venueId))) continue;

      const status = b.paymentStatus ?? (b.isDemo ? 'demo' : 'paid_test');
      if (status === 'cancelled') {
        cancelledCount += 1;
        refundedTotal += b.pricing.total;
      } else {
        paidCount += 1;
        grossRevenue += b.pricing.total;
        platformFees += b.pricing.bookingFee;
        netPayout += b.pricing.subtotal;
      }

      transactions.push({
        bookingId: b.bookingId,
        eventId: b.eventId,
        eventTitle: b.eventTitle,
        venueId,
        venueName: b.venueName,
        showtime: b.showtime,
        seatCount: b.seats.length,
        seatIds: b.seats.map((s) => s.id),
        subtotal: b.pricing.subtotal,
        bookingFee: b.pricing.bookingFee,
        total: b.pricing.total,
        paymentMethod: b.paymentMethod ?? 'razorpay',
        paymentStatus: status,
        ...(b.razorpayOrderId ? { razorpayOrderId: b.razorpayOrderId } : {}),
        ...(b.razorpayPaymentId ? { razorpayPaymentId: b.razorpayPaymentId } : {}),
        verifiedPhoneMasked: b.verifiedPhoneMasked ?? 'Protected',
        createdAt: b.createdAt,
        isDemo: Boolean(b.isDemo),
      });
    }

    return {
      summary: {
        grossRevenue,
        platformFees,
        netPayout,
        paidCount,
        cancelledCount,
        refundedTotal,
      },
      transactions,
    };
  }

  public cancelBooking(
    bookingId: string,
    phoneHash: string
  ): { ok: boolean; status: number; booking?: ConfirmedBooking; slotKey?: string; error?: string } {
    if (typeof bookingId !== 'string' || !/^MRD-[A-Z2-9]{6}$/.test(bookingId)) {
      return { ok: false, status: 400, error: 'Invalid booking ID.' };
    }
    const booking = this.confirmedBookings.get(bookingId);
    if (!booking) return { ok: false, status: 404, error: 'Ticket pass not found.' };

    const ownerHash = this.bookingOwnerHash.get(bookingId);
    if (!ownerHash || !safeEqualHex(ownerHash, phoneHash)) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: you can only cancel tickets booked with your mobile number.',
      };
    }
    if (booking.paymentStatus === 'cancelled') {
      return { ok: false, status: 409, error: 'This ticket is already cancelled.' };
    }
    if (booking.paymentStatus === 'redeemed') {
      return { ok: false, status: 409, error: 'Already scanned/redeemed tickets cannot be cancelled.' };
    }

    booking.paymentStatus = 'cancelled';
    booking.cancelledAt = new Date(this.nowFn()).toISOString();

    const venuePart = booking.venueId ?? booking.venueName;
    const slotKey = `${booking.eventId}::${venuePart}::${booking.showtime}`;
    const slotSet = this.bookedSeatsBySlot.get(slotKey);
    if (slotSet) {
      for (const s of booking.seats) slotSet.delete(s.id);
    }

    this.saveToDisk();
    return { ok: true, status: 200, booking, slotKey };
  }

  public getBookingPass(bookingId: string): ConfirmedBooking | null {
    if (typeof bookingId !== 'string' || !/^MRD-[A-Z2-9]{6}$/.test(bookingId)) {
      return null;
    }
    return this.confirmedBookings.get(bookingId) ?? null;
  }

  public setBookingEmailDelivery(
    bookingId: string,
    delivery: EmailDeliveryInfo
  ): ConfirmedBooking | null {
    const booking = this.getBookingPass(bookingId);
    if (!booking) return null;
    booking.emailDelivery = delivery;
    this.saveToDisk();
    return booking;
  }

  public getBookingForEmailResend(
    bookingId: string,
    phoneHash: string
  ): { ok: boolean; status: number; booking?: ConfirmedBooking; error?: string } {
    if (typeof bookingId !== 'string' || !/^MRD-[A-Z2-9]{6}$/.test(bookingId)) {
      return { ok: false, status: 400, error: 'Invalid booking ID.' };
    }
    const booking = this.confirmedBookings.get(bookingId);
    if (!booking) return { ok: false, status: 404, error: 'Ticket pass not found.' };

    const ownerHash = this.bookingOwnerHash.get(bookingId);
    if (!ownerHash || !safeEqualHex(ownerHash, phoneHash)) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: you can only email tickets booked with your mobile number.',
      };
    }
    if (booking.paymentStatus === 'cancelled') {
      return {
        ok: false,
        status: 409,
        error: 'Cancelled tickets cannot be sent by email.',
      };
    }
    return { ok: true, status: 200, booking };
  }

  public verifyTicketQr(bookingId: string, code?: string): {
    ok: boolean;
    status: number;
    validForEntry?: boolean;
    booking?: ConfirmedBooking;
    error?: string;
  } {
    const booking = this.getBookingPass(bookingId);
    if (!booking) return { ok: false, status: 404, error: 'Ticket pass not found.' };
    if (booking.qrVerificationToken) {
      if (typeof code !== 'string' || code.trim().length === 0) {
        return { ok: false, status: 401, error: 'QR verification token is required.' };
      }
      const a = Buffer.from(code.trim().toUpperCase(), 'utf8');
      const b = Buffer.from(booking.qrVerificationToken, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { ok: false, status: 403, error: 'Ticket QR verification token mismatch.' };
      }
    }
    const validForEntry =
      booking.paymentStatus !== 'cancelled' && booking.paymentStatus !== 'redeemed';
    return { ok: true, status: 200, validForEntry, booking };
  }

  public redeemTicket(bookingId: string, code: string): {
    ok: boolean;
    status: number;
    booking?: ConfirmedBooking;
    error?: string;
  } {
    const booking = this.getBookingPass(bookingId);
    if (!booking) return { ok: false, status: 404, error: 'Ticket pass not found.' };
    if (!booking.qrVerificationToken || typeof code !== 'string' || !code.trim()) {
      return { ok: false, status: 400, error: 'QR verification code is required to redeem.' };
    }
    const a = Buffer.from(code.trim().toUpperCase(), 'utf8');
    const b = Buffer.from(booking.qrVerificationToken, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, status: 403, error: 'Invalid QR ticket verification token.' };
    }
    if (booking.paymentStatus === 'cancelled') {
      return { ok: false, status: 409, error: 'Ticket has been cancelled and cannot be redeemed.' };
    }
    if (booking.paymentStatus === 'redeemed') {
      return {
        ok: false,
        status: 409,
        error: `Ticket already redeemed${booking.redeemedAt ? ` at ${booking.redeemedAt}` : ''}.`,
      };
    }

    booking.paymentStatus = 'redeemed';
    booking.redeemedAt = new Date(this.nowFn()).toISOString();
    this.saveToDisk();
    return { ok: true, status: 200, booking };
  }
}
