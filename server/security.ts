import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EVENTS, type EventItem, type VenueLocationOption } from '../src/data/events.ts';
import {
  calculatePricing,
  generateBookingId,
  generateVenueSeats,
  type ConfirmedBooking,
  type PricingResult,
  type SeatData,
} from '../src/utils/bookingLogic.ts';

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
}

export interface DirectBookingPayload {
  phone?: string;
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
  error?: string;
}

export function normalizePhoneNumber(rawInput: string): NormalizedPhoneResult {
  if (typeof rawInput !== 'string') {
    return { valid: false, e164: '', masked: '', error: 'Phone number is required.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, e164: '', masked: '', error: 'Please enter your mobile number.' };
  }

  const hasPlus = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/[^\d]/g, '');

  // Support standard 10-digit Indian mobile numbers (starting 6-9)
  let e164 = '';
  if (!hasPlus && /^[6-9]\d{9}$/.test(digitsOnly)) {
    e164 = `+91${digitsOnly}`;
  } else if (!hasPlus && /^91[6-9]\d{9}$/.test(digitsOnly)) {
    e164 = `+${digitsOnly}`;
  } else if (hasPlus && /^[1-9]\d{7,14}$/.test(digitsOnly)) {
    e164 = `+${digitsOnly}`;
  } else if (!hasPlus && /^[1-9]\d{9,14}$/.test(digitsOnly)) {
    e164 = `+${digitsOnly}`;
  } else {
    return {
      valid: false,
      e164: '',
      masked: '',
      error: 'Enter a valid 10-digit mobile number or international number with country code.',
    };
  }

  const visibleTail = e164.slice(-4);
  const countryPrefix = e164.startsWith('+91') ? '+91' : e164.slice(0, Math.min(3, e164.length - 4));
  const masked = `${countryPrefix} •••••${visibleTail}`;

  return { valid: true, e164, masked };
}

export interface SecurityStoreOptions {
  hmacSecret?: string;
  otpTtlMs?: number;
  tokenTtlMs?: number;
  maxAttempts?: number;
  rateWindowMs?: number;
  maxSendsPerWindow?: number;
  resendCooldownMs?: number;
  nowFn?: () => number;
  getEvents?: () => EventItem[];
  persistPath?: string;
}

export class BookingSecurityService {
  private readonly secret: string;
  private readonly otpTtlMs: number;
  private readonly tokenTtlMs: number;
  private readonly maxAttempts: number;
  private readonly rateWindowMs: number;
  private readonly maxSendsPerWindow: number;
  private readonly resendCooldownMs: number;
  private readonly nowFn: () => number;
  private readonly getEventsFn: () => EventItem[];
  private readonly persistPath?: string;

  private readonly challenges = new Map<string, OtpChallengeRecord>();
  private readonly sendRateBuckets = new Map<string, number[]>();
  private readonly bookedSeatsBySlot = new Map<string, Set<string>>();
  private readonly confirmedBookings = new Map<string, ConfirmedBooking>();

  constructor(options: SecurityStoreOptions = {}) {
    this.secret =
      options.hmacSecret && options.hmacSecret.length >= 16
        ? options.hmacSecret
        : process.env.OTP_HMAC_SECRET && process.env.OTP_HMAC_SECRET.length >= 16
        ? process.env.OTP_HMAC_SECRET
        : crypto.randomBytes(32).toString('hex');

    this.otpTtlMs = options.otpTtlMs ?? 5 * 60 * 1000;
    this.tokenTtlMs = options.tokenTtlMs ?? 15 * 60 * 1000;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.rateWindowMs = options.rateWindowMs ?? 10 * 60 * 1000;
    this.maxSendsPerWindow = options.maxSendsPerWindow ?? 10;
    this.resendCooldownMs = options.resendCooldownMs ?? 12 * 1000;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.getEventsFn = options.getEvents ?? (() => EVENTS);
    this.persistPath = options.persistPath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as {
        bookedSeatsBySlot?: Record<string, string[]>;
        confirmedBookings?: ConfirmedBooking[];
      };
      if (raw.bookedSeatsBySlot && typeof raw.bookedSeatsBySlot === 'object') {
        for (const [slot, seats] of Object.entries(raw.bookedSeatsBySlot)) {
          if (Array.isArray(seats)) {
            this.bookedSeatsBySlot.set(slot, new Set(seats.filter((s) => typeof s === 'string')));
          }
        }
      }
      if (Array.isArray(raw.confirmedBookings)) {
        for (const b of raw.confirmedBookings) {
          if (b && typeof b.bookingId === 'string') {
            this.confirmedBookings.set(b.bookingId, b);
          }
        }
      }
    } catch {
      // ignore corrupt or unreadable persistence file
    }
  }

  private saveToDisk(): void {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const payload = {
        bookedSeatsBySlot: Object.fromEntries(
          Array.from(this.bookedSeatsBySlot.entries()).map(([k, v]) => [k, Array.from(v)])
        ),
        confirmedBookings: Array.from(this.confirmedBookings.values()),
      };
      fs.writeFileSync(this.persistPath, JSON.stringify(payload), 'utf8');
    } catch {
      // ignore write errors on ephemeral/read-only filesystems
    }
  }

  private hashValue(value: string): string {
    return crypto.createHmac('sha256', this.secret).update(value).digest('hex');
  }

  private signTokenPayload(payloadB64: string): string {
    return crypto.createHmac('sha256', this.secret).update(payloadB64).digest('base64url');
  }

  private safeEqualHex(aHex: string, bHex: string): boolean {
    if (aHex.length !== bHex.length) return false;
    const bufA = Buffer.from(aHex, 'hex');
    const bufB = Buffer.from(bHex, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private cleanupExpired(now: number): void {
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

    // Invalidate any prior active challenges for this same phone number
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
      // Hackathon MVP preview code so users & verification bots can test without external SMS billing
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
      return { ok: false, status: 404, error: 'OTP session not found or expired. Request a new code.' };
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

    // Consume challenge on success so it cannot be replayed
    record.consumed = true;

    const exp = now + this.tokenTtlMs;
    const payload = {
      cid: record.id,
      ph: record.phoneHash,
      mp: record.maskedPhone,
      exp,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = this.signTokenPayload(payloadB64);

    return {
      ok: true,
      status: 200,
      verificationToken: `${payloadB64}.${sig}`,
      maskedPhone: record.maskedPhone,
      expiresInSeconds: Math.floor(this.tokenTtlMs / 1000),
    };
  }

  public verifyToken(token: string): { valid: boolean; maskedPhone?: string; phoneHash?: string; error?: string } {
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

  public getSlotBookedSeatIds(eventId: string, venueId: string, showtime: string): string[] {
    const slotKey = `${eventId}::${venueId}::${showtime}`;
    return Array.from(this.bookedSeatsBySlot.get(slotKey) ?? []);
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
  }): ConfirmBookingResult {
    const event: EventItem | undefined = this.getEventsFn().find((e) => e.id === params.eventId);
    if (!event) {
      return { ok: false, status: 404, error: 'Selected event not found.' };
    }

    const venue: VenueLocationOption | undefined = event.venues.find(
      (v) => v.id === params.venueId
    );
    if (!venue) {
      return { ok: false, status: 404, error: 'Selected theater or ground not found.' };
    }

    if (typeof params.showtime !== 'string' || !venue.showtimes.includes(params.showtime)) {
      return { ok: false, status: 400, error: 'Invalid showtime for this venue.' };
    }

    if (!['upi', 'card', 'netbanking'].includes(params.paymentMethod)) {
      return { ok: false, status: 400, error: 'Invalid payment method.' };
    }

    if (!Array.isArray(params.seatIds) || params.seatIds.length === 0) {
      return { ok: false, status: 400, error: 'Select at least one seat before booking.' };
    }

    if (params.seatIds.length > 10) {
      return { ok: false, status: 400, error: 'Maximum 10 seats allowed per booking.' };
    }

    const uniqueSeatIds = Array.from(
      new Set(params.seatIds.filter((s): s is string => typeof s === 'string' && s.length <= 20))
    );
    if (uniqueSeatIds.length !== params.seatIds.length) {
      return { ok: false, status: 400, error: 'Duplicate or invalid seat IDs detected.' };
    }

    const slotKey = `${event.id}::${venue.id}::${params.showtime}`;
    const serverBookedSet = this.bookedSeatsBySlot.get(slotKey) ?? new Set<string>();
    const authoritativeSeats = generateVenueSeats(
      event.venueType,
      slotKey,
      serverBookedSet,
      venue.tierPrices
    );
    const byId = new Map<string, SeatData>(authoritativeSeats.map((s) => [s.id, s]));

    const reservedSeats: SeatData[] = [];
    for (const sid of uniqueSeatIds) {
      const seat = byId.get(sid);
      if (!seat) {
        return { ok: false, status: 400, error: `Seat ${sid} does not exist in this venue.` };
      }
      if (seat.status === 'booked') {
        return {
          ok: false,
          status: 409,
          error: `Seat ${sid} has already been booked. Please pick another seat.`,
        };
      }
      reservedSeats.push({ ...seat, status: 'booked' });
    }

    // Atomic server seat lock
    for (const s of reservedSeats) {
      serverBookedSet.add(s.id);
    }
    this.bookedSeatsBySlot.set(slotKey, serverBookedSet);

    // Server-authoritative pricing calculation (never trusting client totals)
    const pricing: PricingResult = calculatePricing(reservedSeats);
    const bookingId = generateBookingId('MRD');
    const passSignature = this.hashValue(
      `${bookingId}:${slotKey}:${uniqueSeatIds.join(',')}:${pricing.total}:${params.phoneHash}`
    )
      .slice(0, 12)
      .toUpperCase();

    const booking: ConfirmedBooking = {
      bookingId,
      eventId: event.id,
      eventTitle: event.title,
      venueId: venue.id,
      venueName: venue.name,
      venueAreaTag: venue.areaTag,
      venueType: event.venueType,
      showtime: params.showtime,
      seats: reservedSeats,
      pricing,
      verifiedPhoneMasked: params.maskedPhone,
      passSignature,
      paymentMethod: params.paymentMethod,
      createdAt: new Date(this.nowFn()).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    this.confirmedBookings.set(bookingId, booking);
    this.saveToDisk();

    return { ok: true, status: 201, booking };
  }

  public getBookingPass(bookingId: string): ConfirmedBooking | null {
    if (typeof bookingId !== 'string' || !/^MRD-[A-Z2-9]{6}$/.test(bookingId)) {
      return null;
    }
    return this.confirmedBookings.get(bookingId) ?? null;
  }
}
