import test from 'node:test';
import assert from 'node:assert/strict';
import { BookingSecurityService, normalizePhoneNumber } from './security.ts';

test('normalizePhoneNumber validates Indian 10-digit and E.164 numbers and rejects malformed input', () => {
  const validIn = normalizePhoneNumber('9876543210');
  assert.equal(validIn.valid, true);
  assert.equal(validIn.e164, '+919876543210');
  assert.match(validIn.masked, /\+91.*3210$/);

  const validIntl = normalizePhoneNumber('+1 415 555 2671');
  assert.equal(validIntl.valid, true);
  assert.equal(validIntl.e164, '+14155552671');

  const invalid = normalizePhoneNumber('12345');
  assert.equal(invalid.valid, false);
});

test('OTP verify locks out after max attempts and blocks replay on consumed challenge', () => {
  let fakeNow = 1_700_000_000_000;
  const sec = new BookingSecurityService({
    hmacSecret: 'test-secret-minimum-32-chars-long-ok',
    maxAttempts: 3,
    nowFn: () => fakeNow,
  });

  const sent = sec.sendOtp('9876543210', 'ip-1');
  assert.equal(sent.ok, true);
  assert.ok(sent.challengeId);
  assert.match(sent.sandboxPreviewOtp ?? '', /^\d{6}$/);

  // Wrong attempts exhaust lock
  const wrongOtp = sent.sandboxPreviewOtp === '000000' ? '111111' : '000000';
  const a1 = sec.verifyOtp(sent.challengeId!, '9876543210', wrongOtp);
  assert.equal(a1.ok, false);
  assert.equal(a1.attemptsLeft, 2);

  const a2 = sec.verifyOtp(sent.challengeId!, '9876543210', wrongOtp);
  assert.equal(a2.ok, false);
  assert.equal(a2.attemptsLeft, 1);

  const a3 = sec.verifyOtp(sent.challengeId!, '9876543210', wrongOtp);
  assert.equal(a3.ok, false);
  assert.equal(a3.attemptsLeft, 0);

  // Even entering right OTP now must fail because challenge is locked/consumed
  const afterLock = sec.verifyOtp(sent.challengeId!, '9876543210', sent.sandboxPreviewOtp!);
  assert.equal(afterLock.ok, false);

  // Advance clock past cooldown & send fresh OTP -> verify -> block replay
  fakeNow += 15_000;
  const sent2 = sec.sendOtp('9876543210', 'ip-1');
  assert.equal(sent2.ok, true);

  const verified = sec.verifyOtp(sent2.challengeId!, '9876543210', sent2.sandboxPreviewOtp!);
  assert.equal(verified.ok, true);
  assert.ok(verified.verificationToken);

  // Replay attempt must fail
  const replay = sec.verifyOtp(sent2.challengeId!, '9876543210', sent2.sandboxPreviewOtp!);
  assert.equal(replay.ok, false);
  assert.equal(replay.status, 409);
});

test('confirmBooking rejects tampered tokens, computes authoritative pricing, and blocks double booking', () => {
  const sec = new BookingSecurityService({
    hmacSecret: 'test-secret-minimum-32-chars-long-ok',
  });

  // Unauthenticated / tampered token rejected
  const badRes = sec.confirmBooking({
    verificationToken: 'tampered.token',
    eventId: 'eetha-2026',
    venueId: 'pvr-maison-bkc',
    showtime: '19:45',
    seatIds: ['E9'],
    paymentMethod: 'upi',
  });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.status, 401);

  // Real OTP flow
  const sent = sec.sendOtp('9876543210', 'ip-2');
  const verified = sec.verifyOtp(sent.challengeId!, '9876543210', sent.sandboxPreviewOtp!);
  assert.equal(verified.ok, true);

  // Pick an actually available seat from eetha-2026 at pvr-maison-bkc
  const booked = sec.confirmBooking({
    verificationToken: verified.verificationToken!,
    eventId: 'eetha-2026',
    venueId: 'pvr-maison-bkc',
    showtime: '19:45',
    seatIds: ['E9'],
    paymentMethod: 'upi',
  });
  assert.equal(booked.ok, true);
  assert.ok(booked.booking?.passSignature);
  assert.equal(booked.booking?.pricing.subtotal, 550);
  assert.equal(booked.booking?.pricing.total, 605);

  // Attempting to book the exact same seat again fails with 409 Conflict
  const doubleBook = sec.confirmBooking({
    verificationToken: verified.verificationToken!,
    eventId: 'eetha-2026',
    venueId: 'pvr-maison-bkc',
    showtime: '19:45',
    seatIds: ['E9'],
    paymentMethod: 'card',
  });
  assert.equal(doubleBook.ok, false);
  assert.equal(doubleBook.status, 409);
});
