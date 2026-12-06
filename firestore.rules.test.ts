import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// Static structural verification of the hardened firestore.rules contract against the Dirty Dozen invariants.
// Live emulator tests can extend this file with @firebase/rules-unit-testing when Java/emulator is present.
test('firestore.rules enforces default-deny, validation helpers, and Dirty Dozen guards', () => {
  const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/{document=\*\*}\s*\{\s*allow read, write:\s*if false;\s*\}/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isVerifiedUser\(\)/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /function isValidListing\(data\)/);
  assert.match(rules, /function isValidBooking\(data\)/);
  assert.match(rules, /function isValidSlotSeat\(data\)/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/bookings\//);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.ok(
    !rules.includes('allow list: if isSignedIn();'),
    'Must not delegate list security to client'
  );
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['paymentStatus', 'cancelledAt'\]\)/);
  assert.match(rules, /incoming\(\)\.paymentStatus == 'cancelled'/);
  assert.match(rules, /allow delete: if isValidId\(slotSeatId\)/);
});
