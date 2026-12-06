import test from 'node:test';
import assert from 'node:assert/strict';
import { PartnerListingService } from './listings.ts';
import { BookingSecurityService } from './security.ts';

test('Partner registration hashes password, enforces ownership on updates/deletes, and syncs live catalog', () => {
  const listings = new PartnerListingService({
    hmacSecret: 'unit-test-hmac-secret-at-least-32-chars',
    getEnvAdminPasscode: () => '',
  });

  // Partner A registers & creates a new theater + event with custom prices
  const regA = listings.registerPartner({
    organizationName: 'Galaxy Multiplex',
    email: 'owner@galaxymultiplex.in',
    password: 'StrongPassword99',
  });
  assert.equal(regA.ok, true);
  assert.ok(regA.token);
  const sessionA = listings.verifyAuthToken(`Bearer ${regA.token}`)!;
  assert.equal(sessionA.role, 'partner');

  const created = listings.createListing(sessionA, {
    mode: 'new_event',
    category: 'Movies',
    title: 'Midnight Symphony',
    subtitle: 'Special Partner IMAX Release',
    venueName: 'Galaxy IMAX · Bandra',
    areaId: 'mumbai-bandra',
    distanceKm: 1.4,
    hallOrGround: 'IMAX Laser · Hall 1',
    features: 'Dolby Atmos · Recliner Balcony',
    vibe: 'crimson',
    showtimes: ['18:00', '21:15'],
    tierPrices: { front: 400, mid: 700, vip: 1200 },
  });
  assert.equal(created.ok, true);
  assert.ok(created.listing);

  // Public catalog immediately includes the newly published event + custom starting price
  const catalog = listings.getPublicCatalog();
  const foundEvent = catalog.find((e) => e.id === created.eventId);
  assert.ok(foundEvent);
  assert.equal(foundEvent.startingPrice, 400);
  assert.equal(foundEvent.venues[0].ownerName, 'Galaxy Multiplex');

  // Partner B cannot edit or delete Partner A's listing (403 Forbidden)
  const regB = listings.registerPartner({
    organizationName: 'Other Cinemas',
    email: 'other@cinemas.in',
    password: 'AnotherPassword88',
  });
  const sessionB = listings.verifyAuthToken(`Bearer ${regB.token}`)!;

  const hijackUpdate = listings.updateListing(sessionB, created.listing!.venueId, {
    tierPrices: { front: 100, mid: 100, vip: 100 },
  });
  assert.equal(hijackUpdate.ok, false);
  assert.equal(hijackUpdate.status, 403);

  const hijackDelete = listings.deleteListing(sessionB, created.listing!.venueId);
  assert.equal(hijackDelete.ok, false);
  assert.equal(hijackDelete.status, 403);

  // BookingSecurityService uses live partner custom tier pricing (Mid/Club = ₹700)
  const sec = new BookingSecurityService({
    hmacSecret: 'unit-test-hmac-secret-at-least-32-chars',
    getEvents: () => listings.getAllEventsForValidation(),
  });
  const sent = sec.sendOtp('9876543210', 'ip-partner');
  const ver = sec.verifyOtp(sent.challengeId!, '9876543210', sent.sandboxPreviewOtp!);
  const booked = sec.confirmBooking({
    verificationToken: ver.verificationToken!,
    eventId: created.eventId!,
    venueId: created.listing!.venueId,
    showtime: '18:00',
    seatIds: ['E9'],
    paymentMethod: 'upi',
  });
  assert.equal(booked.ok, true);
  assert.equal(booked.booking?.pricing.subtotal, 700);
  assert.equal(booked.booking?.pricing.total, 770);
});

test('First-run Admin Claim locks after initial claim and env passcode overrides', () => {
  let envSecret = '';
  const listings = new PartnerListingService({
    hmacSecret: 'unit-test-hmac-secret-at-least-32-chars',
    getEnvAdminPasscode: () => envSecret,
  });

  assert.equal(listings.getAdminAuthStatus().needsFirstRunClaim, true);

  const claim = listings.claimFirstRunAdmin('admin-master-2026');
  assert.equal(claim.ok, true);
  assert.equal(listings.getAdminAuthStatus().needsFirstRunClaim, false);

  // Second claim attempt is blocked (409)
  const secondClaim = listings.claimFirstRunAdmin('hijack-attempt');
  assert.equal(secondClaim.ok, false);
  assert.equal(secondClaim.status, 409);

  // Login works with claimed password
  const loginClaimed = listings.loginAdmin('admin-master-2026');
  assert.equal(loginClaimed.ok, true);

  // Configured env passcode overrides claimed fallback hash
  envSecret = 'env-override-passcode';
  const oldPassFails = listings.loginAdmin('admin-master-2026');
  assert.equal(oldPassFails.ok, false);
  const envPassWorks = listings.loginAdmin('env-override-passcode');
  assert.equal(envPassWorks.ok, true);
});
