import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS } from '../data/events';
import {
  calculatePricing,
  findBestAvailableSeat,
  formatINR,
  generateBookingId,
  generateVenueSeats,
  getNearbyVenuesForEvent,
} from './bookingLogic';

test('generateVenueSeats generates >= 150 seats with ~20% booked across all 3 venue types', () => {
  const cinemaSeats = generateVenueSeats('cinema', 'eetha-19:45');
  assert.equal(cinemaSeats.length, 158);
  const cinemaBooked = cinemaSeats.filter((s) => s.status === 'booked').length;
  assert.equal(cinemaBooked, Math.round(158 * 0.2));

  const footballSeats = generateVenueSeats('football', 'isl-derby-19:30');
  assert.equal(footballSeats.length, 232);
  const footballBooked = footballSeats.filter((s) => s.status === 'booked').length;
  assert.equal(footballBooked, Math.round(232 * 0.2));

  const showSeats = generateVenueSeats('show', 'meridian-20:00');
  assert.equal(showSeats.length, 258);
  const showBooked = showSeats.filter((s) => s.status === 'booked').length;
  assert.equal(showBooked, Math.round(258 * 0.2));
});

test('generateVenueSeats respects persisted user-booked seat IDs', () => {
  const seats = generateVenueSeats('cinema', 'eetha-16:30', new Set(['A1', 'J5']));
  const a1 = seats.find((s) => s.id === 'A1');
  const j5 = seats.find((s) => s.id === 'J5');
  assert.equal(a1?.status, 'booked');
  assert.equal(j5?.status, 'booked');
});

test('calculatePricing computes exact subtotal, 10% fee, and total', () => {
  const res = calculatePricing([{ price: 2500 }, { price: 1200 }]);
  assert.equal(res.subtotal, 3700);
  assert.equal(res.bookingFee, 370);
  assert.equal(res.total, 4070);

  const empty = calculatePricing([]);
  assert.deepEqual(empty, { subtotal: 0, bookingFee: 0, total: 0 });
});

test('formatINR, generateBookingId, and findBestAvailableSeat produce clean outputs', () => {
  assert.equal(formatINR(2500), '₹2,500');
  const id = generateBookingId('MRD');
  assert.match(id, /^MRD-[A-Z2-9]{6}$/);

  const seats = generateVenueSeats('cinema', 'eetha-16:30');
  const best = findBestAvailableSeat(seats);
  assert.ok(best !== null);
  assert.equal(best.status, 'available');
  assert.equal(best.tierKey, 'club');
});

test('getNearbyVenuesForEvent sorts theaters and match grounds by selected area distance', () => {
  const eetha = EVENTS.find((e) => e.id === 'eetha-2026')!;
  const bandraNearby = getNearbyVenuesForEvent(eetha, 'mumbai-bandra');
  assert.equal(bandraNearby[0].id, 'pvr-maison-bkc');

  const andheriNearby = getNearbyVenuesForEvent(eetha, 'mumbai-andheri');
  assert.equal(andheriNearby[0].id, 'cinepolis-andheri');

  const derby = EVENTS.find((e) => e.id === 'isl-bengaluru-kerala')!;
  const blrNearby = getNearbyVenuesForEvent(derby, 'bengaluru-indiranagar');
  assert.equal(blrNearby[0].id, 'kanteerava-blr');
  const delhiNearby = getNearbyVenuesForEvent(derby, 'delhi-saket');
  assert.equal(delhiNearby[0].id, 'jln-delhi-ground');
});
