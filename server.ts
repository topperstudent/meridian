import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BookingSecurityService } from './server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
const securityService = new BookingSecurityService();

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Top-level HTTP Security Headers (preserving iframe preview compatibility)
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(express.json({ limit: '32kb' }));

function getClientKey(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'local';
}

// 1. Health & slot seat sync endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'meridian-booking-api' });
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

// 2. OTP Challenge Dispatch (CSPRNG + HMAC + Rate Limited)
app.post('/api/otp/send', (req: Request, res: Response) => {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const result = securityService.sendOtp(phone, getClientKey(req));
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

// 3. OTP Verification (Timing-Safe HMAC + Brute-Force Lockout + Single-Use Consumption)
app.post('/api/otp/verify', (req: Request, res: Response) => {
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
    maskedPhone: result.maskedPhone,
    expiresInSeconds: result.expiresInSeconds,
  });
});

// 4. Authoritative Booking Confirmation (Signed Token Required + Server Pricing + Atomic Seat Lock)
app.post('/api/bookings/confirm', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const result = securityService.confirmBooking({
    verificationToken: typeof body.verificationToken === 'string' ? body.verificationToken : '',
    eventId: typeof body.eventId === 'string' ? body.eventId : '',
    venueId: typeof body.venueId === 'string' ? body.venueId : '',
    showtime: typeof body.showtime === 'string' ? body.showtime : '',
    seatIds: Array.isArray(body.seatIds) ? body.seatIds : [],
    paymentMethod: body.paymentMethod,
  });

  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }

  res.status(201).json({ ok: true, booking: result.booking });
});

// 5. Cryptographic E-Ticket Verification Lookup
app.get('/api/bookings/verify/:bookingId', (req: Request, res: Response) => {
  const booking = securityService.getBookingPass(String(req.params.bookingId || ''));
  if (!booking) {
    res.status(404).json({ ok: false, error: 'Ticket pass not found.' });
    return;
  }
  res.json({
    ok: true,
    verified: true,
    bookingId: booking.bookingId,
    eventTitle: booking.eventTitle,
    venueName: booking.venueName,
    showtime: booking.showtime,
    seatIds: booking.seats.map((s) => s.id),
    verifiedPhoneMasked: booking.verifiedPhoneMasked,
    passSignature: booking.passSignature,
  });
});

// Sanitized API error handler (never leaks stack traces)
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ ok: false, error: 'Request payload too large.' });
    return;
  }
  if (err instanceof SyntaxError) {
    res.status(400).json({ ok: false, error: 'Malformed JSON body.' });
    return;
  }
  res.status(500).json({ ok: false, error: 'Internal verification error.' });
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian server running on http://localhost:${PORT}`);
  });
}

startServer();
