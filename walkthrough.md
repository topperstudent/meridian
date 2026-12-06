# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Client-Trusted Payment & Direct Booking State | `src/components/SecureCheckoutModal.tsx` | 217 | Bookings previously relied on simplified verification without an authoritative order-lock lifecycle, Razorpay HMAC verification, or clear test/demo labeling. | High | Fixed | Implemented server-side order creation (`createRazorpayOrder`), HMAC-SHA256 signature verification (`verifyRazorpayPayment`) using `crypto.timingSafeEqual`, and explicit `DEMO · TEST MODE` labeling for sandbox/offline fallbacks. |
| Race Conditions & Unbounded Seat Holds | `server/security.ts` | 750 | Concurrent checkouts needed explicit atomic seat holds with automatic expiration cleanup and server-side seat release when payments fail or cancel. | High | Fixed | Added `createSeatLock` (5-minute TTL), `releaseSeatLock`, automatic expiration sweeps (`purgeExpiredLocks`), and atomic permanent-plus-locked seat conflict checks returning `409 Conflict`. |
| Missing Customer Authorization on Booking Actions | `server/security.ts` | 1445 | Customer ticket lookups and cancellations lacked verified customer mobile session ownership checks. | High | Fixed | Issued signed `customerSessionToken` on `verifyOtp`, verified Bearer tokens in `requireCustomerAuth`, and enforced constant-time owner `phoneHash` comparison in `cancelBooking` (plus matching owner-only cancellation & `slotSeats` cleanup rules in `firestore.rules`). |
| Unbounded API & Auth Brute-Force Surface | `server.ts` | 160 | Express auth, OTP, and booking endpoints lacked sliding-window IP rate limiting across HTTP routes. | Medium | Fixed | Added `SlidingWindowRateLimiter` middleware (`authRateLimit`, `otpRateLimit`, `bookingRateLimit`) on authentication, OTP, seat-locking, payment, cancellation, and QR verification routes. |
| Missing Replay & Tampering Guards on Payment Callbacks & Webhooks | `server/security.ts` | 1000 | Payment verification and Razorpay webhooks needed idempotency tracking, amount-matching against server fare, and raw-body webhook HMAC checks. | High | Fixed | Added `processedPaymentIds` and `processedOrderIds` idempotency maps, server fare-amount validation (`expectedAmountPaise`), and pre-JSON raw-body HMAC verification on `/api/payments/razorpay/webhook`. |
| Ticket Forgery & Duplicate Entry Scans | `server/security.ts` | 1494 | Digital passes lacked genuine scannable QR verification tokens or single-use redemption state tracking. | Medium | Fixed | Generated server-signed opaque `qrVerificationToken` values encoded into PII-free verification URLs via `qrcode`, and implemented single-use `redeemTicket` (`POST /api/bookings/redeem/:bookingId`) blocking duplicate scans with `409 Conflict`. |
| Permissive CORS & Unscoped CSP Headers | `server.ts` | 40 | Mutating API endpoints lacked strict origin validation and production CSP headers needed explicit Razorpay Checkout allowlists. | Medium | Fixed | Added `isAllowedOrigin` origin enforcement on `/api/*` (exempting server-to-server webhooks) and updated CSP headers in `server.ts` and `vercel.json` to permit only trusted Firebase, Google, and Razorpay endpoints. |
| Unvalidated External Poster URLs & Stale UI Locks | `server/listings.ts` | 89 | Optional `posterUrl` inputs needed validation against unsafe schemes or private network addresses, and `VenueBookingView.tsx` appended booked seats instead of replacing released locks. | Medium | Fixed | Added `isPlainRecord` and `validateSafePosterUrl` (blocking non-`https:`, credentials, localhost, and private IP ranges) and updated `VenueBookingView.tsx` to replace `serverBookedIds` authoritatively on SSE/refresh. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Payment Secrets & Env Config | `server/security.ts` | `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `OTP_HMAC_SECRET` are read strictly from server environment variables (`process.env`) and never exposed to the browser or committed in `.env.example`. |
| Customer Form & Server Input Validation | `src/utils/bookingLogic.ts` | Shared `validateCustomerDetails` strictly validates full name, 10-digit Indian mobile numbers starting `6–9`, and email syntax on both frontend inline forms and backend lock/order creation. |
| Firestore Access Isolation & Rules | `firestore.rules` | Enforces default-deny (`allow read, write: if false`), verified user/admin checks, owner-isolated booking queries, and owner-only booking cancellations (`paid_test`/`demo` -> `cancelled`) paired with `slotSeats` cleanup. |
| Client-Side XSS Prevention | `src/components/TicketPassModal.tsx` | Renders ticket details, customer names, and statuses through escaped React JSX bindings and generates QR graphics via `QRCode.toDataURL` with zero PII in the encoded payload. |
| Single-Run Verification Rules Audit | `package.json` | Read-only dependency audit (`bun audit`) confirmed zero vulnerabilities in direct payment, QR, and web server dependencies (`@grpc/grpc-js@1.9.16` appears only as a server-side transitive dependency under `firebase > @firebase/firestore`, unused by browser clients). |

## PoC Verification

### Unverified or Tampered Payment Callback Bypassing Verification

#### Summary
| Field | Value |
|---|---|
| Issue Type | Payment Signature Tampering & Amount Manipulation |
| Impact | High |
| Affected File | `server/security.ts:1000` |
| Test Scenario | Sending a forged 64-char `razorpaySignature` or tampered `clientAmountPaise: 100` (`₹1`) to `POST /api/payments/razorpay/verify` for an active Razorpay order. |

#### How It Was Fixed
`verifyRazorpayPayment` fetches the server-created `SeatLockRecord`, ignores client pricing when issuing orders, rejects mismatched `clientAmountPaise`, and verifies `${orderId}|${paymentId}` against `RAZORPAY_KEY_SECRET` using HMAC-SHA256 and `crypto.timingSafeEqual`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered request arrives at `POST /api/payments/razorpay/verify` in `server.ts:554` | Input enters `securityService.verifyRazorpayPayment` |
| 2 | Amount tamper hits `Math.round(payload.clientAmountPaise) !== expectedAmountPaise` at `server/security.ts:1061` | Returns HTTP `400 Bad Request` before signature acceptance |
| 3 | Forged signature hits `!this.safeEqualHex(expectedSig, signature)` at `server/security.ts:1082` | Returns HTTP `401 Unauthorized`; seats remain locked until TTL/release and no ticket is issued |

#### Conclusion
**Fix Verified** - Verified programmatically in `server/hackathonFlow.test.ts`; neither forged payment callbacks nor reduced frontend amounts can confirm a booking or issue a `PAID` pass.

---

### Double-Booking Race & Stale Failed/Expired Seat Locks

#### Summary
| Field | Value |
|---|---|
| Issue Type | Concurrent Seat Selection Conflict & Lock Leak |
| Impact | High |
| Affected File | `server/security.ts:750` |
| Test Scenario | Customer B attempts to lock seat already held in Customer A's active checkout, then attempts re-booking after Customer A's payment fails or lock TTL expires. |

#### How It Was Fixed
`createSeatLock` checks both `bookedSeatsBySlot` and `getActiveLockedSeatIdsForSlot` atomically before issuing a TTL-bounded lock. Failed payments (`payment.failed` webhook or `/api/bookings/release`) and expired TTLs remove the lock immediately and broadcast refreshed seat availability over SSE.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Customer A calls `POST /api/payments/razorpay/order` (`server.ts:520`) | Server creates active lock in `this.seatLocks` |
| 2 | Customer B calls `POST /api/bookings/lock` (`server.ts:488`) for same seat | `validateVenueAndSeats` (`server/security.ts:728`) detects active lock and returns HTTP `409 Conflict` |
| 3 | `payment.failed` webhook (`server.ts:138`) or TTL expiration (`now > lock.expiresAt`) triggers cleanup | Lock is deleted; subsequent Customer B lock request succeeds with HTTP `201 Created` |

#### Conclusion
**Fix Verified** - Verified in `server/hackathonFlow.test.ts`; concurrent double-booking is blocked while failed, cancelled, and expired checkouts release seats promptly.

---

### Cross-User Ticket Cancellation (Broken Object Ownership)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Account Ticket Cancellation & Missing Ownership Check |
| Impact | High |
| Affected File | `server/security.ts:1445` |
| Test Scenario | Signed-in Customer B sends `POST /api/bookings/:bookingId/cancel` targeting a booking owned by Customer A's mobile number. |

#### How It Was Fixed
`requireCustomerAuth` validates the signed customer Bearer token and attaches `phoneHash`, while `cancelBooking` compares `bookingOwnerHash.get(bookingId)` with the caller's `phoneHash` via `safeEqualHex` before allowing cancellation or releasing `bookedSeatsBySlot`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Customer B submits `POST /api/bookings/MRD-XXXXXX/cancel` (`server.ts:464`) | `requireCustomerAuth` extracts Customer B's `phoneHash` |
| 2 | `cancelBooking` runs `safeEqualHex(ownerHash, phoneHash)` at `server/security.ts:1457` | Mismatch rejects request with HTTP `403 Forbidden`; Customer A's booking and seats remain untouched |
| 3 | Customer A submits same request with Customer A's Bearer token | Ownership passes (`200 OK`), booking is marked `cancelled`, and seats are deleted from `bookedSeatsBySlot` |

#### Conclusion
**Fix Verified** - Verified in `server/hackathonFlow.test.ts`; only the verified mobile booking owner can cancel tickets and release seats.

---

### Private Network URL Ingestion in Partner Listing Creation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe External URL / Server-Side Request Target Ingestion |
| Impact | Medium |
| Affected File | `server/listings.ts:89` |
| Test Scenario | Authenticated partner sends `posterUrl: "http://169.254.169.254/latest/meta-data/"` to `POST /api/partner/listings`. |

#### How It Was Fixed
Added `validateSafePosterUrl` in `server/listings.ts` requiring either clean local asset paths (`/src/assets/`, `/assets/` without `..`) or public `https://` URLs with no embedded credentials, blocking loopback, link-local (`169.254.0.0/16`), and private IPv4/IPv6 ranges.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated request enters `POST /api/partner/listings` (`server.ts:356`) | Dispatched to `listingService.createListing` |
| 2 | `validateSafePosterUrl` (`server/listings.ts:89`) parses protocol and IP prefix (`169.254.`) | Returns `false` and rejects request with HTTP `400 Bad Request` |

#### Conclusion
**Fix Verified** - Verified in `server/hackathonFlow.test.ts`; unsafe schemes and private/metadata network addresses are rejected at listing validation time.
