import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request } from 'express';
import { EVENTS } from '../src/data/events.ts';
import { calculatePricing, generateVenueSeats, type ConfirmedBooking } from '../src/utils/bookingLogic.ts';
import { getRequestClientIp, SlidingWindowRateLimiter } from './rateLimit.ts';
import {
  prefersHtmlResponse,
  renderTicketVerifyErrorHtml,
  renderTicketVerifyHtml,
} from './ticketHtml.ts';

test('SlidingWindowRateLimiter enforces request ceilings, retryAfterSeconds, and window expiry', () => {
  const limiter = new SlidingWindowRateLimiter();
  const baseNow = 1_700_000_000_000;

  const r1 = limiter.check('otp:10.0.0.1', 60_000, 2, baseNow);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = limiter.check('otp:10.0.0.1', 60_000, 2, baseNow + 10_000);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = limiter.check('otp:10.0.0.1', 60_000, 2, baseNow + 20_000);
  assert.equal(r3.allowed, false);
  assert.equal(r3.remaining, 0);
  assert.equal(r3.retryAfterSeconds, 40);

  // Separate client key remains independent
  const other = limiter.check('otp:10.0.0.2', 60_000, 2, baseNow + 20_000);
  assert.equal(other.allowed, true);

  // Original window expires after 60s
  const recovered = limiter.check('otp:10.0.0.1', 60_000, 2, baseNow + 60_500);
  assert.equal(recovered.allowed, true);
});

test('SlidingWindowRateLimiter sweeps stale buckets when map exceeds 2000 entries', () => {
  const limiter = new SlidingWindowRateLimiter();
  const t0 = 1_700_000_000_000;
  for (let i = 0; i < 2005; i++) {
    limiter.check(`bulk:${i}`, 1_000, 5, t0);
  }
  const fresh = limiter.check('bulk:final', 1_000, 5, t0 + 5_000);
  assert.equal(fresh.allowed, true);
  assert.equal(fresh.remaining, 4);
});

test('getRequestClientIp uses Express req.ip or socket remoteAddress and ignores raw X-Forwarded-For spoofing', () => {
  const spoofedReq = {
    ip: '198.51.100.42',
    headers: { 'x-forwarded-for': '203.0.113.99' },
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as Request;
  assert.equal(getRequestClientIp(spoofedReq), '198.51.100.42');

  const fallbackReq = {
    ip: '',
    socket: { remoteAddress: '10.0.0.7' },
  } as unknown as Request;
  assert.equal(getRequestClientIp(fallbackReq), '10.0.0.7');
});

test('prefersHtmlResponse respects browser vs API JSON Accept negotiation', () => {
  assert.equal(prefersHtmlResponse('text/html,application/xhtml+xml'), true);
  assert.equal(prefersHtmlResponse('application/json'), false);
  assert.equal(prefersHtmlResponse('application/json, text/html'), false);
  assert.equal(prefersHtmlResponse(undefined), false);
});

test('renderTicketVerifyHtml escapes XSS payloads and renders status variants cleanly', () => {
  const ev = EVENTS[0];
  const venue = ev.venues[0];
  const seats = generateVenueSeats(ev.venueType, `${ev.id}::${venue.id}`, new Set(), venue.tierPrices)
    .filter((s) => s.status === 'available')
    .slice(0, 2);

  const sampleBooking: ConfirmedBooking = {
    bookingId: 'MRD-XSS<1>',
    eventId: ev.id,
    eventTitle: '<script>alert(1)</script>Eetha',
    eventDateLabel: 'Dec 2026',
    venueId: venue.id,
    venueName: 'PVR <img src=x onerror=alert(1)>',
    venueType: ev.venueType,
    showtime: '7:30 PM',
    seats,
    pricing: calculatePricing(seats),
    verifiedPhoneMasked: '+91 •••••4321',
    passSignature: 'SIG1234',
    paymentStatus: 'paid_test',
    createdAt: '06:00 PM',
  };

  const validHtml = renderTicketVerifyHtml(sampleBooking, true, 'TESTCODE');
  assert.ok(!validHtml.includes('<script>alert(1)</script>'));
  assert.ok(!validHtml.includes('<img src=x'));
  assert.ok(validHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;Eetha'));
  assert.ok(validHtml.includes('Valid E-Ticket'));

  const redeemedHtml = renderTicketVerifyHtml(
    { ...sampleBooking, paymentStatus: 'redeemed' },
    false
  );
  assert.ok(redeemedHtml.includes('Already Redeemed'));

  const cancelledHtml = renderTicketVerifyHtml(
    { ...sampleBooking, paymentStatus: 'cancelled' },
    false
  );
  assert.ok(cancelledHtml.includes('Cancelled'));

  const demoHtml = renderTicketVerifyHtml(
    { ...sampleBooking, isDemo: true, paymentStatus: 'demo' },
    true
  );
  assert.ok(demoHtml.includes('Demo Pass'));

  const errHtml = renderTicketVerifyErrorHtml(403, 'Bad <script>token</script>');
  assert.ok(!errHtml.includes('<script>token</script>'));
  assert.ok(errHtml.includes('&lt;script&gt;token&lt;/script&gt;'));
});
