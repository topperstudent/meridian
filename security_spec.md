# Security Specification — Meridian Firestore Rules

## 1. Data Invariants
1. **Identity Integrity**: Every document in `/users/{userId}`, `/listings/{listingId}`, `/bookings/{bookingId}`, and `/slotSeats/{slotSeatId}` must match `request.auth.uid` on creation.
2. **No Self-Assigned Privileges**: A user creating `/users/{userId}` cannot assign `role: 'admin'` unless already verified as `isAdmin()`.
3. **Immutable Ownership & Timestamps**: `ownerId`, `userId`, `listingId`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Tiered Listing Updates**: Partners can only update mutable venue fields (`hallOrGround`, `features`, `vibe`, `showtimes`, `priceFront`, `priceMid`, `priceVip`, `status`, `updatedAt`) on listings they own; Admins can moderate any listing.
5. **PII Isolation**: User profiles and bookings are never exposed to unauthenticated or non-owner queries (`bookings` strictly scoped to `userId == request.auth.uid || isAdmin()`).
6. **Atomic Seat Reservation**: Creating a `/slotSeats/{slotSeatId}` document requires `existsAfter(/databases/$(database)/documents/bookings/$(incoming().bookingId))` in the same atomic batch.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on Profile Create**: `{ uid: "u1", displayName: "Eve", organizationName: "EveCo", role: "admin", createdAt: serverTimestamp, updatedAt: serverTimestamp }` as non-admin -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Listing Create**: Valid listing payload + `{ isFeaturedVerified: true }` -> `PERMISSION_DENIED` (`hasOnly` rejects ghost key).
3. **Cross-Owner Spoof on Listing Create**: Valid listing payload with `ownerId: "victim_uid"` while signed in as `"attacker_uid"` -> `PERMISSION_DENIED`.
4. **ID Poisoning on Path Variable**: Creating `/listings/bad$id..with/chars` -> `PERMISSION_DENIED` (`isValidId` rejects).
5. **Out-of-Bounds Ticket Price**: Listing with `priceVip: 99999999` or `priceFront: 10` -> `PERMISSION_DENIED`.
6. **Unbounded Showtimes Array**: Listing with `showtimes` containing 12 entries or non-string first entry -> `PERMISSION_DENIED`.
7. **Cross-Tenant Listing Update**: Partner B attempting to pause or edit prices on Partner A's listing -> `PERMISSION_DENIED`.
8. **Immutable Field Tampering**: Partner A updating `ownerId` or `createdAt` on their own listing -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating a listing or booking with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **PII / Ticket Scraping Query**: User B running `list` on `/bookings` without `where('userId', '==', uidB)` -> `PERMISSION_DENIED`.
11. **Orphaned Seat Lock**: Creating `/slotSeats/s1` referencing non-existent `bookingId: "MRD-FAKE99"` outside a batch -> `PERMISSION_DENIED` (`existsAfter` fails).
12. **Unverified Email Write**: Authenticated user with `email_verified == false` attempting to create `/listings/l1` -> `PERMISSION_DENIED`.
