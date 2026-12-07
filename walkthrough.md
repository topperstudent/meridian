# Security Summary

**Reviewed Files**: 26  
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Client-Trusted Payment & Direct Booking State | `src/components/SecureCheckoutModal.tsx` | 217 | Bookings previously relied on simplified verification without an authoritative order-lock lifecycle, Razorpay HMAC verification, or clear test/demo labeling. | High | Fixed | Implemented server-side order creation (`createRazorpayOrder`), HMAC-SHA256 signature verification (`verifyRazorpayPayment`) using `crypto.timingSafeEqual`, and explicit `DEMO · TEST MODE` labeling for sandbox/offline fallbacks. |
| Direct Payment-Bypass Endpoints Left Open | `server.ts` | 622 | Legacy `/api/bookings/confirm` and `/api/bookings/direct` HTTP routes could reserve seats without going through Razorpay order verification. | High | Fixed | Disabled both HTTP payment-bypass endpoints (`403 Forbidden`), requiring all online reservations to complete Razorpay Checkout order + signature verification. |
| Race Conditions & Unbounded Seat Holds | `server/security.ts` | 750 | Concurrent checkouts needed explicit atomic seat holds with automatic expiration cleanup and server-side seat release when payments fail or cancel. | High | Fixed | Added `createSeatLock` (5-minute TTL), `releaseSeatLock`, automatic expiration sweeps (`purgeExpiredLocks`), slot-consistency validation on `lockId`, and atomic conflict checks returning `409 Conflict`. |
| Missing Customer Authorization on Booking Actions | `server/security.ts` | 1445 | Customer ticket lookups and cancellations lacked verified customer mobile session ownership checks. | High | Fixed | Issued signed `customerSessionToken` on `verifyOtp`, verified Bearer tokens in `requireCustomerAuth`, and enforced constant-time owner `phoneHash` comparison in `cancelBooking` (plus matching owner-only cancellation & `slotSeats` cleanup rules in `firestore.rules`). |
| Unbounded API & Spoofable IP Rate-Limit Surface | `server.ts` / `server/rateLimit.ts` | 102 | Express auth, OTP, and booking endpoints needed sliding-window rate limiting immune to spoofed `X-Forwarded-For` client headers. | Medium | Fixed | Added `SlidingWindowRateLimiter` across auth, OTP, booking, and QR verification routes (`qrRateLimit`), and scoped `trust proxy` strictly behind Vercel/explicit proxy deployment flags so direct callers cannot rotate `X-Forwarded-For` to bypass limits. |
| Missing Replay & Tampering Guards on Payment Callbacks & Webhooks | `server/security.ts` | 1000 | Payment verification and Razorpay webhooks needed idempotency tracking, amount-matching against server fare, and raw-body webhook HMAC checks. | High | Fixed | Added `processedPaymentIds` and `processedOrderIds` idempotency maps, server fare-amount validation (`expectedAmountPaise`), payment-method allowlisting, 10s outbound Razorpay API timeout (`AbortSignal.timeout`), and pre-JSON raw-body HMAC verification on `/api/payments/razorpay/webhook`. |
| Ticket Forgery, Missing Verification Token & QR PII Exposure | `server/security.ts` / `server.ts` | 638 | Digital passes needed opaque single-use verification tokens, required verification codes on QR lookup, and zero customer PII in public verification payloads. | Medium | Fixed | Enforced required `?code=` verification (`401`/`403`), removed `customerName` from `GET /api/bookings/verify/:bookingId`, propagated `eventDateLabel`, and tracked single-use entry redemption (`409 Conflict` on replay). |
| Permissive CORS & Frame-Header Conflict | `server.ts` / `vercel.json` | 44 | Origin validation needed a strict allowlist without wildcard preview domains, and `X-Frame-Options: SAMEORIGIN` conflicted with CSP `frame-ancestors`. | Medium | Fixed | Restricted `isAllowedOrigin` to exact host, localhost, AI Studio, and configured `FRONTEND_ORIGIN`/`VERCEL_URL` entries (`403` for untrusted origins), added `Access-Control-Max-Age: 600`, and removed conflicting `X-Frame-Options` from `vercel.json`. |
| Unvalidated External Poster URLs & Stale UI Locks | `server/listings.ts` | 89 | Optional `posterUrl` inputs needed validation against unsafe schemes or private network addresses, and `VenueBookingView.tsx` appended booked seats instead of replacing released locks. | Medium | Fixed | Added `isPlainRecord` and `validateSafePosterUrl` (blocking non-`https:`, credentials, localhost, and private IP ranges) and updated `VenueBookingView.tsx` to replace `serverBookedIds` authoritatively on SSE/refresh. |
| WebGL Context Resilience & Memory Leaks | `src/three/VenueViewport.tsx` | 210 | 3D scenes recreated shared geometries inside loops, lacked graceful WebGL failure fallback, and risked seat selection during pinch/drag gestures. | Medium | Fixed | Hoisted shared geometries across cinema/football/basketball builders, deduplicated disposal, wrapped WebGL initialization with `webglcontextlost` recovery and automatic 2D Seat Map fallback, and gated tap-to-select against multi-touch/orbit drag. |
| Firestore Schema Parity for Event Dates | `firestore.rules` | 85 | `Booking` documents needed strict `eventDateLabel` validation parity across schema, rules, and client writes. | Low | Fixed | Added optional `eventDateLabel` string (`<= 80` chars) and `'razorpay'` payment method allowlist entries across `firebase-blueprint.json`, `firestore.rules`, and `firestoreService.ts`. |

| Partner Payments Ledger & Cross-Tenant Isolation | `server/routes/partnerRoutes.ts` / `server/security.ts` | 99 | Partner organizations and admins needed revenue visibility without exposing customer emails/tokens or leaking another venue organizer's transactions. | High | Fixed | Added `GET /api/partner/payments` protected by `requirePartnerAuth`, filtering transactions strictly to `managedVenueIds` for partners (`admin` sees platform-wide) and omitting `customerEmail`, `customerName`, `phoneHash`, and QR pass secrets. |
| GitHub Publishing & Credential Hygiene | `server/security.ts` / `src/components/SecureCheckoutModal.tsx` | 122 | Hardcoded Razorpay Test Key IDs or secrets in source files could expose test/live credentials when pushing to GitHub. | High | Fixed | Removed all hardcoded Razorpay key fallbacks from client and server code, moved `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` strictly to gitignored `.env`, kept `.env.example` empty, and enforced an automated source-tree secret scan in `server/pentest.test.ts`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Payment Secrets & Env Config | `server/security.ts` / `.env` | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `OTP_HMAC_SECRET` are loaded strictly from gitignored `.env` / `process.env`; private secrets are never returned by API routes or committed to `.env.example`. |
| Customer Form & Server Input Validation | `src/utils/bookingLogic.ts` | Shared `validateCustomerDetails` strictly validates full name, 10-digit Indian mobile numbers starting `6–9`, and email syntax on both frontend inline forms and backend lock/order creation. |
| Firestore Access Isolation & Rules | `firestore.rules` | Enforces default-deny (`allow read, write: if false`), verified user/admin checks, owner-isolated booking queries, and owner-only booking cancellations (`paid_test`/`demo` -> `cancelled`) paired with `slotSeats` cleanup. |
| Client-Side & Server HTML XSS Prevention | `src/components/TicketPassModal.tsx` / `server/ticketHtml.ts` | Renders ticket details via escaped React JSX bindings and `escapeHtml` in server HTML templates, and escapes spreadsheet formula prefixes (`=`, `+`, `-`, `@`) on partner CSV exports. |
| Request Payload & Prototype Guard | `server.ts` | Uses `isPlainObject` checks across mutating JSON handlers to reject malformed array or primitive bodies and block prototype-pollution keys before reaching business logic. |

## PoC Verification

### Unverified or Tampered Payment Callback & Disabled Bypass Endpoints
#### Summary
| Field | Value |
|---|---|
| Issue Type | Payment Signature Tampering, Amount Manipulation & Direct Bypass Attempt |
| Impact | High |
| Affected File | `server/security.ts:1000`, `server.ts:622` |
| Test Scenario | Sending a forged 64-char `razorpaySignature` or tampered `clientAmountPaise: 100` (`₹1`) to `POST /api/payments/razorpay/verify`, or calling legacy `POST /api/bookings/direct` and `POST /api/bookings/confirm`. |

#### How It Was Fixed
`verifyRazorpayPayment` fetches the server-created `SeatLockRecord`, ignores client pricing when issuing orders, rejects mismatched `clientAmountPaise`, and verifies `${orderId}|${paymentId}` against `RAZORPAY_KEY_SECRET` using HMAC-SHA256 and `crypto.timingSafeEqual`. Legacy `/api/bookings/direct` and `/api/bookings/confirm` endpoints explicitly reject callers with HTTP `403`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Direct bypass request hits `POST /api/bookings/direct` or `/api/bookings/confirm` in `server.ts:623` | Immediately returns HTTP `403`; seats remain unbooked |
| 2 | Amount tamper hits `Math.round(payload.clientAmountPaise) !== expectedAmountPaise` in `server/security.ts` | Returns HTTP `400 Bad Request` before signature acceptance |
| 3 | Forged signature hits `!this.safeEqualHex(expectedSig, signature)` in `server/security.ts` | Returns HTTP `401 Unauthorized`; no ticket is issued |

#### Conclusion
**Fix Verified** - Verified programmatically across all 17 tests in `npx tsx --test src/utils/bookingLogic.test.ts server/listings.test.ts server/security.test.ts server/hackathonFlow.test.ts firestore.rules.test.ts`; neither forged callbacks, reduced amounts, nor legacy bypass calls can confirm bookings.

---

### Double-Booking Race, Lock Mismatch & Stale Failed/Expired Seat Locks
#### Summary
| Field | Value |
|---|---|
| Issue Type | Concurrent Seat Selection Race, Mismatched Lock & Lock Leak |
| Impact | High |
| Affected File | `server/security.ts:750` |
| Test Scenario | Two concurrent guests race via `Promise.all` for the same seat; a guest attempts to reuse a `lockId` on another slot; or payment fails/expires via TTL. |

#### How It Was Fixed
`createSeatLock` checks both `bookedSeatsBySlot` and `getActiveLockedSeatIdsForSlot` atomically before issuing a TTL-bounded lock. `createRazorpayOrder` verifies `lockId` matches the requested event, venue, and showtime (`400`), while failed payments and TTL expiry remove locks promptly.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Two concurrent `POST /api/bookings/lock` requests hit `server.ts:504` | Strictly 1 winner receives `201 Created` and 1 conflict receives `409 Conflict` |
| 2 | Reusing `lockId` against another event/venue/showtime hits `server/security.ts:852` | Returns HTTP `400 Bad Request` |
| 3 | `payment.failed` webhook or TTL expiration (`now > lock.expiresAt`) triggers cleanup | Lock is deleted; subsequent lock request succeeds with HTTP `201 Created` |

#### Conclusion
**Fix Verified** - Verified in `server/hackathonFlow.test.ts`; concurrent double-booking is blocked and cross-slot lock reuse is rejected.

---

### Cross-User Ticket Cancellation, Non-Spoofable Rate Limiting & Zero-PII QR Verify
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Object Ownership, Header-Spoofed Rate-Limit Bypass & QR PII Exposure |
| Impact | High |
| Affected File | `server/security.ts:1445`, `server.ts:102`, `server.ts:638` |
| Test Scenario | Customer B attempts to cancel Customer A's booking; an attacker rotates `X-Forwarded-For` headers against `/api/admin/auth/login`; or a scanner calls `/api/bookings/verify/:bookingId` without `?code=`. |

#### How It Was Fixed
`cancelBooking` enforces constant-time `phoneHash` ownership; `trust proxy` is scoped only to explicit proxy/Vercel deployments so direct clients cannot bypass `SlidingWindowRateLimiter` by rotating `X-Forwarded-For`; and `GET /api/bookings/verify/:bookingId` requires `?code=` (`401`/`403`) while omitting `customerName` from the response.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Customer B submits `POST /api/bookings/MRD-XXXXXX/cancel` (`server.ts:480`) | Mismatched `phoneHash` returns HTTP `403 Forbidden` |
| 2 | Repeated requests with rotating `X-Forwarded-For` headers hit `/api/admin/auth/login` | Rate limiter keys by socket IP and returns HTTP `429 Too Many Requests` |
| 3 | QR lookup omits `?code=` (`server.ts:638`) or supplies valid code | Missing code returns `401`; valid code returns `200` with `eventDateLabel` and no `customerName` |

#### Conclusion
**Fix Verified** - Verified in `server/hackathonFlow.test.ts`.

---

### Strict CORS Policy & Private Network URL Ingestion Guard
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin Access & Unsafe External URL Ingestion |
| Impact | Medium |
| Affected File | `server.ts:44`, `server/listings.ts:89` |
| Test Scenario | Requests from untrusted `.vercel.app`/`.run.app` origins hit `/api/catalog`, or an authenticated partner sends `posterUrl: "http://169.254.169.254/latest/meta-data/"`. |

#### How It Was Fixed
`isAllowedOrigin` permits only the exact request host, localhost, AI Studio, and configured `FRONTEND_ORIGIN`/`VERCEL_URL` origins, while `validateSafePosterUrl` blocks non-`https:`, embedded credentials, loopback, link-local, and private network addresses.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Untrusted origin sends `GET`/`OPTIONS` to `/api/catalog` (`server.ts:129`) | Rejected with HTTP `403 Forbidden` |
| 2 | Partner listing submits private metadata IP to `POST /api/partner/listings` | `validateSafePosterUrl` rejects request with HTTP `400 Bad Request` |

#### Conclusion
**Fix Verified** - Verified in `server/hackathonFlow.test.ts`.
