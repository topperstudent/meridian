import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import QRCode from 'qrcode';
import { createMeridianApp } from '../server.ts';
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

    const idorCancel = await fetch(
      `${srv.baseUrl}/api/bookings/${payAJson.booking.bookingId}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${verBJson.customerSessionToken}` },
      }
    );
    assert.equal(idorCancel.status, 403);

    // Owner User A cancels -> 200 Cancelled + seat released from bookedSeatsBySlot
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

    const slotBookedAfter = await fetch(
      `${srv.baseUrl}/api/slots/${encodeURIComponent(slot.eventId)}/${encodeURIComponent(
        slot.venueId
      )}/booked?showtime=${encodeURIComponent(slot.showtime)}`
    );
    const bookedJson = (await slotBookedAfter.json()) as { seatIds: string[] };
    assert.equal(bookedJson.seatIds.includes(slot.seatIds[0]), false);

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
