import type { Express, NextFunction, Request, Response } from 'express';
import { resolvePublicOrigin, type TicketEmailService } from '../emailService.ts';
import { getRequestClientIp } from '../rateLimit.ts';
import type { BookingSecurityService } from '../security.ts';
import {
  prefersHtmlResponse,
  renderTicketVerifyErrorHtml,
  renderTicketVerifyHtml,
} from '../ticketHtml.ts';

interface CustomerAuthedRequest extends Request {
  customerSession?: { phoneHash: string; maskedPhone: string };
}

type RateLimitMw = (req: Request, res: Response, next: NextFunction) => void;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/** Register customer OTP, seat lock, Razorpay checkout, and QR ticket verification routes. */
export function registerBookingRoutes(params: {
  app: Express;
  securityService: BookingSecurityService;
  ticketEmailService: TicketEmailService;
  otpRateLimit: RateLimitMw;
  bookingRateLimit: RateLimitMw;
  qrRateLimit: RateLimitMw;
  broadcastSlotBookedSeats: (eventId: string, venueId: string, showtime: string) => void;
}): void {
  const {
    app,
    securityService,
    ticketEmailService,
    otpRateLimit,
    bookingRateLimit,
    qrRateLimit,
    broadcastSlotBookedSeats,
  } = params;

  function emitSlotUpdate(slotKey?: string): void {
    if (!slotKey) return;
    const [evId, venId, st] = slotKey.split('::');
    if (evId && venId && st) broadcastSlotBookedSeats(evId, venId, st);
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
      emitSlotUpdate(result.slotKey);
      res.json({ ok: true, booking: result.booking });
    }
  );

  app.post(
    '/api/bookings/:bookingId/email',
    bookingRateLimit,
    requireCustomerAuth,
    async (req: CustomerAuthedRequest, res: Response) => {
      const bookingId = String(req.params.bookingId || '');
      const check = securityService.getBookingForEmailResend(
        bookingId,
        req.customerSession!.phoneHash
      );
      if (!check.ok || !check.booking) {
        res.status(check.status).json({ ok: false, error: check.error });
        return;
      }

      const delivery = await ticketEmailService.sendBookingTicket(
        check.booking,
        resolvePublicOrigin(req)
      );
      const updated =
        securityService.setBookingEmailDelivery(check.booking.bookingId, delivery) ??
        check.booking;
      await securityService.flushToStorage();

      if (delivery.status === 'sent') {
        res.status(200).json({ ok: true, emailDelivery: delivery, booking: updated });
        return;
      }
      if (delivery.status === 'not_configured') {
        res.status(503).json({
          ok: false,
          emailDelivery: delivery,
          booking: updated,
          error: delivery.error,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        emailDelivery: delivery,
        booking: updated,
        error: delivery.error ?? 'Failed to deliver e-ticket email.',
      });
    }
  );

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
    emitSlotUpdate(result.slotKey);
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
    emitSlotUpdate(result.slotKey);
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
    emitSlotUpdate(result.slotKey);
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
        body.paymentMethod === 'wallet' ||
        body.paymentMethod === 'emi' ||
        body.paymentMethod === 'paylater' ||
        body.paymentMethod === 'razorpay'
          ? body.paymentMethod
          : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    if (result.booking && !result.idempotentReplay) {
      const delivery = await ticketEmailService.sendBookingTicket(
        result.booking,
        resolvePublicOrigin(req)
      );
      securityService.setBookingEmailDelivery(result.booking.bookingId, delivery);
    }
    await securityService.flushToStorage();
    emitSlotUpdate(result.slotKey);
    res.status(result.status).json({
      ok: true,
      booking: result.booking,
      ...(result.idempotentReplay ? { idempotentReplay: true } : {}),
    });
  });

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
      res.status(200).type('html').send(renderTicketVerifyHtml(b, Boolean(result.validForEntry), code));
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
}
