import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS } from '../data/events';
import {
  calculatePricing,
  detectNearestAreaFromCoords,
  eventMatchesCityQuery,
  findBestAvailableSeat,
  formatINR,
  generateBookingId,
  generateVenueSeats,
  getEventLowestPrice,
  getNearbyVenuesForEvent,
  resolveAreaFromCityInput,
  sortEventsByArea,
  validateCustomerDetails,
} from './bookingLogic';
import { localConfirmDirectBooking } from './localFallback';

test('generateVenueSeats generates >= 150 seats with ~20% booked across all 5 venue types', () => {
  const cinemaSeats = generateVenueSeats('cinema', 'eetha-19:45');
  assert.equal(cinemaSeats.length, 158);
  const cinemaBooked = cinemaSeats.filter((s) => s.status === 'booked').length;
  assert.equal(cinemaBooked, Math.round(158 * 0.2));

  const footballSeats = generateVenueSeats('football', 'isl-derby-19:30');
  assert.equal(footballSeats.length, 232);
  const footballBooked = footballSeats.filter((s) => s.status === 'booked').length;
  assert.equal(footballBooked, Math.round(232 * 0.2));

  const cricketSeats = generateVenueSeats('cricket', 'ind-aus-t20-19:30');
  assert.equal(cricketSeats.length, 240);
  const cricketBooked = cricketSeats.filter((s) => s.status === 'booked').length;
  assert.equal(cricketBooked, Math.round(240 * 0.2));

  const showSeats = generateVenueSeats('show', 'meridian-20:00');
  assert.equal(showSeats.length, 258);
  const showBooked = showSeats.filter((s) => s.status === 'booked').length;
  assert.equal(showBooked, Math.round(258 * 0.2));

  const hoopsSeats = generateVenueSeats('basketball', 'hoops-19:00');
  assert.equal(hoopsSeats.length, 200);

  for (const sport of ['tennis', 'badminton', 'volleyball', 'kabaddi'] as const) {
    const sportSeats = generateVenueSeats(sport, `${sport}-test-19:00`);
    assert.equal(sportSeats.length, 200);
    const sportBooked = sportSeats.filter((s) => s.status === 'booked').length;
    assert.equal(sportBooked, Math.round(200 * 0.2));
  }

  // Verify cricket oval proportions (1.18 X vs 0.94 Z)
  const maxCricketX = Math.max(...cricketSeats.map((s) => Math.abs(s.x)));
  const maxCricketZ = Math.max(...cricketSeats.map((s) => Math.abs(s.z)));
  assert.ok(maxCricketX > maxCricketZ, 'Cricket stadium should be wider along X than Z');

  const customSmall = generateVenueSeats('cinema', 'custom-80', new Set(), undefined, 80);
  assert.equal(customSmall.length, 80);
  const customLarge = generateVenueSeats('basketball', 'custom-300', new Set(), undefined, 300);
  assert.equal(customLarge.length, 300);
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

  const puneNearby = getNearbyVenuesForEvent(eetha, 'pune-deccan', 'Pune');
  assert.ok(puneNearby[0].areaTag.toLowerCase().includes('pune'));

  const derby = EVENTS.find((e) => e.id === 'isl-bengaluru-kerala')!;
  const blrNearby = getNearbyVenuesForEvent(derby, 'bengaluru-indiranagar');
  assert.equal(blrNearby[0].id, 'kanteerava-blr');
  const delhiNearby = getNearbyVenuesForEvent(derby, 'delhi-saket');
  assert.equal(delhiNearby[0].id, 'jln-delhi-ground');
});

test('validateCustomerDetails enforces name, Indian 10-digit mobile, and email', () => {
  const valid = validateCustomerDetails({
    fullName: '  Aarav   Sharma ',
    mobile: '+91 98765 43210',
    email: 'Aarav.Sharma@Example.IN',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized.fullName, 'Aarav Sharma');
  assert.equal(valid.normalized.mobileE164, '+919876543210');
  assert.equal(valid.normalized.email, 'aarav.sharma@example.in');

  const badName = validateCustomerDetails({
    fullName: 'A',
    mobile: '9876543210',
    email: 'a@b.com',
  });
  assert.equal(badName.valid, false);
  assert.ok(badName.errors.fullName);

  const badMobile = validateCustomerDetails({
    fullName: 'Aarav Sharma',
    mobile: '5123456789',
    email: 'a@b.com',
  });
  assert.equal(badMobile.valid, false);
  assert.ok(badMobile.errors.mobile);

  const badEmail = validateCustomerDetails({
    fullName: 'Aarav Sharma',
    mobile: '9876543210',
    email: 'not-an-email',
  });
  assert.equal(badEmail.valid, false);
  assert.ok(badEmail.errors.email);
});

test('localConfirmDirectBooking always marks offline fallback tickets as unverified DEMO (never PAID)', () => {
  const eetha = EVENTS.find((e) => e.id === 'eetha-2026')!;
  const venue = eetha.venues[0];
  const seats = generateVenueSeats(eetha.venueType, `${eetha.id}::${venue.id}::${venue.showtimes[0]}`);
  const picked = seats.filter((s) => s.status === 'available').slice(0, 2);
  const booking = localConfirmDirectBooking({
    event: eetha,
    venueChoice: venue,
    showtime: venue.showtimes[0],
    selectedSeats: picked,
    paymentMethod: 'upi',
    phone: '9876543210',
    customerName: 'Demo User',
    customerEmail: 'demo@example.com',
  });

  assert.equal(booking.isDemo, true);
  assert.equal(booking.paymentStatus, 'demo');
  assert.match(booking.passSignature ?? '', /^DEMO-/);
});

test('detectNearestAreaFromCoords and resolveAreaFromCityInput support Pune, Mumbai, Bengaluru, and Delhi', () => {
  assert.equal(detectNearestAreaFromCoords(19.06, 72.835).area.id, 'mumbai-bandra');
  assert.equal(detectNearestAreaFromCoords(19.138, 72.828).area.id, 'mumbai-andheri');
  assert.equal(detectNearestAreaFromCoords(18.53, 73.85).area.id, 'pune-deccan');
  assert.equal(detectNearestAreaFromCoords(12.976, 77.64).area.id, 'bengaluru-indiranagar');
  assert.equal(detectNearestAreaFromCoords(28.53, 77.22).area.id, 'delhi-saket');

  assert.equal(resolveAreaFromCityInput('Pune').id, 'pune-deccan');
  const puneMatches = EVENTS.filter((ev) => eventMatchesCityQuery(ev, 'Pune'));
  assert.ok(puneMatches.length >= 2);
});

test('sortEventsByArea sorts by lowest ticket price when sortBy=cheapest', () => {
  const sorted = sortEventsByArea(EVENTS, 'mumbai-bandra', 'cheapest');
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(getEventLowestPrice(sorted[i - 1]) <= getEventLowestPrice(sorted[i]));
  }
});
