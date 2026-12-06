import crypto from 'node:crypto';
import fs from 'node:fs';
import { EVENTS, type EventItem, type VenueLocationOption } from '../src/data/events.ts';
import {
  calculatePricing,
  generateBookingId,
  generateVenueSeats,
  validateCustomerDetails,
  validateIndianMobile,
  type ConfirmedBooking,
  type PricingResult,
  type SeatData,
} from '../src/utils/bookingLogic.ts';
import { atomicWriteFileSync, type DurableStorageAdapter } from './storage.ts';

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string;
  masked: string;
  error?: string;
}

export interface OtpChallengeRecord {
  id: string;
  phoneHash: string;
  maskedPhone: string;
  otpHash: string;
  salt: string;
  expiresAt: number;
  createdAt: number;
  attempts: number;
  maxAttempts: number;
  consumed: boolean;
}

export interface SendOtpResult {
  ok: boolean;
  status: number;
  challengeId?: string;
  maskedPhone?: string;
  expiresInSeconds?: number;
  resendAfterSeconds?: number;
  sandboxPreviewOtp?: string;
  error?: string;
}

export interface VerifyOtpResult {
  ok: boolean;
  status: number;
  verificationToken?: string;
  customerSessionToken?: string;
  maskedPhone?: string;
  expiresInSeconds?: number;
  attemptsLeft?: number;
  error?: string;
}

export interface ConfirmBookingPayload {
  verificationToken: string;
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  paymentMethod: 'upi' | 'card' | 'netbanking';
  customerName?: string;
  customerEmail?: string;
}

export interface DirectBookingPayload {
  phone?: string;
  customerName?: string;
  customerEmail?: string;
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  paymentMethod: 'upi' | 'card' | 'netbanking';
}

export interface ConfirmBookingResult {
  ok: boolean;
  status: number;
  booking?: ConfirmedBooking;
  idempotentReplay?: boolean;
  slotKey?: string;
  error?: string;
}

export interface SeatLockRecord {
  lockId: string;
  slotKey: string;
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  seats: SeatData[];
  pricing: PricingResult;
  customerName: string;
  customerEmail: string;
  phoneHash: string;
  maskedPhone: string;
  createdAt: number;
  expiresAt: number;
  released: boolean;
  consumed: boolean;
  razorpayOrderId?: string;
  paymentMode?: 'razorpay_test' | 'test_simulator';
}

export interface CreateSeatLockPayload {
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  customerName: string;
  phone: string;
  email: string;
}

export interface CreateSeatLockResult {
  ok: boolean;
  status: number;
  lockId?: string;
  slotKey?: string;
  seatIds?: string[];
  pricing?: PricingResult;
  maskedPhone?: string;
  expiresAt?: number;
  expiresInSeconds?: number;
  error?: string;
}

export interface CreateRazorpayOrderPayload extends CreateSeatLockPayload {
  lockId?: string;
}

export interface CreateRazorpayOrderResult {
  ok: boolean;
  status: number;
  mode?: 'razorpay_test' | 'test_simulator';
  razorpayConfigured?: boolean;
  orderId?: string;
  keyId?: string;
  amountPaise?: number;
  currency?: 'INR';
  lockId?: string;
  slotKey?: string;
  pricing?: PricingResult;
  expiresAt?: number;
  expiresInSeconds?: number;
  error?: string;
}

export interface VerifyRazorpayPaymentPayload {
  lockId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  clientAmountPaise?: number;
  paymentMethod?: 'upi' | 'card' | 'netbanking' | 'razorpay';
}

export function normalizePhoneNumber(rawInput: string): NormalizedPhoneResult {
  if (typeof rawInput !== 'string') {
    return { valid: false, e164: '', masked: '', error: 'Phone number is required.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, e164: '', masked: '', error: 'Please enter your mobile number.' };
  }

  const indianCheck = validateIndianMobile(trimmed);
  if (indianCheck.valid) {
    return indianCheck;
  }

  const hasPlus = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/[^\d]/g, '');

  let e164 = '';
  if (hasPlus && /^[1-9]\d{7,14}$/.test(digitsOnly) && !digitsOnly.startsWith('91')) {
    e164 = `+${digitsOnly}`;
  } else {
    return {
      valid: false,
      e164: '',
      masked: '',
      error: indianCheck.error ?? 'Enter a valid 10-digit Indian mobile number (starting 6–9).',
    };
  }

  const visibleTail = e164.slice(-4);
  const countryPrefix = e164.slice(0, Math.min(3, e164.length - 4));
  const masked = `${countryPrefix} •••••${visibleTail}`;
  return { valid: true, e164, masked };
}

export type RazorpayOrderFetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status: number; json: () => Promise<Record<string, unknown>> }>;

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

export class BookingSecurityService {
  private readonly secret: string;
  private readonly otpTtlMs: number;
  private readonly tokenTtlMs: number;
  private readonly sessionTtlMs: number;
  private readonly seatLockTtlMs: number;
  private readonly maxAttempts: number;
  private readonly rateWindowMs: number;
  private readonly maxSendsPerWindow: number;
  private readonly resendCooldownMs: number;
  private readonly nowFn: () => number;
  private readonly getEventsFn: () => EventItem[];
  private readonly persistPath?: string;
  private readonly storage?: DurableStorageAdapter;
  private readonly getRazorpayKeyIdFn: () => string;
  private readonly getRazorpayKeySecretFn: () => string;
  private readonly getRazorpayWebhookSecretFn: () => string;
  private readonly razorpayFetchFn: RazorpayOrderFetcher;

  private readonly challenges = new Map<string, OtpChallengeRecord>();
  private readonly sendRateBuckets = new Map<string, number[]>();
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

    this.otpTtlMs = options.otpTtlMs ?? 5 * 60 * 1000;
    this.tokenTtlMs = options.tokenTtlMs ?? 15 * 60 * 1000;
    this.sessionTtlMs = options.sessionTtlMs ?? 8 * 60 * 60 * 1000;
    this.seatLockTtlMs = options.seatLockTtlMs ?? 5 * 60 * 1000;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.rateWindowMs = options.rateWindowMs ?? 10 * 60 * 1000;
    this.maxSendsPerWindow = options.maxSendsPerWindow ?? 10;
    this.resendCooldownMs = options.resendCooldownMs ?? 12 * 1000;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.getEventsFn = options.getEvents ?? (() => EVENTS);
    this.persistPath = options.persistPath;
    this.storage = options.storage;
    this.getRazorpayKeyIdFn =
      options.getRazorpayKeyId ??
      (() => (process.env.RAZORPAY_KEY_ID || 'rzp_test_U3y7w81yEE3egg').trim());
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
            if (b.razorpayPaymentId) {
              this.processedPaymentIds.set(b.razorpayPaymentId, b);
            }
            if (b.razorpayOrderId) {
              this.processedOrderIds.set(b.razorpayOrderId, b);
            }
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
          if (lock.razorpayOrderId) {
            this.orderIdToLockId.set(lock.razorpayOrderId, lock.lockId);
          }
        }
      }
    }
  }

  public async hydrateFromStorage(): Promise<void> {
    if (!this.storage) return;
    try {
      const snap = await this.storage.getJson<BookingStoreSnapshot>('bookings-state');
      if (snap && typeof snap === 'object') {
        this.importSnapshot(snap);
      }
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
    const conflictSeatId = res.conflictKey?.split(':').pop();
    return { acquired: false, conflictSeatId };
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

  private hashValue(value: string): string {
    return crypto.createHmac('sha256', this.secret).update(value).digest('hex');
  }

  private signTokenPayload(payloadB64: string): string {
    return crypto.createHmac('sha256', this.secret).update(payloadB64).digest('base64url');
  }

  private safeEqualHex(aHex: string, bHex: string): boolean {
    if (typeof aHex !== 'string' || typeof bHex !== 'string') return false;
    if (aHex.length === 0 || aHex.length !== bHex.length) return false;
    const bufA = Buffer.from(aHex, 'hex');
    const bufB = Buffer.from(bHex, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private cleanupExpired(now: number): string[] {
    for (const [id, rec] of this.challenges.entries()) {
      if (rec.expiresAt + 60_000 < now) {
        this.challenges.delete(id);
      }
    }
    for (const [key, timestamps] of this.sendRateBuckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < this.rateWindowMs);
      if (fresh.length === 0) {
        this.sendRateBuckets.delete(key);
      } else {
        this.sendRateBuckets.set(key, fresh);
      }
    }
    const expiredSlots: string[] = [];
    for (const [lockId, lock] of this.seatLocks.entries()) {
      if (lock.released || lock.consumed || now > lock.expiresAt) {
        if (!lock.released && !lock.consumed && now > lock.expiresAt) {
          expiredSlots.push(lock.slotKey);
        }
        if (lock.razorpayOrderId) {
          this.orderIdToLockId.delete(lock.razorpayOrderId);
        }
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
    const now = this.nowFn();
    this.cleanupExpired(now);

    const phone = normalizePhoneNumber(rawPhone);
    if (!phone.valid) {
      return { ok: false, status: 400, error: phone.error };
    }

    const phoneHash = this.hashValue(`phone:${phone.e164}`);
    const bucketKey = `${clientKey}:${phoneHash}`;
    const recentSends = (this.sendRateBuckets.get(bucketKey) ?? []).filter(
      (t) => now - t < this.rateWindowMs
    );

    if (recentSends.length >= this.maxSendsPerWindow) {
      return {
        ok: false,
        status: 429,
        error: 'Too many OTP requests for this number. Please wait a few minutes.',
      };
    }

    const lastSend = recentSends[recentSends.length - 1];
    if (lastSend && now - lastSend < this.resendCooldownMs) {
      const waitSec = Math.ceil((this.resendCooldownMs - (now - lastSend)) / 1000);
      return {
        ok: false,
        status: 429,
        error: `Please wait ${waitSec}s before requesting another OTP.`,
      };
    }

    for (const rec of this.challenges.values()) {
      if (rec.phoneHash === phoneHash && !rec.consumed) {
        rec.consumed = true;
      }
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const challengeId = `chl_${crypto.randomBytes(12).toString('hex')}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = this.hashValue(`${challengeId}:${phoneHash}:${salt}:${otp}`);

    const record: OtpChallengeRecord = {
      id: challengeId,
      phoneHash,
      maskedPhone: phone.masked,
      otpHash,
      salt,
      expiresAt: now + this.otpTtlMs,
      createdAt: now,
      attempts: 0,
      maxAttempts: this.maxAttempts,
      consumed: false,
    };

    this.challenges.set(challengeId, record);
    recentSends.push(now);
    this.sendRateBuckets.set(bucketKey, recentSends);

    return {
      ok: true,
      status: 200,
      challengeId,
      maskedPhone: phone.masked,
      expiresInSeconds: Math.floor(this.otpTtlMs / 1000),
      resendAfterSeconds: Math.ceil(this.resendCooldownMs / 1000),
      // Screen-based OTP preview when SMS gateway is not configured
      sandboxPreviewOtp: process.env.SMS_WEBHOOK_URL ? undefined : otp,
    };
  }

  public verifyOtp(challengeId: string, rawPhone: string, rawOtp: string): VerifyOtpResult {
    const now = this.nowFn();
    this.cleanupExpired(now);

    if (typeof challengeId !== 'string' || !/^chl_[a-f0-9]{24}$/.test(challengeId)) {
      return { ok: false, status: 400, error: 'Invalid OTP session. Please request a new OTP.' };
    }

    const phone = normalizePhoneNumber(rawPhone);
    if (!phone.valid) {
      return { ok: false, status: 400, error: phone.error };
    }

    if (typeof rawOtp !== 'string' || !/^\d{6}$/.test(rawOtp.trim())) {
      return { ok: false, status: 400, error: 'Please enter the 6-digit numeric OTP.' };
    }

    const record = this.challenges.get(challengeId);
    if (!record) {
      return {
        ok: false,
        status: 404,
        error: 'OTP session not found or expired. Request a new code.',
      };
    }

    const phoneHash = this.hashValue(`phone:${phone.e164}`);
    if (!this.safeEqualHex(record.phoneHash, phoneHash)) {
      return { ok: false, status: 403, error: 'Phone number does not match this OTP session.' };
    }

    if (record.consumed) {
      return { ok: false, status: 409, error: 'This OTP code was already used. Request a new code.' };
    }

    if (now > record.expiresAt) {
      record.consumed = true;
      return { ok: false, status: 410, error: 'OTP expired. Please request a fresh code.' };
    }

    if (record.attempts >= record.maxAttempts) {
      record.consumed = true;
      return {
        ok: false,
        status: 423,
        attemptsLeft: 0,
        error: 'Maximum OTP attempts reached. Please request a new code.',
      };
    }

    const candidateHash = this.hashValue(
      `${record.id}:${record.phoneHash}:${record.salt}:${rawOtp.trim()}`
    );

    if (!this.safeEqualHex(record.otpHash, candidateHash)) {
      record.attempts += 1;
      const left = Math.max(0, record.maxAttempts - record.attempts);
      if (left === 0) {
        record.consumed = true;
      }
      return {
        ok: false,
        status: 401,
        attemptsLeft: left,
        error:
          left > 0
            ? `Incorrect OTP. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`
            : 'Incorrect OTP. Maximum attempts reached; request a new OTP.',
      };
    }

    record.consumed = true;

    const verificationPayload = {
      cid: record.id,
      ph: record.phoneHash,
      mp: record.maskedPhone,
      exp: now + this.tokenTtlMs,
    };
    const verB64 = Buffer.from(JSON.stringify(verificationPayload), 'utf8').toString('base64url');
    const verSig = this.signTokenPayload(verB64);

    const sessionPayload = {
      cid: record.id,
      ph: record.phoneHash,
      mp: record.maskedPhone,
      role: 'customer',
      exp: now + this.sessionTtlMs,
    };
    const sessB64 = Buffer.from(JSON.stringify(sessionPayload), 'utf8').toString('base64url');
    const sessSig = this.signTokenPayload(sessB64);

    return {
      ok: true,
      status: 200,
      verificationToken: `${verB64}.${verSig}`,
      customerSessionToken: `${sessB64}.${sessSig}`,
      maskedPhone: record.maskedPhone,
      expiresInSeconds: Math.floor(this.tokenTtlMs / 1000),
    };
  }

  public verifyToken(
    token: string
  ): { valid: boolean; maskedPhone?: string; phoneHash?: string; error?: string } {
    if (typeof token !== 'string' || !token.includes('.')) {
      return { valid: false, error: 'Missing or malformed mobile verification token.' };
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
      return { valid: false, error: 'Invalid verification token format.' };
    }
    const [payloadB64, sigB64] = parts;
    const expectedSig = this.signTokenPayload(payloadB64);

    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, error: 'Verification signature mismatch.' };
    }

    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        cid?: string;
        ph?: string;
        mp?: string;
        exp?: number;
      };
      if (!parsed.exp || this.nowFn() > parsed.exp || !parsed.mp || !parsed.ph) {
        return { valid: false, error: 'Mobile verification expired. Please re-verify OTP.' };
      }
      return { valid: true, maskedPhone: parsed.mp, phoneHash: parsed.ph };
    } catch {
      return { valid: false, error: 'Corrupt verification token payload.' };
    }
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
    return this.verifyToken(authHeader.slice(7).trim());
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
    if (!event) {
      return { ok: false, status: 404, error: 'Selected event not found.' };
    }

    const venue = event.venues.find((v) => v.id === params.venueId);
    if (!venue) {
      return { ok: false, status: 404, error: 'Selected theater or ground not found.' };
    }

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
    const activeLocks = this.getActiveLockedSeatIdsForSlot(slotKey, now);
    const unavailable = new Set([...permanentBooked, ...activeLocks]);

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

    const pricing = calculatePricing(reservedSeats);
    return {
      ok: true,
      event,
      venue,
      slotKey,
      uniqueSeatIds,
      reservedSeats,
      pricing,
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
    if (!seatCheck.ok) {
      return seatCheck;
    }

    const now = this.nowFn();
    const lockId = `lck_${crypto.randomBytes(10).toString('hex')}`;
    const phoneHash = this.hashValue(`phone:${cust.normalized.mobileE164}`);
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
    if (lock.razorpayOrderId) {
      this.orderIdToLockId.delete(lock.razorpayOrderId);
    }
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

    // Return existing order if already generated for this active lock
    if (lock.razorpayOrderId && lock.paymentMode) {
      const keyId = this.getRazorpayKeyIdFn();
      return {
        ok: true,
        status: 200,
        mode: lock.paymentMode,
        razorpayConfigured: lock.paymentMode === 'razorpay_test',
        orderId: lock.razorpayOrderId,
        keyId,
        amountPaise: Math.round(lock.pricing.total * 100),
        currency: 'INR',
        lockId: lock.lockId,
        slotKey: lock.slotKey,
        pricing: lock.pricing,
        expiresAt: lock.expiresAt,
        expiresInSeconds: Math.max(1, Math.floor((lock.expiresAt - now) / 1000)),
      };
    }

    const amountPaise = Math.round(lock.pricing.total * 100);
    const keyId = this.getRazorpayKeyIdFn();
    const keySecret = this.getRazorpayKeySecretFn();

    if (keySecret.length > 0) {
      try {
        const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzpRes = await this.razorpayFetchFn('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: lock.lockId,
            notes: {
              eventId: lock.eventId,
              venueId: lock.venueId,
              showtime: lock.showtime,
              seats: lock.seatIds.join(','),
            },
          }),
        });
        const rzpData = await rzpRes.json();
        const rzpOrderId = typeof rzpData.id === 'string' ? rzpData.id : '';
        if (!rzpRes.ok || !rzpOrderId) {
          if (createdLockHere) this.releaseSeatLock(lock.lockId);
          return {
            ok: false,
            status: 502,
            error: 'Unable to initiate Razorpay test order. Check Razorpay credentials.',
          };
        }

        lock.razorpayOrderId = rzpOrderId;
        lock.paymentMode = 'razorpay_test';
        this.orderIdToLockId.set(rzpOrderId, lock.lockId);

        return {
          ok: true,
          status: 201,
          mode: 'razorpay_test',
          razorpayConfigured: true,
          orderId: rzpOrderId,
          keyId,
          amountPaise,
          currency: 'INR',
          lockId: lock.lockId,
          slotKey: lock.slotKey,
          pricing: lock.pricing,
          expiresAt: lock.expiresAt,
          expiresInSeconds: Math.max(1, Math.floor((lock.expiresAt - now) / 1000)),
        };
      } catch {
        if (createdLockHere) this.releaseSeatLock(lock.lockId);
        return {
          ok: false,
          status: 502,
          error: 'Razorpay API unreachable while creating checkout order.',
        };
      }
    }

    // Server sandbox test order when RAZORPAY_KEY_SECRET is not configured yet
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
      expiresInSeconds: Math.max(1, Math.floor((lock.expiresAt - now) / 1000)),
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
    const sig = crypto
      .createHmac('sha256', this.secret)
      .update(`sim:${orderId}|${paymentId}`)
      .digest('hex');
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

    // Idempotency: return prior confirmed booking without double-booking
    const priorByPayment = this.processedPaymentIds.get(paymentId);
    if (priorByPayment) {
      return {
        ok: true,
        status: 200,
        booking: priorByPayment,
        idempotentReplay: true,
      };
    }
    const priorByOrder = this.processedOrderIds.get(orderId);
    if (priorByOrder) {
      return {
        ok: true,
        status: 200,
        booking: priorByOrder,
        idempotentReplay: true,
      };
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

    if (lock.paymentMode === 'razorpay_test') {
      const keySecret = this.getRazorpayKeySecretFn();
      if (!keySecret) {
        return { ok: false, status: 500, error: 'Razorpay verification secret unavailable.' };
      }
      const expectedSig = crypto
        .createHmac('sha256', keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
      if (!this.safeEqualHex(expectedSig, signature)) {
        return {
          ok: false,
          status: 401,
          error: 'Invalid Razorpay payment signature. Booking was not confirmed.',
        };
      }
    } else {
      const expectedSimSig = crypto
        .createHmac('sha256', this.secret)
        .update(`sim:${orderId}|${paymentId}`)
        .digest('hex');
      if (!this.safeEqualHex(expectedSimSig, signature)) {
        return {
          ok: false,
          status: 401,
          error: 'Invalid sandbox payment signature. Booking was not confirmed.',
        };
      }
    }

    const allowedMethod =
      payload.paymentMethod === 'upi' ||
      payload.paymentMethod === 'card' ||
      payload.paymentMethod === 'netbanking' ||
      payload.paymentMethod === 'razorpay'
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
  ): {
    ok: boolean;
    status: number;
    handled?: boolean;
    event?: string;
    booking?: ConfirmedBooking;
    slotKey?: string;
    error?: string;
  } {
    const webhookSecret = this.getRazorpayWebhookSecretFn();
    if (!webhookSecret) {
      return { ok: false, status: 503, error: 'Webhook verification secret not configured.' };
    }
    if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
      return { ok: false, status: 401, error: 'Missing webhook signature.' };
    }

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');
    if (!this.safeEqualHex(expected, signatureHeader.trim())) {
      return { ok: false, status: 401, error: 'Invalid webhook signature.' };
    }

    let parsed: {
      event?: string;
      payload?: {
        payment?: {
          entity?: { id?: string; order_id?: string; amount?: number; method?: string };
        };
      };
    };
    try {
      parsed = JSON.parse(typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'));
    } catch {
      return { ok: false, status: 400, error: 'Malformed webhook payload.' };
    }

    const eventType = typeof parsed.event === 'string' ? parsed.event : '';
    const entity = parsed.payload?.payment?.entity;
    const orderId = typeof entity?.order_id === 'string' ? entity.order_id : '';
    const paymentId = typeof entity?.id === 'string' ? entity.id : '';
    const paidAmount = typeof entity?.amount === 'number' ? Math.round(entity.amount) : 0;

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
        return { ok: true, status: 200, handled: true, event: eventType, booking: existing };
      }

      const lockId = this.orderIdToLockId.get(orderId);
      const lock = lockId ? this.seatLocks.get(lockId) : undefined;
      if (!lock || lock.released || lock.consumed) {
        return { ok: true, status: 200, handled: false, event: eventType };
      }

      const expectedPaise = Math.round(lock.pricing.total * 100);
      if (paidAmount !== expectedPaise) {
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
      paymentMethod: 'upi' | 'card' | 'netbanking' | 'razorpay';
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

    for (const sid of lock.seatIds) {
      slotBooked.add(sid);
    }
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
      if (!normalized.valid) {
        return { ok: false, status: 400, error: normalized.error };
      }
      maskedPhone = normalized.masked;
      phoneHash = this.hashValue(`phone:${normalized.e164}`);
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
    if (!seatCheck.ok) {
      return seatCheck;
    }

    const serverBookedSet = this.bookedSeatsBySlot.get(seatCheck.slotKey) ?? new Set<string>();
    for (const s of seatCheck.reservedSeats) {
      serverBookedSet.add(s.id);
    }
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
    paymentMethod: 'upi' | 'card' | 'netbanking' | 'razorpay';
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
    const passSignature = this.hashValue(
      `${bookingId}:${slotKey}:${params.reservedSeats.map((s) => s.id).join(',')}:${params.pricing.total}:${params.phoneHash}`
    )
      .slice(0, 12)
      .toUpperCase();
    const qrVerificationToken = this.hashValue(`qr:${bookingId}:${passSignature}`)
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

  public cancelBooking(
    bookingId: string,
    phoneHash: string
  ): { ok: boolean; status: number; booking?: ConfirmedBooking; slotKey?: string; error?: string } {
    if (typeof bookingId !== 'string' || !/^MRD-[A-Z2-9]{6}$/.test(bookingId)) {
      return { ok: false, status: 400, error: 'Invalid booking ID.' };
    }
    const booking = this.confirmedBookings.get(bookingId);
    if (!booking) {
      return { ok: false, status: 404, error: 'Ticket pass not found.' };
    }
    const ownerHash = this.bookingOwnerHash.get(bookingId);
    if (!ownerHash || !this.safeEqualHex(ownerHash, phoneHash)) {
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
      for (const s of booking.seats) {
        slotSet.delete(s.id);
      }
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

  public verifyTicketQr(bookingId: string, code?: string): {
    ok: boolean;
    status: number;
    validForEntry?: boolean;
    booking?: ConfirmedBooking;
    error?: string;
  } {
    const booking = this.getBookingPass(bookingId);
    if (!booking) {
      return { ok: false, status: 404, error: 'Ticket pass not found.' };
    }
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
    if (!booking) {
      return { ok: false, status: 404, error: 'Ticket pass not found.' };
    }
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
