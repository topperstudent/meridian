import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createMeridianApp } from '../server.ts';
import { EVENTS } from '../src/data/events.ts';
import { generateVenueSeats } from '../src/utils/bookingLogic.ts';
import {
  AtomicFileStorageAdapter,
  UpstashRedisStorageAdapter,
  type RestFetcher,
} from './storage.ts';

function createMockUpstashRedisFetcher(): {
  fetcher: RestFetcher;
  kv: Map<string, string>;
} {
  const kv = new Map<string, { value: string; expiresAt: number | null }>();

  const getVal = (key: string): string | null => {
    const entry = kv.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      kv.delete(key);
      return null;
    }
    return entry.value;
  };

  const fetcher: RestFetcher = async (_url, init) => {
    const parts = JSON.parse(init.body) as Array<string | number>;
    const cmd = String(parts[0]).toUpperCase();

    if (cmd === 'GET') {
      const val = getVal(String(parts[1]));
      return { ok: true, status: 200, json: async () => ({ result: val }) };
    }

    if (cmd === 'SET') {
      kv.set(String(parts[1]), { value: String(parts[2]), expiresAt: null });
      return { ok: true, status: 200, json: async () => ({ result: 'OK' }) };
    }

    if (cmd === 'EVAL') {
      const script = String(parts[1]);
      const numKeys = Number(parts[2]);
      const keys = parts.slice(3, 3 + numKeys).map(String);
      const args = parts.slice(3 + numKeys).map(String);

      if (script.includes('redis.call("SET"')) {
        const ownerId = args[0];
        const ttlMs = Number(args[1]);
        for (const k of keys) {
          const cur = getVal(k);
          if (cur && cur !== ownerId) {
            return { ok: true, status: 200, json: async () => ({ result: k }) };
          }
        }
        for (const k of keys) {
          kv.set(k, { value: ownerId, expiresAt: Date.now() + ttlMs });
        }
        return { ok: true, status: 200, json: async () => ({ result: 'OK' }) };
      }

      if (script.includes('redis.call("DEL"')) {
        const ownerId = args[0];
        let released = 0;
        for (const k of keys) {
          const cur = getVal(k);
          if (cur === ownerId) {
            kv.delete(k);
            released += 1;
          }
        }
        return { ok: true, status: 200, json: async () => ({ result: released }) };
      }
    }

    return { ok: false, status: 400, json: async () => ({ error: `Unsupported command ${cmd}` }) };
  };

  return {
    fetcher,
    kv: new Map<string, string>(),
  };
}

function pickFirstAvailableSeat() {
  const ev = EVENTS[0];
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
  return {
    eventId: ev.id,
    venueId: venue.id,
    showtime,
    seatId: seats[0].id,
  };
}

test('AtomicFileStorageAdapter persists cleanly without leaving temporary files', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-atomic-'));
  try {
    const store = new AtomicFileStorageAdapter(tmpDir);
    await store.setJson('bookings-state', { ok: true, count: 42 });
    const loaded = await store.getJson<{ ok: boolean; count: number }>('bookings-state');
    assert.deepEqual(loaded, { ok: true, count: 42 });

    const files = fs.readdirSync(tmpDir);
    assert.equal(files.some((f) => f.endsWith('.tmp')), false);
    assert.ok(files.includes('bookings-state.json'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Shared Upstash Redis adapter prevents cross-instance double seat locks and hydrates cold instances', async () => {
  const { fetcher } = createMockUpstashRedisFetcher();
  const TEST_SECRET = 'shared-redis-test-hmac-secret-32-chars';
  const RZP_SECRET = 'shared-redis-rzp-test-secret-32-chars';

  const makeInstance = async () => {
    const adapter = new UpstashRedisStorageAdapter({
      url: 'https://mock-upstash.local',
      token: 'mock-token',
      prefix: 'meridian-test',
      fetchFn: fetcher,
    });
    const { app } = createMeridianApp({
      dataDir: '',
      storage: adapter,
      hmacSecret: TEST_SECRET,
      disableSweepInterval: true,
      getRazorpayKeyId: () => 'rzp_test_U3y7w81yEE3egg',
      getRazorpayKeySecret: () => RZP_SECRET,
      razorpayFetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ id: 'order_dist_001' }),
      }),
    });
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    return {
      baseUrl: `http://127.0.0.1:${addr.port}`,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  };

  const instA = await makeInstance();
  const instB = await makeInstance();
  let instC: Awaited<ReturnType<typeof makeInstance>> | null = null;

  try {
    const slot = pickFirstAvailableSeat();

    // Instance A creates Razorpay order + distributed lock for seat
    const orderA = await fetch(`${instA.baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: slot.eventId,
        venueId: slot.venueId,
        showtime: slot.showtime,
        seatIds: [slot.seatId],
        customerName: 'Aarav Rao',
        phone: '9876543210',
        email: 'aarav@example.com',
      }),
    });
    assert.equal(orderA.status, 201);
    const orderAJson = (await orderA.json()) as {
      lockId: string;
      orderId: string;
      amountPaise: number;
    };

    // Instance B (separate serverless memory!) attempts to lock the SAME seat -> rejected 409 via Redis
    const lockB = await fetch(`${instB.baseUrl}/api/bookings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: slot.eventId,
        venueId: slot.venueId,
        showtime: slot.showtime,
        seatIds: [slot.seatId],
        customerName: 'Diya Sen',
        phone: '9820012345',
        email: 'diya@example.com',
      }),
    });
    assert.equal(lockB.status, 409);

    // Instance A verifies payment and flushes confirmed booking to Redis
    const payId = 'pay_dist_001';
    const sig = crypto
      .createHmac('sha256', RZP_SECRET)
      .update(`${orderAJson.orderId}|${payId}`)
      .digest('hex');

    const verifyRes = await fetch(`${instA.baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lockId: orderAJson.lockId,
        razorpayOrderId: orderAJson.orderId,
        razorpayPaymentId: payId,
        razorpaySignature: sig,
        clientAmountPaise: orderAJson.amountPaise,
      }),
    });
    assert.equal(verifyRes.status, 201);
    const verifyJson = (await verifyRes.json()) as {
      booking: { bookingId: string; qrVerificationToken: string };
    };

    // Cold Instance C boots fresh with empty memory -> auto-hydrates from Redis and serves booked seat + QR pass!
    instC = await makeInstance();

    const bookedRes = await fetch(
      `${instC.baseUrl}/api/slots/${encodeURIComponent(slot.eventId)}/${encodeURIComponent(
        slot.venueId
      )}/booked?showtime=${encodeURIComponent(slot.showtime)}`
    );
    assert.equal(bookedRes.status, 200);
    const bookedJson = (await bookedRes.json()) as { seatIds: string[] };
    assert.ok(bookedJson.seatIds.includes(slot.seatId));

    // Browser Accept: text/html receives styled HTML verification card (not raw JSON)
    const htmlQrRes = await fetch(
      `${instC.baseUrl}/api/bookings/verify/${verifyJson.booking.bookingId}?code=${verifyJson.booking.qrVerificationToken}`,
      { headers: { Accept: 'text/html,application/xhtml+xml' } }
    );
    assert.equal(htmlQrRes.status, 200);
    assert.match(htmlQrRes.headers.get('content-type') || '', /text\/html/);
    const htmlBody = await htmlQrRes.text();
    assert.match(htmlBody, /Meridian Digital E-Ticket/);
    assert.match(htmlBody, new RegExp(verifyJson.booking.bookingId));
    assert.equal(htmlBody.includes('aarav@example.com'), false);

    // JSON callers still receive structured JSON with zero PII
    const jsonQrRes = await fetch(
      `${instC.baseUrl}/api/bookings/verify/${verifyJson.booking.bookingId}?code=${verifyJson.booking.qrVerificationToken}`,
      { headers: { Accept: 'application/json' } }
    );
    assert.equal(jsonQrRes.status, 200);
    const qrJson = (await jsonQrRes.json()) as { verified: boolean; bookingId: string };
    assert.equal(qrJson.verified, true);
    assert.equal(qrJson.bookingId, verifyJson.booking.bookingId);
  } finally {
    await instA.close();
    await instB.close();
    if (instC) await instC.close();
  }
});
