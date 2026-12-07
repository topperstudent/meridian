import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  resolvePublicOrigin,
  TicketEmailService,
  type CustomTicketEmailSender,
} from './server/emailService.ts';
import { PartnerListingService } from './server/listings.ts';
import { createRateLimitMiddleware, SlidingWindowRateLimiter } from './server/rateLimit.ts';
import { registerBookingRoutes } from './server/routes/bookingRoutes.ts';
import { registerPartnerRoutes } from './server/routes/partnerRoutes.ts';
import { BookingSecurityService, type RazorpayOrderFetcher } from './server/security.ts';
import { createDurableStorageFromEnv, type DurableStorageAdapter } from './server/storage.ts';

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
  emailSender?: CustomTicketEmailSender;
  disableSweepInterval?: boolean;
}

function isAllowedOrigin(originHeader: string, hostHeader: string | undefined): boolean {
  try {
    const parsed = new URL(originHeader);
    if (hostHeader && parsed.host === hostHeader) return true;

    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === 'aistudio.google.com') {
      return true;
    }

    const vercelHosts = [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().toLowerCase());
    if (vercelHosts.includes(parsed.host.toLowerCase())) return true;

    const configuredOrigins = (process.env.FRONTEND_ORIGIN || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return configuredOrigins.includes(originHeader);
  } catch {
    return false;
  }
}

/** Build the Meridian Express application with security middleware, SSE streams, and API routes. */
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

  const ticketEmailService = new TicketEmailService({
    emailSender: options.emailSender,
    nowFn: options.nowFn,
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
      if (result.handled && result.booking && !result.idempotentReplay) {
        const delivery = await ticketEmailService.sendBookingTicket(
          result.booking,
          resolvePublicOrigin(req)
        );
        securityService.setBookingEmailDelivery(result.booking.bookingId, delivery);
      }
      if (result.handled) await securityService.flushToStorage();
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
    let mySeatIds: string[] = [];
    if (typeof req.headers.authorization === 'string' && req.headers.authorization.length > 0) {
      const check = securityService.verifyCustomerAuthHeader(req.headers.authorization);
      if (check.valid && check.phoneHash) {
        mySeatIds = securityService.getCustomerSlotBookedSeatIds(
          String(eventId),
          String(venueId),
          showtime,
          check.phoneHash
        );
      }
    }
    res.json({ ok: true, seatIds, mySeatIds });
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
        if (set.size === 0) slotStreamClients.delete(slotKey);
      }
    });
  });

  registerPartnerRoutes({ app, listingService, securityService, authRateLimit });
  registerBookingRoutes({
    app,
    securityService,
    ticketEmailService,
    otpRateLimit,
    bookingRateLimit,
    qrRateLimit,
    broadcastSlotBookedSeats,
  });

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

  return { app, listingService, securityService, ticketEmailService };
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';
  const { app } = createMeridianApp();
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    if (!enableHmr) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: enableHmr ? undefined : false,
        hmr: enableHmr ? { server: httpServer } : false,
        watch: enableHmr ? {} : null,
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
