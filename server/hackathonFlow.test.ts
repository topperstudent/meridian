import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import QRCode from 'qrcode';
import { createMeridianApp } from '../server.ts';
import type { CustomTicketEmailSender, EmailedTicketPayload } from './emailService.ts';
import { EVENTS } from '../src/data/events.ts';
import { generateVenueSeats } from '../src/utils/bookingLogic.ts';

const TEST_HMAC_SECRET = 'synthetic-test-hmac-secret-minimum-32-chars';
const TEST_RZP_SECRET = 'synthetic-razorpay-test-secret-for-unit-tests';
const TEST_WEBHOOK_SECRET = 'synthetic-razorpay-webhook-secret-for-tests';

function pickAvailableSeats(eventIndex = 0, count = 2): {
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  seatPrices: number[];
} {
  const ev = EVENTS[eventIndex];
  const venue = ev.venues[0];
  const showtime = venue.showtimes[0];
  const slotKey = `${ev.id}::${venue.id}::${showtime}`;
  const seats = generateVenueSeats(
    ev.venueType,
    slotKey,
    new Set(),
    venue.tierPrices,
    venue.seatCount
  ).filter((s) => s.status === 'available');
  const chosen = seats.slice(0, count);
  return {
    eventId: ev.id,
    venueId: venue.id,
    showtime,
    seatIds: chosen.map((s) => s.id),
    seatPrices: chosen.map((s) => s.price),
  };
}

async function startTestServer(overrides?: {
  nowFn?: () => number;
  seatLockTtlMs?: number;
  razorpayKeySecret?: string;
  webhookSecret?: string;
  emailSender?: CustomTicketEmailSender;
}) {
  let orderCounter = 0;
  const { app, listingService, securityService } = createMeridianApp({
    dataDir: '',
    hmacSecret: TEST_HMAC_SECRET,
    disableSweepInterval: true,
    nowFn: overrides?.nowFn,
    seatLockTtlMs: overrides?.seatLockTtlMs,
    getEnvAdminPasscode: () => 'synthetic-admin-pass',
    getRazorpayKeyId: () => 'rzp_test_U3y7w81yEE3egg',
    getRazorpayKeySecret: () => overrides?.razorpayKeySecret ?? TEST_RZP_SECRET,
    getRazorpayWebhookSecret: () => overrides?.webhookSecret ?? TEST_WEBHOOK_SECRET,
    emailSender: overrides?.emailSender,
    razorpayFetch: async () => {
      orderCounter += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: `order_test_${orderCounter}` }),
      };
    },
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    listingService,
    securityService,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function signRazorpayPayment(orderId: string, paymentId: string, secret = TEST_RZP_SECRET): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

test('Scenarios 1, 7, 10, 11, 12, 15, 18: End-to-end Razorpay order, HMAC verification, idempotency, amount tamper, webhook & QR redemption', async () => {
  const srv = await startTestServer();
  try {
    const slot = pickAvailableSeats(0, 2);

    // Scenario 1 & 7: Create Razorpay order -> backend computes authoritative pricing
    const orderRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: slot.eventId,
        venueId: slot.venueId,
        showtime: slot.showtime,
        seatIds: slot.seatIds,
        customerName: 'Ananya Verma',
        phone: '9876543210',
        email: 'ananya@example.com',
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderData = (await orderRes.json()) as {
      ok: boolean;
      mode: string;
      orderId: string;
      lockId: string;
      amountPaise: number;
      pricing: { subtotal: number; bookingFee: number; total: number };
    };
    assert.equal(orderData.ok, true);
    assert.equal(orderData.mode, 'razorpay_test');
    assert.ok(orderData.orderId.startsWith('order_test_'));

    const expectedSubtotal = slot.seatPrices.reduce((a, b) => a + b, 0);
    const expectedTotal = expectedSubtotal + Math.round(expectedSubtotal * 0.1);
    assert.equal(orderData.pricing.total, expectedTotal);
    assert.equal(orderData.amountPaise, expectedTotal * 100);

    const paymentId = 'pay_test_valid_001';
    const validSig = signRazorpayPayment(orderData.orderId, paymentId);

    // Scenario 10: Invalid / tampered signature must fail with 401 and NOT confirm booking
    const badSigRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: orderData.lockId,
        razorpayOrderId: orderData.orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: '0'.repeat(64),
        clientAmountPaise: orderData.amountPaise,
      }),
    });
    assert.equal(badSigRes.status, 401);

    // Scenario 12: Tampered frontend amount must fail with 400
    const badAmtRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: orderData.lockId,
        razorpayOrderId: orderData.orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        clientAmountPaise: 100, // tampered ₹1
      }),
    });
    assert.equal(badAmtRes.status, 400);

    // Scenario 1 & 7: Valid signature confirms PAID (TEST MODE) ticket + QR code token
    const verifyRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: orderData.lockId,
        razorpayOrderId: orderData.orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        clientAmountPaise: orderData.amountPaise,
        paymentMethod: 'razorpay',
      }),
    });
    assert.equal(verifyRes.status, 201);
    const verifyJson = (await verifyRes.json()) as {
      ok: boolean;
      booking: {
        bookingId: string;
        paymentStatus: string;
        qrVerificationToken: string;
        razorpayOrderId: string;
        razorpayPaymentId: string;
      };
    };
    assert.equal(verifyJson.booking.paymentStatus, 'paid_test');
    assert.match(verifyJson.booking.bookingId, /^MRD-[A-Z2-9]{6}$/);
    assert.ok(verifyJson.booking.qrVerificationToken.length >= 16);

    // Verify genuine QR library produces scannable SVG/DataURL containing opaque verification link (zero PII)
    const qrPayload = `/api/bookings/verify/${verifyJson.booking.bookingId}?code=${verifyJson.booking.qrVerificationToken}`;
    const qrDataUrl = await QRCode.toDataURL(qrPayload);
    assert.ok(qrDataUrl.startsWith('data:image/png;base64,'));
    assert.ok(!qrPayload.includes('ananya@example.com'));
    assert.ok(!qrPayload.includes('9876543210'));

    // Scenario 11: Duplicate payment callback replay returns same booking idempotently without double booking
    const replayRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: orderData.lockId,
        razorpayOrderId: orderData.orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        clientAmountPaise: orderData.amountPaise,
      }),
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as {
      idempotentReplay?: boolean;
      booking: { bookingId: string };
    };
    assert.equal(replayJson.idempotentReplay, true);
    assert.equal(replayJson.booking.bookingId, verifyJson.booking.bookingId);

    // Scenario 15: QR verification & single-use redemption
    const qrWrongRes = await fetch(
      `${srv.baseUrl}/api/bookings/verify/${verifyJson.booking.bookingId}?code=WRONGCODE`
    );
    assert.equal(qrWrongRes.status, 403);

    const qrValidRes = await fetch(
      `${srv.baseUrl}/api/bookings/verify/${verifyJson.booking.bookingId}?code=${verifyJson.booking.qrVerificationToken}`
    );
    assert.equal(qrValidRes.status, 200);
    const qrValidJson = (await qrValidRes.json()) as { verified: boolean };
    assert.equal(qrValidJson.verified, true);

    const redeemOnce = await fetch(
      `${srv.baseUrl}/api/bookings/redeem/${verifyJson.booking.bookingId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: verifyJson.booking.qrVerificationToken }),
      }
    );
    assert.equal(redeemOnce.status, 200);

    const redeemTwice = await fetch(
      `${srv.baseUrl}/api/bookings/redeem/${verifyJson.booking.bookingId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: verifyJson.booking.qrVerificationToken }),
      }
    );
    assert.equal(redeemTwice.status, 409);

    // Scenario 18: Razorpay webhook rejects invalid signature (401) and handles payment.captured idempotently
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: orderData.orderId,
            amount: orderData.amountPaise,
          },
        },
      },
    });
    const badWebhook = await fetch(`${srv.baseUrl}/api/payments/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': '0'.repeat(64),
      },
      body: webhookBody,
    });
    assert.equal(badWebhook.status, 401);

    const goodSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(webhookBody)
      .digest('hex');
    const goodWebhook = await fetch(`${srv.baseUrl}/api/payments/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': goodSig,
      },
      body: webhookBody,
    });
    assert.equal(goodWebhook.status, 200);
    const webhookJson = (await goodWebhook.json()) as { ok: boolean; handled: boolean };
    assert.equal(webhookJson.ok, true);
    assert.equal(webhookJson.handled, true);
  } finally {
    await srv.close();
  }
});

test('Scenarios 2, 3, 4, 5, 6, 8, 9, 14: Input validation, seat lock conflict, failure/cancel release, and TTL expiry', async () => {
  let fakeNow = 1_750_000_000_000;
  const srv = await startTestServer({ nowFn: () => fakeNow, seatLockTtlMs: 30_000 });
  try {
    const slot = pickAvailableSeats(1, 1);

    // Scenario 2: Missing customer name
    const missingName = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: '',
        phone: '9876543210',
        email: 'user@example.com',
      }),
    });
    assert.equal(missingName.status, 400);

    // Scenario 3: Invalid Indian mobile number (starts with 4, too short)
    const badPhone = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Rohan Mehta',
        phone: '4123456789',
        email: 'rohan@example.com',
      }),
    });
    assert.equal(badPhone.status, 400);

    // Scenario 4: Invalid email address
    const badEmail = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Rohan Mehta',
        phone: '9876543210',
        email: 'rohan@@invalid',
      }),
    });
    assert.equal(badEmail.status, 400);

    // Scenario 5: Non-existent seat ID & exceeding max seat limit (>10)
    const fakeSeat = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: slot.eventId,
        venueId: slot.venueId,
        showtime: slot.showtime,
        seatIds: ['Z999'],
        customerName: 'Rohan Mehta',
        phone: '9876543210',
        email: 'rohan@example.com',
      }),
    });
    assert.equal(fakeSeat.status, 400);

    const tooManySeats = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: slot.eventId,
        venueId: slot.venueId,
        showtime: slot.showtime,
        seatIds: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11'],
        customerName: 'Rohan Mehta',
        phone: '9876543210',
        email: 'rohan@example.com',
      }),
    });
    assert.equal(tooManySeats.status, 400);

    // Scenario 6: Lock seat for Customer A -> Customer B gets 409 Conflict
    const lockA = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Customer One',
        phone: '9876543210',
        email: 'one@example.com',
      }),
    });
    assert.equal(lockA.status, 201);
    const lockAJson = (await lockA.json()) as { lockId: string; orderId: string };

    const lockB = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Customer Two',
        phone: '9820012345',
        email: 'two@example.com',
      }),
    });
    assert.equal(lockB.status, 409);

    // Scenario 8: Payment failure webhook releases lock & makes seat bookable again
    const failBody = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_fail_1', order_id: lockAJson.orderId } } },
    });
    const failSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(failBody)
      .digest('hex');
    const failRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': failSig },
      body: failBody,
    });
    assert.equal(failRes.status, 200);

    // Seat is now free for Customer B!
    const lockB2 = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Customer Two',
        phone: '9820012345',
        email: 'two@example.com',
      }),
    });
    assert.equal(lockB2.status, 201);
    const lockB2Json = (await lockB2.json()) as { lockId: string };

    // Scenario 9: Customer cancels checkout -> explicit /release frees seat immediately
    const relRes = await fetch(`${srv.baseUrl}/api/bookings/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lockId: lockB2Json.lockId }),
    });
    assert.equal(relRes.status, 200);

    // Scenario 14: Lock expiry TTL automatically releases seats & blocks expired verification
    const orderExp = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Expiry Tester',
        phone: '9876543210',
        email: 'exp@example.com',
      }),
    });
    assert.equal(orderExp.status, 201);
    const expJson = (await orderExp.json()) as { lockId: string; orderId: string; amountPaise: number };

    fakeNow += 45_000; // advance past 30s TTL

    const expiredVerify = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: expJson.lockId,
        razorpayOrderId: expJson.orderId,
        razorpayPaymentId: 'pay_after_expiry',
        razorpaySignature: signRazorpayPayment(expJson.orderId, 'pay_after_expiry'),
        clientAmountPaise: expJson.amountPaise,
      }),
    });
    assert.equal(expiredVerify.status, 410);

    // Seat can be booked cleanly after TTL expired
    const reacquire = await fetch(`${srv.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Fresh User',
        phone: '9876543210',
        email: 'fresh@example.com',
      }),
    });
    assert.equal(reacquire.status, 201);
  } finally {
    await srv.close();
  }
});

test('Scenarios 13, 16, 19, 20: Auth/IDOR, OTP sign-in & ticket cancellation, rate limiting, and catalog/SSRF validation', async () => {
  const srv = await startTestServer();
  try {
    // Scenario 13: Unauthorized access to Partner listings & customer bookings
    const unauthPartner = await fetch(`${srv.baseUrl}/api/partner/listings`);
    assert.equal(unauthPartner.status, 401);

    const unauthCustomer = await fetch(`${srv.baseUrl}/api/customer/bookings`);
    assert.equal(unauthCustomer.status, 401);

    // Scenario 20: Public catalog & SSRF safe poster URL checks
    const catalogRes = await fetch(`${srv.baseUrl}/api/catalog`);
    assert.equal(catalogRes.status, 200);
    const catalogJson = (await catalogRes.json()) as { ok: boolean; events: unknown[] };
    assert.equal(catalogJson.ok, true);
    assert.ok(catalogJson.events.length >= 4);

    // Register partner to test SSRF posterUrl guard
    const regPartner = await fetch(`${srv.baseUrl}/api/partner/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organizationName: 'Safe Cinema Guild',
        email: 'safe@cinema.in',
        password: 'StrongPassword99',
      }),
    });
    assert.equal(regPartner.status, 201);
    const partnerAuth = (await regPartner.json()) as { token: string };

    const ssrfAttempt = await fetch(`${srv.baseUrl}/api/partner/listings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${partnerAuth.token}`,
      },
      body: JSON.stringify({
        mode: 'new_event',
        category: 'Movies',
        title: 'SSRF Test Show',
        venueName: 'Test Hall',
        areaId: 'mumbai-bandra',
        distanceKm: 1.5,
        hallOrGround: 'Hall 1',
        features: 'Dolby',
        vibe: 'crimson',
        showtimes: ['19:00'],
        tierPrices: { front: 300, mid: 500, vip: 800 },
        posterUrl: 'http://169.254.169.254/latest/meta-data/',
      }),
    });
    assert.equal(ssrfAttempt.status, 400);

    // Scenario 19: Mobile sign-in (screen OTP) -> book -> list -> cross-user cancel blocked -> owner cancel releases seats
    const otpA = await fetch(`${srv.baseUrl}/api/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9876500001' }),
    });
    assert.equal(otpA.status, 200);
    const otpAJson = (await otpA.json()) as { challengeId: string; sandboxPreviewOtp: string };
    assert.match(otpAJson.sandboxPreviewOtp, /^\d{6}$/);

    const verA = await fetch(`${srv.baseUrl}/api/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: otpAJson.challengeId,
        phone: '9876500001',
        otp: otpAJson.sandboxPreviewOtp,
      }),
    });
    assert.equal(verA.status, 200);
    const verAJson = (await verA.json()) as { customerSessionToken: string };
    assert.ok(verAJson.customerSessionToken);

    // Complete Razorpay booking under User A's mobile number
    const slot = pickAvailableSeats(2, 1);
    const ordA = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'User One',
        phone: '9876500001',
        email: 'one@example.com',
      }),
    });
    const ordAJson = (await ordA.json()) as { lockId: string; orderId: string; amountPaise: number };
    const payA = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: ordAJson.lockId,
        razorpayOrderId: ordAJson.orderId,
        razorpayPaymentId: 'pay_user_a_01',
        razorpaySignature: signRazorpayPayment(ordAJson.orderId, 'pay_user_a_01'),
        clientAmountPaise: ordAJson.amountPaise,
      }),
    });
    assert.equal(payA.status, 201);
    const payAJson = (await payA.json()) as { booking: { bookingId: string } };

    // User A sees booking in /api/customer/bookings
    const listA = await fetch(`${srv.baseUrl}/api/customer/bookings`, {
      headers: { Authorization: `Bearer ${verAJson.customerSessionToken}` },
    });
    assert.equal(listA.status, 200);
    const listAJson = (await listA.json()) as { bookings: Array<{ bookingId: string }> };
    assert.ok(listAJson.bookings.some((b) => b.bookingId === payAJson.booking.bookingId));

    // Sign in User B and attempt IDOR cancel on User A's booking -> 403 Forbidden
    const otpB = await fetch(`${srv.baseUrl}/api/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9876500002' }),
    });
    const otpBJson = (await otpB.json()) as { challengeId: string; sandboxPreviewOtp: string };
    const verB = await fetch(`${srv.baseUrl}/api/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: otpBJson.challengeId,
        phone: '9876500002',
        otp: otpBJson.sandboxPreviewOtp,
      }),
    });
    const verBJson = (await verB.json()) as { customerSessionToken: string };

    // User A sees booked seat in mySeatIds (Orange), while User B and anonymous callers see it in seatIds only (Red)
    const slotBookedUrl = `${srv.baseUrl}/api/slots/${encodeURIComponent(slot.eventId)}/${encodeURIComponent(
      slot.venueId
    )}/booked?showtime=${encodeURIComponent(slot.showtime)}`;

    const slotBookedAnon = await fetch(slotBookedUrl);
    assert.equal(slotBookedAnon.status, 200);
    const anonJson = (await slotBookedAnon.json()) as { seatIds: string[]; mySeatIds: string[] };
    assert.equal(anonJson.seatIds.includes(slot.seatIds[0]), true);
    assert.deepEqual(anonJson.mySeatIds, []);

    const slotBookedUserA = await fetch(slotBookedUrl, {
      headers: { Authorization: `Bearer ${verAJson.customerSessionToken}` },
    });
    assert.equal(slotBookedUserA.status, 200);
    const userABookedJson = (await slotBookedUserA.json()) as {
      seatIds: string[];
      mySeatIds: string[];
    };
    assert.equal(userABookedJson.seatIds.includes(slot.seatIds[0]), true);
    assert.equal(userABookedJson.mySeatIds.includes(slot.seatIds[0]), true);

    const slotBookedUserB = await fetch(slotBookedUrl, {
      headers: { Authorization: `Bearer ${verBJson.customerSessionToken}` },
    });
    assert.equal(slotBookedUserB.status, 200);
    const userBBookedJson = (await slotBookedUserB.json()) as {
      seatIds: string[];
      mySeatIds: string[];
    };
    assert.equal(userBBookedJson.seatIds.includes(slot.seatIds[0]), true);
    assert.deepEqual(userBBookedJson.mySeatIds, []);

    const idorCancel = await fetch(
      `${srv.baseUrl}/api/bookings/${payAJson.booking.bookingId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${verBJson.customerSessionToken}` },
      }
    );
    assert.equal(idorCancel.status, 403);

    // Owner User A cancels -> 200 Cancelled + seat released from bookedSeatsBySlot & mySeatIds
    const ownerCancel = await fetch(
      `${srv.baseUrl}/api/bookings/${payAJson.booking.bookingId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${verAJson.customerSessionToken}` },
      }
    );
    assert.equal(ownerCancel.status, 200);
    const cancelJson = (await ownerCancel.json()) as { booking: { paymentStatus: string } };
    assert.equal(cancelJson.booking.paymentStatus, 'cancelled');

    const slotBookedAfter = await fetch(slotBookedUrl, {
      headers: { Authorization: `Bearer ${verAJson.customerSessionToken}` },
    });
    const bookedJson = (await slotBookedAfter.json()) as { seatIds: string[]; mySeatIds: string[] };
    assert.equal(bookedJson.seatIds.includes(slot.seatIds[0]), false);
    assert.equal(bookedJson.mySeatIds.includes(slot.seatIds[0]), false);

    // Scenario 16: Auth endpoint rate limiter trips 429 after 15 attempts
    let gotRateLimited = false;
    for (let i = 0; i < 18; i++) {
      const r = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'wrong' }),
      });
      if (r.status === 429) {
        gotRateLimited = true;
        break;
      }
    }
    assert.equal(gotRateLimited, true);
  } finally {
    await srv.close();
  }
});

test('Security hardening: Strict CORS allowlist, disabled payment-bypass routes, QR zero-PII, X-Forwarded-For rate limit immunity, lock mismatch & concurrent race', async () => {
  const srv = await startTestServer();
  try {
    // 1. CORS blocks untrusted third-party .vercel.app / .run.app origins and allows local origin
    const blockedVercel = await fetch(`${srv.baseUrl}/api/catalog`, {
      headers: { Origin: 'https://evil-attacker.vercel.app' },
    });
    assert.equal(blockedVercel.status, 403);

    const blockedRunApp = await fetch(`${srv.baseUrl}/api/catalog`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://phishing-site.run.app' },
    });
    assert.equal(blockedRunApp.status, 403);

    const allowedLocal = await fetch(`${srv.baseUrl}/api/catalog`, {
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(allowedLocal.status, 200);
    assert.equal(allowedLocal.headers.get('access-control-allow-origin'), 'http://localhost:3000');

    // 2. Payment-bypass routes /api/bookings/direct & /api/bookings/confirm return 403 and do NOT reserve seats
    const slot = pickAvailableSeats(0, 2);
    const bypassDirect = await fetch(`${srv.baseUrl}/api/bookings/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Bypass Attacker',
        phone: '9876543210',
        email: 'attacker@example.com',
      }),
    });
    assert.equal(bypassDirect.status, 403);

    const bypassConfirm = await fetch(`${srv.baseUrl}/api/bookings/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: 'Bypass Attacker',
        phone: '9876543210',
        email: 'attacker@example.com',
      }),
    });
    assert.equal(bypassConfirm.status, 403);

    // Seats from rejected bypass attempts must remain completely unbooked
    const bookedCheck = await fetch(
      `${srv.baseUrl}/api/slots/${encodeURIComponent(slot.eventId)}/${encodeURIComponent(
        slot.venueId
      )}/booked?showtime=${encodeURIComponent(slot.showtime)}`
    );
    const bookedAfterBypass = (await bookedCheck.json()) as { seatIds: string[] };
    assert.equal(bookedAfterBypass.seatIds.includes(slot.seatIds[0]), false);

    // 3. Concurrent seat-lock race: strictly 1 winner (201) and 1 conflict (409)
    const [raceA, raceB] = await Promise.all([
      fetch(`${srv.baseUrl}/api/bookings/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...slot,
          seatIds: [slot.seatIds[0]],
          customerName: 'Racer A',
          phone: '9876543210',
          email: 'a@example.com',
        }),
      }),
      fetch(`${srv.baseUrl}/api/bookings/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...slot,
          seatIds: [slot.seatIds[0]],
          customerName: 'Racer B',
          phone: '9820012345',
          email: 'b@example.com',
        }),
      }),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(raceStatuses, [201, 409]);

    const winnerBody = (await (raceA.status === 201 ? raceA : raceB).json()) as { lockId: string };

    // 4. Mismatched lockId targeting different venue/showtime is rejected with 400
    const otherSlot = pickAvailableSeats(1, 1);
    const mismatchedOrder = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: winnerBody.lockId,
        eventId: otherSlot.eventId,
        venueId: otherSlot.venueId,
        showtime: otherSlot.showtime,
        seatIds: [slot.seatIds[0]],
        customerName: 'Racer A',
        phone: '9876543210',
        email: 'a@example.com',
      }),
    });
    assert.equal(mismatchedOrder.status, 400);

    // Complete order & verify payment cleanly for QR PII test
    const validOrderRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: winnerBody.lockId,
        eventId: slot.eventId,
        venueId: slot.venueId,
        showtime: slot.showtime,
        seatIds: [slot.seatIds[0]],
        customerName: 'Secret Holder Name',
        phone: '9876543210',
        email: 'secret@example.com',
      }),
    });
    assert.equal(validOrderRes.status, 201);
    const validOrderJson = (await validOrderRes.json()) as {
      orderId: string;
      amountPaise: number;
    };

    const verifyPayRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: winnerBody.lockId,
        razorpayOrderId: validOrderJson.orderId,
        razorpayPaymentId: 'pay_sec_check_01',
        razorpaySignature: signRazorpayPayment(validOrderJson.orderId, 'pay_sec_check_01'),
        clientAmountPaise: validOrderJson.amountPaise,
      }),
    });
    assert.equal(verifyPayRes.status, 201);
    const verifyPayJson = (await verifyPayRes.json()) as {
      booking: {
        bookingId: string;
        qrVerificationToken: string;
        eventDateLabel?: string;
      };
    };
    assert.ok(verifyPayJson.booking.eventDateLabel);

    // 5. QR verify without ?code= fails (401), and valid response exposes eventDateLabel without customerName PII
    const missingCodeRes = await fetch(
      `${srv.baseUrl}/api/bookings/verify/${verifyPayJson.booking.bookingId}`
    );
    assert.equal(missingCodeRes.status, 401);

    const validQrRes = await fetch(
      `${srv.baseUrl}/api/bookings/verify/${verifyPayJson.booking.bookingId}?code=${verifyPayJson.booking.qrVerificationToken}`
    );
    assert.equal(validQrRes.status, 200);
    const validQrJson = (await validQrRes.json()) as Record<string, unknown>;
    assert.equal(validQrJson.verified, true);
    assert.equal(validQrJson.customerName, undefined);
    assert.ok(typeof validQrJson.eventDateLabel === 'string' && validQrJson.eventDateLabel.length > 0);

    // 6. Rate limiter ignores spoofed X-Forwarded-For IP rotation
    let spoofBlocked = false;
    for (let i = 0; i < 18; i++) {
      const r = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `203.0.113.${i + 1}`,
        },
        body: JSON.stringify({ passcode: 'wrong' }),
      });
      if (r.status === 429) {
        spoofBlocked = true;
        break;
      }
    }
    assert.equal(spoofBlocked, true);
  } finally {
    await srv.close();
  }
});

test('Partner 1-click quick-access and Admin env passcode login work securely without role escalation', async () => {
  const srv = await startTestServer();
  try {
    // 1. Partner 1-click quick access returns partner token (never admin)
    const quickRes = await fetch(`${srv.baseUrl}/api/partner/quick-access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationName: 'Metro Indie Screens' }),
    });
    assert.equal(quickRes.status, 200);
    const quickJson = (await quickRes.json()) as {
      ok: boolean;
      token: string;
      session: { role: string; organizationName: string };
    };
    assert.equal(quickJson.ok, true);
    assert.equal(quickJson.session.role, 'partner');
    assert.equal(quickJson.session.organizationName, 'Metro Indie Screens');

    // Quick-access partner can publish a Sports (Basketball) venue listing
    const createRes = await fetch(`${srv.baseUrl}/api/partner/listings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${quickJson.token}`,
      },
      body: JSON.stringify({
        mode: 'new_event',
        category: 'Basketball',
        title: 'Metro Hoops Cup',
        venueName: 'Metro Dome',
        areaId: 'mumbai-bandra',
        distanceKm: 1.8,
        hallOrGround: 'Main Hardwood',
        features: 'Courtside LED',
        vibe: 'cobalt',
        showtimes: ['19:30 Tip-off'],
        tierPrices: { front: 700, mid: 1400, vip: 3200 },
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = (await createRes.json()) as {
      ok: boolean;
      listing: { venueId: string; category: string };
    };
    assert.equal(createJson.ok, true);
    assert.equal(createJson.listing.category, 'Basketball');

    // Second quick-access partner cannot delete first partner's listing (403 Forbidden)
    const quickRes2 = await fetch(`${srv.baseUrl}/api/partner/quick-access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationName: 'Rival Cinema Group' }),
    });
    const quickJson2 = (await quickRes2.json()) as { token: string };

    const crossDelete = await fetch(
      `${srv.baseUrl}/api/partner/listings/${encodeURIComponent(createJson.listing.venueId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${quickJson2.token}` },
      }
    );
    assert.equal(crossDelete.status, 403);

    // 2. Admin login with configured server passcode succeeds with role='admin'
    const badAdmin = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'wrong-passcode' }),
    });
    assert.equal(badAdmin.status, 401);

    const goodAdmin = await fetch(`${srv.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'synthetic-admin-pass' }),
    });
    assert.equal(goodAdmin.status, 200);
    const goodAdminJson = (await goodAdmin.json()) as {
      ok: boolean;
      session: { role: string };
    };
    assert.equal(goodAdminJson.ok, true);
    assert.equal(goodAdminJson.session.role, 'admin');
  } finally {
    await srv.close();
  }
});

test('E-ticket email delivery sends once on verified booking, blocks IDOR/cancelled resends, and reports unconfigured provider honestly', async () => {
  const sentEmails: EmailedTicketPayload[] = [];
  const srv = await startTestServer({
    emailSender: async (payload) => {
      sentEmails.push(payload);
      return { ok: true, messageId: `msg_${sentEmails.length}` };
    },
  });

  try {
    const slot = pickAvailableSeats(0, 2);

    // 1. Create order & verify Razorpay payment -> automatic email dispatch
    const orderRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot,
        customerName: "Ananya O'Verma",
        phone: '9876543210',
        email: 'Ananya.Buyer@example.com',
      }),
    });
    assert.equal(orderRes.status, 201);
    const ord = (await orderRes.json()) as { lockId: string; orderId: string; amountPaise: number };

    const verifyPayload = {
      lockId: ord.lockId,
      razorpayOrderId: ord.orderId,
      razorpayPaymentId: 'pay_email_test_1',
      razorpaySignature: signRazorpayPayment(ord.orderId, 'pay_email_test_1'),
      clientAmountPaise: ord.amountPaise,
    };

    const verifyRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(verifyPayload),
    });
    assert.equal(verifyRes.status, 201);
    const verifyJson = (await verifyRes.json()) as {
      ok: boolean;
      booking: {
        bookingId: string;
        qrVerificationToken?: string;
        emailDelivery?: { status: string; maskedEmail?: string; provider?: string; messageId?: string };
      };
    };

    assert.equal(verifyJson.ok, true);
    assert.equal(verifyJson.booking.emailDelivery?.status, 'sent');
    assert.equal(verifyJson.booking.emailDelivery?.maskedEmail, 'an***@example.com');
    assert.equal(verifyJson.booking.emailDelivery?.provider, 'custom');
    assert.equal(verifyJson.booking.emailDelivery?.messageId, 'msg_1');
    assert.equal(sentEmails.length, 1);

    const dispatched = sentEmails[0];
    assert.equal(dispatched.to, 'ananya.buyer@example.com');
    assert.ok(!dispatched.subject.includes('\n') && !dispatched.subject.includes('\r'));
    assert.ok(dispatched.html.includes('Ananya O&#39;Verma'));
    assert.ok(dispatched.html.includes(verifyJson.booking.bookingId));
    assert.ok(dispatched.verifyUrl.includes(`/verify/${verifyJson.booking.bookingId}?code=`));
    assert.ok(dispatched.qrPngBuffer.length > 100);

    // 2. Idempotent verify replay must NOT send duplicate email
    const replayRes = await fetch(`${srv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(verifyPayload),
    });
    assert.equal(replayRes.status, 200);
    assert.equal(sentEmails.length, 1);

    // 3. Unauthenticated resend rejected (401)
    const unauthResend = await fetch(
      `${srv.baseUrl}/api/bookings/${verifyJson.booking.bookingId}/email`,
      { method: 'POST' }
    );
    assert.equal(unauthResend.status, 401);

    // Sign in Owner (9876543210) & Attacker (9876500099)
    const signIn = async (phone: string) => {
      const s = await fetch(`${srv.baseUrl}/api/otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const sj = (await s.json()) as { challengeId: string; sandboxPreviewOtp: string };
      const v = await fetch(`${srv.baseUrl}/api/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: sj.challengeId,
          phone,
          otp: sj.sandboxPreviewOtp,
        }),
      });
      return ((await v.json()) as { customerSessionToken: string }).customerSessionToken;
    };

    const ownerToken = await signIn('9876543210');
    const attackerToken = await signIn('9876500099');

    // 4. Cross-user IDOR resend blocked (403)
    const idorResend = await fetch(
      `${srv.baseUrl}/api/bookings/${verifyJson.booking.bookingId}/email`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${attackerToken}` },
      }
    );
    assert.equal(idorResend.status, 403);

    // 5. Owner resend succeeds (200)
    const ownerResend = await fetch(
      `${srv.baseUrl}/api/bookings/${verifyJson.booking.bookingId}/email`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(ownerResend.status, 200);
    assert.equal(sentEmails.length, 2);

    // 6. Cancel booking -> resend blocked with 409 Conflict
    const cancelRes = await fetch(
      `${srv.baseUrl}/api/bookings/${verifyJson.booking.bookingId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(cancelRes.status, 200);

    const cancelledResend = await fetch(
      `${srv.baseUrl}/api/bookings/${verifyJson.booking.bookingId}/email`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(cancelledResend.status, 409);

    // 7. Webhook confirmation triggers email once, ignoring duplicate replay
    const slot2 = pickAvailableSeats(1, 1);
    const ord2Res = await fetch(`${srv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot2,
        customerName: 'Webhook Buyer',
        phone: '9876543210',
        email: 'webhook@example.com',
      }),
    });
    const ord2 = (await ord2Res.json()) as { orderId: string; amountPaise: number };
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_webhook_email_1',
            order_id: ord2.orderId,
            amount: ord2.amountPaise,
          },
        },
      },
    });
    const whSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(webhookBody)
      .digest('hex');

    const wh1 = await fetch(`${srv.baseUrl}/api/payments/razorpay/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
      body: webhookBody,
    });
    assert.equal(wh1.status, 200);
    assert.equal(sentEmails.length, 3);
    assert.equal(sentEmails[2].to, 'webhook@example.com');

    // Replay webhook -> no extra email
    const wh2 = await fetch(`${srv.baseUrl}/api/payments/razorpay/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
      body: webhookBody,
    });
    assert.equal(wh2.status, 200);
    assert.equal(sentEmails.length, 3);
  } finally {
    await srv.close();
  }

  // 8. Without configured provider env vars, returns honest not_configured status
  const prevResend = process.env.RESEND_API_KEY;
  const prevSmtp = process.env.SMTP_HOST;
  const prevWebhook = process.env.EMAIL_WEBHOOK_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.SMTP_HOST;
  delete process.env.EMAIL_WEBHOOK_URL;

  const unconfiguredSrv = await startTestServer();
  try {
    const slot3 = pickAvailableSeats(2, 1);
    const ord3Res = await fetch(`${unconfiguredSrv.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...slot3,
        customerName: 'Local Guest',
        phone: '9876543210',
        email: 'local@example.com',
      }),
    });
    const ord3 = (await ord3Res.json()) as { lockId: string; orderId: string; amountPaise: number };
    const ver3Res = await fetch(`${unconfiguredSrv.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: ord3.lockId,
        razorpayOrderId: ord3.orderId,
        razorpayPaymentId: 'pay_unconf_1',
        razorpaySignature: signRazorpayPayment(ord3.orderId, 'pay_unconf_1'),
        clientAmountPaise: ord3.amountPaise,
      }),
    });
    assert.equal(ver3Res.status, 201);
    const ver3Json = (await ver3Res.json()) as {
      booking: { emailDelivery?: { status: string; maskedEmail?: string } };
    };
    assert.equal(ver3Json.booking.emailDelivery?.status, 'not_configured');
    assert.equal(ver3Json.booking.emailDelivery?.maskedEmail, 'lo***@example.com');
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    if (prevSmtp !== undefined) process.env.SMTP_HOST = prevSmtp;
    if (prevWebhook !== undefined) process.env.EMAIL_WEBHOOK_URL = prevWebhook;
    await unconfiguredSrv.close();
  }
});
