import crypto from 'node:crypto';
import { validateIndianMobile } from '../src/utils/bookingLogic.ts';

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

/** Normalize an Indian or international E.164 mobile number and return a masked representation. */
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

export function hashHmacHex(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function signHmacB64Url(secret: string, payloadB64: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function safeEqualHex(aHex: string, bHex: string): boolean {
  if (typeof aHex !== 'string' || typeof bHex !== 'string') return false;
  if (aHex.length === 0 || aHex.length !== bHex.length) return false;
  const bufA = Buffer.from(aHex, 'hex');
  const bufB = Buffer.from(bHex, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface OtpStoreConfig {
  secret: string;
  otpTtlMs: number;
  tokenTtlMs: number;
  sessionTtlMs: number;
  maxAttempts: number;
  rateWindowMs: number;
  maxSendsPerWindow: number;
  resendCooldownMs: number;
  nowFn: () => number;
}

/** Manages screen-based OTP challenges, rate buckets, and HMAC customer tokens. */
export class OtpChallengeManager {
  private readonly cfg: OtpStoreConfig;
  private readonly challenges = new Map<string, OtpChallengeRecord>();
  private readonly sendRateBuckets = new Map<string, number[]>();

  constructor(cfg: OtpStoreConfig) {
    this.cfg = cfg;
  }

  public cleanupExpired(now: number): void {
    for (const [id, rec] of this.challenges.entries()) {
      if (rec.expiresAt + 60_000 < now) {
        this.challenges.delete(id);
      }
    }
    for (const [key, timestamps] of this.sendRateBuckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < this.cfg.rateWindowMs);
      if (fresh.length === 0) {
        this.sendRateBuckets.delete(key);
      } else {
        this.sendRateBuckets.set(key, fresh);
      }
    }
  }

  public sendOtp(rawPhone: string, clientKey = 'local'): SendOtpResult {
    const now = this.cfg.nowFn();
    this.cleanupExpired(now);

    const phone = normalizePhoneNumber(rawPhone);
    if (!phone.valid) {
      return { ok: false, status: 400, error: phone.error };
    }

    const phoneHash = hashHmacHex(this.cfg.secret, `phone:${phone.e164}`);
    const bucketKey = `${clientKey}:${phoneHash}`;
    const recentSends = (this.sendRateBuckets.get(bucketKey) ?? []).filter(
      (t) => now - t < this.cfg.rateWindowMs
    );

    if (recentSends.length >= this.cfg.maxSendsPerWindow) {
      return {
        ok: false,
        status: 429,
        error: 'Too many OTP requests for this number. Please wait a few minutes.',
      };
    }

    const lastSend = recentSends[recentSends.length - 1];
    if (lastSend && now - lastSend < this.cfg.resendCooldownMs) {
      const waitSec = Math.ceil((this.cfg.resendCooldownMs - (now - lastSend)) / 1000);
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
    const otpHash = hashHmacHex(this.cfg.secret, `${challengeId}:${phoneHash}:${salt}:${otp}`);

    const record: OtpChallengeRecord = {
      id: challengeId,
      phoneHash,
      maskedPhone: phone.masked,
      otpHash,
      salt,
      expiresAt: now + this.cfg.otpTtlMs,
      createdAt: now,
      attempts: 0,
      maxAttempts: this.cfg.maxAttempts,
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
      expiresInSeconds: Math.floor(this.cfg.otpTtlMs / 1000),
      resendAfterSeconds: Math.ceil(this.cfg.resendCooldownMs / 1000),
      sandboxPreviewOtp: process.env.SMS_WEBHOOK_URL ? undefined : otp,
    };
  }

  public verifyOtp(challengeId: string, rawPhone: string, rawOtp: string): VerifyOtpResult {
    const now = this.cfg.nowFn();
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

    const phoneHash = hashHmacHex(this.cfg.secret, `phone:${phone.e164}`);
    if (!safeEqualHex(record.phoneHash, phoneHash)) {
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

    const candidateHash = hashHmacHex(
      this.cfg.secret,
      `${record.id}:${record.phoneHash}:${record.salt}:${rawOtp.trim()}`
    );

    if (!safeEqualHex(record.otpHash, candidateHash)) {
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

    const verB64 = Buffer.from(
      JSON.stringify({
        cid: record.id,
        ph: record.phoneHash,
        mp: record.maskedPhone,
        exp: now + this.cfg.tokenTtlMs,
      }),
      'utf8'
    ).toString('base64url');
    const verSig = signHmacB64Url(this.cfg.secret, verB64);

    const sessB64 = Buffer.from(
      JSON.stringify({
        cid: record.id,
        ph: record.phoneHash,
        mp: record.maskedPhone,
        role: 'customer',
        exp: now + this.cfg.sessionTtlMs,
      }),
      'utf8'
    ).toString('base64url');
    const sessSig = signHmacB64Url(this.cfg.secret, sessB64);

    return {
      ok: true,
      status: 200,
      verificationToken: `${verB64}.${verSig}`,
      customerSessionToken: `${sessB64}.${sessSig}`,
      maskedPhone: record.maskedPhone,
      expiresInSeconds: Math.floor(this.cfg.tokenTtlMs / 1000),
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
    const expectedSig = signHmacB64Url(this.cfg.secret, payloadB64);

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
      if (!parsed.exp || this.cfg.nowFn() > parsed.exp || !parsed.mp || !parsed.ph) {
        return { valid: false, error: 'Mobile verification expired. Please re-verify OTP.' };
      }
      return { valid: true, maskedPhone: parsed.mp, phoneHash: parsed.ph };
    } catch {
      return { valid: false, error: 'Corrupt verification token payload.' };
    }
  }
}
