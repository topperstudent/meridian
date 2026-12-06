import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PartnerListingService, type PartnerAuthSession } from './server/listings.ts';
import {
  createRateLimitMiddleware,
  getRequestClientIp,
  SlidingWindowRateLimiter,
} from './server/rateLimit.ts';
import { BookingSecurityService, type RazorpayOrderFetcher } from './server/security.ts';
import { createDurableStorageFromEnv, type DurableStorageAdapter } from './server/storage.ts';
import {
  prefersHtmlResponse,
  renderTicketVerifyErrorHtml,
  renderTicketVerifyHtml,
} from './server/ticketHtml.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CreateAppOptions {
  dataDir?: string;
  storage?: DurableStorageAdapter;
  hmacSecret?: string;
  seatLockTtlMs?: number;
  maxOtpAttempts?: number;
  resendCooldownMs?: number;
  nowFn?: () => number;
  getEnvAdminPasscode?: () => string;
  getRazorpayKeyId?: () => string;
  getRazorpayKeySecret?: () => string;
  getRazorpayWebhookSecret?: () => string;
  razorpayFetch?: RazorpayOrderFetcher;
  disableSweepInterval?: boolean;
}

interface AuthedRequest extends Request {
  partnerSession?: PartnerAuthSession;
}

interface CustomerAuthedRequest extends Request {
  customerSession?: { phoneHash: string; maskedPhone: string };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function isAllowedOrigin(originHeader: string, hostHeader: string | undefined): boolean {
  try {
    const parsed = new URL(originHeader);
    if (hostHeader && parsed.host === hostHeader) {
      return true;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return true;
    }
    if (hostname === 'aistudio.google.com') {
      return true;
    }
    const vercelHosts = [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().toLowerCase());
    if (vercelHosts.includes(parsed.host.toLowerCase())) {
      return true;
    }
    const configuredOrigins = (process.env.FRONTEND_ORIGIN || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (configuredOrigins.includes(originHeader)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function createMeridianApp(options: CreateAppOptions = {}) {
  const isProduction = process.env.NODE_ENV === 'production';
  const dataDir = options.dataDir ?? path.resolve(__dirname, '.data');
  const storage =
    options.storage ??
    createDurableStorageFromEnv({
      dataDir: options.dataDir === '' ? '' : dataDir,
    });
  const app = express();

  const listingService = new PartnerListingService({
    hmacSecret: options.hmacSecret,
    getEnvAdminPasscode: options.getEnvAdminPasscode,
    persistPath: options.dataDir === '' ? undefined : path.join(dataDir, 'listings.json'),
    storage,
  });

  const securityService = new BookingSecurityService({
    hmacSecret: options.hmacSecret,
    seatLockTtlMs: options.seatLockTtlMs,
    maxAttempts: options.maxOtpAttempts,
    resendCooldownMs: options.resendCooldownMs,
    nowFn: options.nowFn,
    getEvents: () => listingService.getAllEventsForValidation(),
    persistPath: options.dataDir === '' ? undefined : path.join(dataDir, 'bookings.json'),
    storage,
    getRazorpayKeyId: options.getRazorpayKeyId,
    getRazorpayKeySecret: options.getRazorpayKeySecret,
    getRazorpayWebhookSecret: options.getRazorpayWebhookSecret,
    razorpayFetch: options.razorpayFetch,
  });

  let hydrateInFlight: Promise<void> | null = null;
  async function ensureHydrated(): Promise<void> {
    if (!storage.isShared) return;
    if (!hydrateInFlight) {
      hydrateInFlight = Promise.all([
        listingService.hydrateFromStorage(),
        securityService.hydrateFromStorage(),
      ])
        .then(() => undefined)
        .finally(() => {
          hydrateInFlight = null;
        });
    }
    await hydrateInFlight;
  }

  app.disable('x-powered-by');
  if (process.env.VERCEL === '1' || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  // Security headers (including Razorpay Checkout domains + AI Studio iframe compatibility)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (isProduction) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' https://apis.google.com https://checkout.razorpay.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://*.googleusercontent.com https://cdn.razorpay.com; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://accounts.google.com https://api.razorpay.com https://lumberjack.razorpay.com; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://api.razorpay.com https://checkout.razorpay.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://aistudio.google.com https://*.google.com"
      );
    }
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Strict Origin guard for mutating API routes (exempting server-to-server webhook)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/payments/razorpay/webhook') {
      next();
      return;
    }
    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.length > 0) {
      if (!isAllowedOrigin(origin, req.headers.host)) {
        res.status(403).json({ ok: false, error: 'Cross-origin request blocked by CORS policy.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Hydrate shared remote state on cold serverless invocations before handling API routes
  if (storage.isShared) {
    app.use('/api', (_req: Request, _res: Response, next: NextFunction) => {
      void ensureHydrated().then(() => next(), next);
    });
  }

  // Raw body webhook handler BEFORE JSON body parser so exact payload HMAC verifies
  app.post(
    '/api/payments/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '64kb' }),
    async (req: Request, res: Response) => {
      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = typeof sigHeader === 'string' ? sigHeader : '';
      const rawBody = Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body ?? {});
      const result = securityService.handleRazorpayWebhook(rawBody, signature);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      if (result.handled) {
        await securityService.flushToStorage();
      }
      if (result.slotKey) {
        const [evId, venId, st] = result.slotKey.split('::');
        if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
      }
      res.status(200).json({ ok: true, handled: Boolean(result.handled), event: result.event });
    }
  );

  app.use(express.json({ limit: '32kb' }));

  const limiter = new SlidingWindowRateLimiter();
  const authRateLimit = createRateLimitMiddleware(limiter, {
    windowMs: 5 * 60 * 1000,
    maxRequests: 15,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please wait a few minutes.',
  });
  const otpRateLimit = createRateLimitMiddleware(limiter, {
    windowMs: 5 * 60 * 1000,
    maxRequests: 20,
    keyPrefix: 'otp',
    message: 'Too many OTP requests from this IP. Please slow down.',
  });
  const bookingRateLimit = createRateLimitMiddleware(limiter, {
    windowMs: 60 * 1000,
    maxRequests: 40,
    keyPrefix: 'booking',
    message: 'Too many booking requests. Please wait a moment before retrying.',
  });
  const qrRateLimit = createRateLimitMiddleware(limiter, {
    windowMs: 60 * 1000,
    maxRequests: 25,
    keyPrefix: 'qr',
    message: 'Too many ticket verification attempts. Please wait a minute.',
  });

  function requirePartnerAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const session = listingService.verifyAuthToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Authentication required. Please sign in.' });
      return;
    }
    req.partnerSession = session;
    next();
  }

  function requireCustomerAuth(req: CustomerAuthedRequest, res: Response, next: NextFunction) {
    const check = securityService.verifyCustomerAuthHeader(req.headers.authorization);
    if (!check.valid || !check.phoneHash || !check.maskedPhone) {
      res.status(401).json({ ok: false, error: check.error ?? 'Customer sign-in required.' });
      return;
    }
    req.customerSession = { phoneHash: check.phoneHash, maskedPhone: check.maskedPhone };
    next();
  }

  const slotStreamClients = new Map<string, Set<Response>>();

  function broadcastSlotBookedSeats(eventId: string, venueId: string, showtime: string): void {
    const slotKey = `${eventId}::${venueId}::${showtime}`;
    const clients = slotStreamClients.get(slotKey);
    if (!clients || clients.size === 0) return;
    const seatIds = securityService.getSlotBookedSeatIds(eventId, venueId, showtime);
    const payload = `event: booked\ndata: ${JSON.stringify({ seatIds })}\n\n`;
    for (const client of clients) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
  }

  if (!options.disableSweepInterval) {
    const sweepTimer = setInterval(() => {
      const expiredSlots = securityService.purgeExpiredLocks();
      for (const slotKey of new Set(expiredSlots)) {
        const [evId, venId, st] = slotKey.split('::');
        if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
      }
    }, 15_000);
    sweepTimer.unref();
  }

  // 1. Health & Public Catalog
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'meridian-booking-api',
      persistence: storage.mode,
      sharedPersistence: storage.isShared,
    });
  });

  app.get('/api/catalog', (_req: Request, res: Response) => {
    res.json({ ok: true, events: listingService.getPublicCatalog() });
  });

  app.get('/api/slots/:eventId/:venueId/booked', (req: Request, res: Response) => {
    const { eventId, venueId } = req.params;
    const showtime = typeof req.query.showtime === 'string' ? req.query.showtime : '';
    if (!eventId || !venueId || !showtime) {
      res.status(400).json({ ok: false, error: 'Missing event, venue, or showtime.' });
      return;
    }
    const seatIds = securityService.getSlotBookedSeatIds(
      String(eventId),
      String(venueId),
      showtime
    );
    res.json({ ok: true, seatIds });
  });

  app.get('/api/slots/:eventId/:venueId/stream', (req: Request, res: Response) => {
    const eventId = String(req.params.eventId || '');
    const venueId = String(req.params.venueId || '');
    const showtime = typeof req.query.showtime === 'string' ? req.query.showtime : '';
    if (!eventId || !venueId || !showtime) {
      res.status(400).json({ ok: false, error: 'Missing event, venue, or showtime.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const slotKey = `${eventId}::${venueId}::${showtime}`;
    let clients = slotStreamClients.get(slotKey);
    if (!clients) {
      clients = new Set();
      slotStreamClients.set(slotKey, clients);
    }
    clients.add(res);

    const initialSeats = securityService.getSlotBookedSeatIds(eventId, venueId, showtime);
    res.write(`event: booked\ndata: ${JSON.stringify({ seatIds: initialSeats })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const set = slotStreamClients.get(slotKey);
      if (set) {
        set.delete(res);
        if (set.size === 0) {
          slotStreamClients.delete(slotKey);
        }
      }
    });
  });

  // 2. Partner / Admin Auth Routes
  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    res.json({ ok: true, ...listingService.getAdminAuthStatus() });
  });

  app.post('/api/admin/auth/claim', authRateLimit, async (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = listingService.claimFirstRunAdmin(passcode);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await listingService.flushToStorage();
    res.status(201).json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/admin/auth/login', authRateLimit, (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = listingService.loginAdmin(passcode);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/partner/register', authRateLimit, async (req: Request, res: Response) => {
    const result = listingService.registerPartner({
      organizationName:
        typeof req.body?.organizationName === 'string' ? req.body.organizationName : '',
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await listingService.flushToStorage();
    res.status(201).json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/partner/login', authRateLimit, (req: Request, res: Response) => {
    const result = listingService.loginPartner({
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/partner/quick-access', authRateLimit, (req: Request, res: Response) => {
    const orgName =
      isPlainObject(req.body) && typeof req.body.organizationName === 'string'
        ? req.body.organizationName
        : '';
    const result = listingService.quickPartnerAccess(orgName);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, session: result.session });
  });

  // 3. Partner & Admin Listing Management
  app.get('/api/partner/listings', requirePartnerAuth, (req: AuthedRequest, res: Response) => {
    const session = req.partnerSession!;
    const listings = listingService.getManagedListings(session);
    res.json({ ok: true, listings, events: listingService.getPublicCatalog() });
  });

  app.post(
    '/api/partner/listings',
    requirePartnerAuth,
    async (req: AuthedRequest, res: Response) => {
      const session = req.partnerSession!;
      const result = listingService.createListing(session, req.body);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await listingService.flushToStorage();
      res.status(201).json({
        ok: true,
        listing: result.listing,
        eventId: result.eventId,
        events: listingService.getPublicCatalog(),
      });
    }
  );

  app.patch(
    '/api/partner/listings/:venueId',
    requirePartnerAuth,
    async (req: AuthedRequest, res: Response) => {
      const session = req.partnerSession!;
      const result = listingService.updateListing(
        session,
        String(req.params.venueId || ''),
        req.body
      );
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await listingService.flushToStorage();
      res.json({
        ok: true,
        listing: result.listing,
        events: listingService.getPublicCatalog(),
      });
    }
  );

  app.delete(
    '/api/partner/listings/:venueId',
    requirePartnerAuth,
    async (req: AuthedRequest, res: Response) => {
      const session = req.partnerSession!;
      const result = listingService.deleteListing(
        session,
        String(req.params.venueId || '')
      );
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await listingService.flushToStorage();
      res.json({ ok: true, events: listingService.getPublicCatalog() });
    }
  );

  // 4. Customer Mobile Auth & Screen-Based OTP
  app.post('/api/otp/send', otpRateLimit, (req: Request, res: Response) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const result = securityService.sendOtp(phone, getRequestClientIp(req));
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(200).json({
      ok: true,
      challengeId: result.challengeId,
      maskedPhone: result.maskedPhone,
      expiresInSeconds: result.expiresInSeconds,
      resendAfterSeconds: result.resendAfterSeconds,
      ...(result.sandboxPreviewOtp ? { sandboxPreviewOtp: result.sandboxPreviewOtp } : {}),
    });
  });

  app.post('/api/otp/verify', otpRateLimit, (req: Request, res: Response) => {
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp : '';

    const result = securityService.verifyOtp(challengeId, phone, otp);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        error: result.error,
        ...(typeof result.attemptsLeft === 'number' ? { attemptsLeft: result.attemptsLeft } : {}),
      });
      return;
    }
    res.status(200).json({
      ok: true,
      verificationToken: result.verificationToken,
      customerSessionToken: result.customerSessionToken,
      maskedPhone: result.maskedPhone,
      expiresInSeconds: result.expiresInSeconds,
    });
  });

  app.get(
    '/api/customer/bookings',
    requireCustomerAuth,
    (req: CustomerAuthedRequest, res: Response) => {
      const bookings = securityService.getCustomerBookings(req.customerSession!.phoneHash);
      res.json({
        ok: true,
        maskedPhone: req.customerSession!.maskedPhone,
        bookings,
      });
    }
  );

  app.post(
    '/api/bookings/:bookingId/cancel',
    bookingRateLimit,
    requireCustomerAuth,
    async (req: CustomerAuthedRequest, res: Response) => {
      const bookingId = String(req.params.bookingId || '');
      const result = securityService.cancelBooking(bookingId, req.customerSession!.phoneHash);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await securityService.flushToStorage();
      if (result.slotKey) {
        const [evId, venId, st] = result.slotKey.split('::');
        if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
      }
      res.json({ ok: true, booking: result.booking });
    }
  );

  // 5. Seat Locking & Razorpay Test Mode Checkout
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    res.json({ ok: true, ...securityService.getPublicPaymentConfig() });
  });

  app.post('/api/bookings/lock', bookingRateLimit, async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid request payload.' });
      return;
    }
    const body = req.body;
    const result = securityService.createSeatLock({
      eventId: typeof body.eventId === 'string' ? body.eventId : '',
      venueId: typeof body.venueId === 'string' ? body.venueId : '',
      showtime: typeof body.showtime === 'string' ? body.showtime : '',
      seatIds: Array.isArray(body.seatIds) ? body.seatIds : [],
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      email: typeof body.email === 'string' ? body.email : '',
    });
    if (!result.ok || !result.lockId || !result.slotKey || !result.seatIds) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    const distLock = await securityService.acquireDistributedSeatLocks(
      result.slotKey,
      result.seatIds,
      result.lockId
    );
    if (!distLock.acquired) {
      securityService.releaseSeatLock(result.lockId);
      res.status(409).json({
        ok: false,
        error: `Seat ${distLock.conflictSeatId ?? ''} is already locked in another session. Please choose another seat.`.trim(),
      });
      return;
    }
    await securityService.flushToStorage();
    const [evId, venId, st] = result.slotKey.split('::');
    if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
    res.status(201).json(result);
  });

  app.post('/api/bookings/release', bookingRateLimit, async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid request payload.' });
      return;
    }
    const lockId = typeof req.body.lockId === 'string' ? req.body.lockId : '';
    const existingLock = securityService.getLockSnapshot(lockId);
    const result = securityService.releaseSeatLock(lockId);
    if (existingLock && result.released) {
      await securityService.releaseDistributedSeatLocks(
        existingLock.slotKey,
        existingLock.seatIds,
        existingLock.lockId
      );
      await securityService.flushToStorage();
    }
    if (result.slotKey) {
      const [evId, venId, st] = result.slotKey.split('::');
      if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
    }
    res.json({ ok: true, released: result.released });
  });

  app.post('/api/payments/razorpay/order', bookingRateLimit, async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid order payload.' });
      return;
    }
    const body = req.body;
    const hadExistingLockId = typeof body.lockId === 'string' && body.lockId.trim().length > 0;
    const result = await securityService.createRazorpayOrder({
      lockId: hadExistingLockId ? String(body.lockId) : undefined,
      eventId: typeof body.eventId === 'string' ? body.eventId : '',
      venueId: typeof body.venueId === 'string' ? body.venueId : '',
      showtime: typeof body.showtime === 'string' ? body.showtime : '',
      seatIds: Array.isArray(body.seatIds) ? body.seatIds : [],
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      email: typeof body.email === 'string' ? body.email : '',
    });
    if (!result.ok || !result.lockId) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    if (!hadExistingLockId && result.slotKey) {
      const lockRec = securityService.getLockSnapshot(result.lockId);
      if (lockRec) {
        const distLock = await securityService.acquireDistributedSeatLocks(
          result.slotKey,
          lockRec.seatIds,
          result.lockId
        );
        if (!distLock.acquired) {
          securityService.releaseSeatLock(result.lockId);
          res.status(409).json({
            ok: false,
            error: `Seat ${distLock.conflictSeatId ?? ''} is already reserved in another checkout.`,
          });
          return;
        }
      }
    }
    await securityService.flushToStorage();
    if (result.slotKey) {
      const [evId, venId, st] = result.slotKey.split('::');
      if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
    }
    res.status(result.status).json(result);
  });

  app.post('/api/payments/razorpay/test-simulate', bookingRateLimit, (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid simulation payload.' });
      return;
    }
    const lockId = typeof req.body.lockId === 'string' ? req.body.lockId : '';
    const orderId = typeof req.body.orderId === 'string' ? req.body.orderId : '';
    const result = securityService.issueTestSimulatorPayment(lockId, orderId);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/payments/razorpay/verify', bookingRateLimit, async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid payment verification payload.' });
      return;
    }
    const body = req.body;
    const result = securityService.verifyRazorpayPayment({
      lockId: typeof body.lockId === 'string' ? body.lockId : '',
      razorpayOrderId: typeof body.razorpayOrderId === 'string' ? body.razorpayOrderId : '',
      razorpayPaymentId: typeof body.razorpayPaymentId === 'string' ? body.razorpayPaymentId : '',
      razorpaySignature: typeof body.razorpaySignature === 'string' ? body.razorpaySignature : '',
      clientAmountPaise:
        typeof body.clientAmountPaise === 'number' ? body.clientAmountPaise : undefined,
      paymentMethod:
        body.paymentMethod === 'upi' ||
        body.paymentMethod === 'card' ||
        body.paymentMethod === 'netbanking' ||
        body.paymentMethod === 'razorpay'
          ? body.paymentMethod
          : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await securityService.flushToStorage();
    if (result.slotKey) {
      const [evId, venId, st] = result.slotKey.split('::');
      if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
    }
    res.status(result.status).json({
      ok: true,
      booking: result.booking,
      ...(result.idempotentReplay ? { idempotentReplay: true } : {}),
    });
  });

  // 6. Payment-Bypass Routes Disabled (Enforce Razorpay Order + Verification)
  app.post('/api/bookings/confirm', bookingRateLimit, (_req: Request, res: Response) => {
    res.status(403).json({
      ok: false,
      error: 'Direct booking bypass is disabled. Complete Razorpay Checkout verification.',
    });
  });

  app.post('/api/bookings/direct', bookingRateLimit, (_req: Request, res: Response) => {
    res.status(403).json({
      ok: false,
      error: 'Unverified direct seat reservation is disabled. Complete Razorpay Checkout verification.',
    });
  });

  // 7. Cryptographic QR Verification & Single-Use Ticket Redemption (Zero PII leaked)
  app.get('/api/bookings/verify/:bookingId', qrRateLimit, (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const result = securityService.verifyTicketQr(String(req.params.bookingId || ''), code);
    const wantsHtml = prefersHtmlResponse(req.headers.accept);
    if (!result.ok || !result.booking) {
      const errMsg = result.error ?? 'Ticket pass not found.';
      if (wantsHtml) {
        res.status(result.status).type('html').send(renderTicketVerifyErrorHtml(result.status, errMsg));
        return;
      }
      res.status(result.status).json({ ok: false, error: errMsg });
      return;
    }
    const b = result.booking;
    if (wantsHtml) {
      res
        .status(200)
        .type('html')
        .send(renderTicketVerifyHtml(b, Boolean(result.validForEntry), code));
      return;
    }
    res.json({
      ok: true,
      verified: Boolean(result.validForEntry),
      bookingId: b.bookingId,
      eventTitle: b.eventTitle,
      ...(b.eventDateLabel ? { eventDateLabel: b.eventDateLabel } : {}),
      venueName: b.venueName,
      showtime: b.showtime,
      seatIds: b.seats.map((s) => s.id),
      verifiedPhoneMasked: b.verifiedPhoneMasked,
      paymentStatus: b.paymentStatus ?? 'paid_test',
      isDemo: Boolean(b.isDemo),
      passSignature: b.passSignature,
      redeemedAt: b.redeemedAt,
      cancelledAt: b.cancelledAt,
    });
  });

  app.post('/api/bookings/redeem/:bookingId', qrRateLimit, async (req: Request, res: Response) => {
    const code = isPlainObject(req.body) && typeof req.body.code === 'string' ? req.body.code : '';
    const result = securityService.redeemTicket(String(req.params.bookingId || ''), code);
    if (!result.ok || !result.booking) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await securityService.flushToStorage();
    res.json({
      ok: true,
      redeemed: true,
      bookingId: result.booking.bookingId,
      paymentStatus: result.booking.paymentStatus,
      redeemedAt: result.booking.redeemedAt,
      seatIds: result.booking.seats.map((s) => s.id),
    });
  });

  // Sanitized API error handler
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({ ok: false, error: 'Request payload too large.' });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ ok: false, error: 'Malformed JSON body.' });
      return;
    }
    res.status(500).json({ ok: false, error: 'Internal server error.' });
  });

  return { app, listingService, securityService };
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';
  const { app } = createMeridianApp();
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          maxAge: '7d',
          setHeaders(res, filePath) {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian server running on http://localhost:${PORT}`);
  });
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  void startServer();
}
