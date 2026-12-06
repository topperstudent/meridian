import assert from 'node:assert/strict';
import test from 'node:test';
import { EVENTS } from '../data/events.ts';
import { safeFetchJson } from './apiClient.ts';
import { generateVenueSeats } from './bookingLogic.ts';
import { localConfirmDirectBooking } from './localFallback.ts';

test('safeFetchJson parses 200 JSON responses and preserves structured errors on 4xx', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, count: 3 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const okRes = await safeFetchJson<{ ok: boolean; count: number }>('/api/test');
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.networkUnreachable, false);
    assert.equal(okRes.data?.count, 3);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false, error: 'Seat already locked.' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const errRes = await safeFetchJson('/api/test');
    assert.equal(errRes.ok, false);
    assert.equal(errRes.status, 409);
    assert.equal(errRes.networkUnreachable, false);
    assert.equal(errRes.error, 'Seat already locked.');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('safeFetchJson retries transient 502 non-JSON bodies and reports unreachable after retry', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response('Bad Gateway', { status: 502 });
    }) as typeof fetch;

    const res = await safeFetchJson('/api/down');
    assert.equal(calls, 2);
    assert.equal(res.ok, false);
    assert.equal(res.status, 502);
    assert.equal(res.networkUnreachable, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('safeFetchJson classifies AbortError timeouts and rejected network calls cleanly', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }) as typeof fetch;

    const timeoutRes = await safeFetchJson('/api/slow');
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.networkUnreachable, true);
    assert.equal(timeoutRes.error, 'Request timed out.');

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    const offlineRes = await safeFetchJson('/api/offline');
    assert.equal(offlineRes.ok, false);
    assert.equal(offlineRes.networkUnreachable, true);
    assert.equal(offlineRes.error, 'Server unreachable.');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('localConfirmDirectBooking issues DEMO pass with authoritative pricing, masked phone, and 10-seat cap', () => {
  const ev = EVENTS[0];
  const venue = ev.venues[0];
  const slotKey = `${ev.id}::${venue.id}::${venue.showtimes[0]}`;
  const openSeats = generateVenueSeats(
    ev.venueType,
    slotKey,
    new Set(),
    venue.tierPrices,
    venue.seatCount
  ).filter((s) => s.status === 'available');

  // Attempt to pass 12 seats with spoofed 1-rupee price
  const spoofedSeats = openSeats.slice(0, 12).map((s) => ({ ...s, price: 1 }));
  const booking = localConfirmDirectBooking({
    event: ev,
    venueChoice: venue,
    showtime: venue.showtimes[0],
    selectedSeats: spoofedSeats,
    paymentMethod: 'razorpay',
    phone: '+91 98765 43210',
    customerName: 'Riya Kapoor',
    customerEmail: 'riya@example.com',
  });

  assert.equal(booking.isDemo, true);
  assert.equal(booking.paymentStatus, 'demo');
  assert.ok(booking.passSignature?.startsWith('DEMO-'));
  assert.equal(booking.seats.length, 10);
  assert.ok(booking.pricing.total > 100);
  assert.equal(booking.verifiedPhoneMasked, '+91 •••••3210');
});
