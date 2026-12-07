import {
  AREA_OPTIONS,
  type AreaOption,
  type EventItem,
  type TierPrices,
  type VenueLocationOption,
  type VenueType,
} from '../data/events.ts';

export type SeatStatus = 'available' | 'selected' | 'booked';

export interface SeatData {
  id: string;
  section: string;
  tierKey: string;
  row: string;
  price: number;
  status: SeatStatus;
  bookedByMe?: boolean;
  x: number;
  y: number;
  z: number;
  baseY: number;
  lookAt: [number, number, number];
}

export interface TierSummary {
  key: string;
  label: string;
  shortLabel: string;
  price: number;
}

export interface PricingResult {
  subtotal: number;
  bookingFee: number;
  total: number;
}

export type BookingPaymentStatus = 'paid_test' | 'demo' | 'cancelled' | 'redeemed';

export type EmailDeliveryStatus = 'sent' | 'not_configured' | 'failed';

export type EmailProviderName = 'resend' | 'smtp' | 'webhook' | 'custom';

export interface EmailDeliveryInfo {
  status: EmailDeliveryStatus;
  maskedEmail?: string;
  provider?: EmailProviderName;
  sentAt?: string;
  messageId?: string;
  error?: string;
}

export type PaymentMethodType =
  | 'upi'
  | 'card'
  | 'netbanking'
  | 'wallet'
  | 'emi'
  | 'paylater'
  | 'razorpay';

export interface ConfirmedBooking {
  bookingId: string;
  eventId: string;
  eventTitle: string;
  eventDateLabel?: string;
  venueId?: string;
  venueName: string;
  venueAreaTag?: string;
  venueType: VenueType;
  showtime: string;
  seats: SeatData[];
  pricing: PricingResult;
  customerName?: string;
  customerEmail?: string;
  verifiedPhoneMasked?: string;
  passSignature?: string;
  qrVerificationToken?: string;
  paymentMethod?: PaymentMethodType;
  paymentStatus?: BookingPaymentStatus;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  emailDelivery?: EmailDeliveryInfo;
  isDemo?: boolean;
  cancelledAt?: string;
  redeemedAt?: string;
  createdAt: string;
}

export function maskEmailAddress(rawEmail?: string): string {
  if (typeof rawEmail !== 'string') return '';
  const clean = rawEmail.trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return '';
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (!domain) return '';
  const visible = local.length >= 2 ? local.slice(0, 2) : local.slice(0, 1);
  return `${visible}***@${domain}`;
}

export interface CustomerDetailsInput {
  fullName: string;
  mobile: string;
  email: string;
}

export interface CustomerValidationErrors {
  fullName?: string;
  mobile?: string;
  email?: string;
}

export const CITY_SUGGESTIONS = [
  'Pune',
  'Mumbai',
  'Andheri, Mumbai',
  'Bandra, Mumbai',
  'Bengaluru',
  'Delhi NCR',
];

export function resolveAreaFromCityInput(rawCity: string): AreaOption {
  const q = rawCity.trim().toLowerCase();
  if (!q) return AREA_OPTIONS[0];
  if (q.includes('pune') || q.includes('deccan') || q.includes('hinjewadi') || q.includes('balewadi') || q.includes('shivajinagar')) {
    return AREA_OPTIONS.find((a) => a.id === 'pune-deccan') ?? AREA_OPTIONS[0];
  }
  if (q.includes('andheri') || q.includes('juhu') || q.includes('versova')) {
    return AREA_OPTIONS.find((a) => a.id === 'mumbai-andheri') ?? AREA_OPTIONS[0];
  }
  if (q.includes('bengaluru') || q.includes('bangalore') || q.includes('indiranagar') || q.includes('koramangala')) {
    return AREA_OPTIONS.find((a) => a.id === 'bengaluru-indiranagar') ?? AREA_OPTIONS[0];
  }
  if (q.includes('delhi') || q.includes('ncr') || q.includes('saket') || q.includes('noida') || q.includes('gurgaon')) {
    return AREA_OPTIONS.find((a) => a.id === 'delhi-saket') ?? AREA_OPTIONS[0];
  }
  return AREA_OPTIONS[0];
}

export function venueMatchesCityQuery(venue: VenueLocationOption, cityQuery: string): boolean {
  const tokens = cityQuery
    .trim()
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((t) => t.length >= 2 && t !== 'ncr');
  if (tokens.length === 0) return true;
  const hay = `${venue.name} ${venue.areaTag}`.toLowerCase();
  return tokens.some((tok) => hay.includes(tok));
}

export function eventMatchesCityQuery(event: EventItem, cityQuery: string): boolean {
  const clean = cityQuery.trim();
  if (!clean) return true;
  if (event.city.toLowerCase().includes(clean.toLowerCase())) return true;
  return event.venues.some((v) => venueMatchesCityQuery(v, clean));
}

export function validateCustomerName(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Full name is required.' };
  }
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length < 2) {
    return { valid: false, value: clean, error: 'Enter your full name (at least 2 characters).' };
  }
  if (clean.length > 80) {
    return { valid: false, value: clean, error: 'Full name must be 80 characters or fewer.' };
  }
  if (!/^[\p{L}\p{M} .'-]+$/u.test(clean)) {
    return { valid: false, value: clean, error: 'Full name contains invalid characters.' };
  }
  return { valid: true, value: clean };
}

export function validateIndianMobile(raw: unknown): {
  valid: boolean;
  e164: string;
  masked: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, e164: '', masked: '', error: 'Mobile number is required.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, e164: '', masked: '', error: 'Indian mobile number is required.' };
  }
  const compact = trimmed.replace(/[\s()-]/g, '');
  let tenDigits = '';
  if (/^[6-9]\d{9}$/.test(compact)) {
    tenDigits = compact;
  } else if (/^\+91[6-9]\d{9}$/.test(compact)) {
    tenDigits = compact.slice(3);
  } else if (/^91[6-9]\d{9}$/.test(compact)) {
    tenDigits = compact.slice(2);
  } else if (/^0[6-9]\d{9}$/.test(compact)) {
    tenDigits = compact.slice(1);
  } else {
    return {
      valid: false,
      e164: '',
      masked: '',
      error: 'Enter a valid 10-digit Indian mobile number starting with 6–9 (e.g. 9876543210).',
    };
  }
  const e164 = `+91${tenDigits}`;
  const masked = `+91 •••••${tenDigits.slice(-4)}`;
  return { valid: true, e164, masked };
}

export function validateCustomerEmail(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Email address is required.' };
  }
  const clean = raw.trim().toLowerCase();
  if (!clean) {
    return { valid: false, value: '', error: 'Email address is required for ticket delivery.' };
  }
  if (clean.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)) {
    return { valid: false, value: clean, error: 'Enter a valid email address (e.g. name@domain.com).' };
  }
  return { valid: true, value: clean };
}

export function validateCustomerDetails(input: CustomerDetailsInput): {
  valid: boolean;
  errors: CustomerValidationErrors;
  normalized: { fullName: string; mobileE164: string; maskedMobile: string; email: string };
} {
  const nameCheck = validateCustomerName(input.fullName);
  const mobileCheck = validateIndianMobile(input.mobile);
  const emailCheck = validateCustomerEmail(input.email);
  const errors: CustomerValidationErrors = {};
  if (!nameCheck.valid) errors.fullName = nameCheck.error;
  if (!mobileCheck.valid) errors.mobile = mobileCheck.error;
  if (!emailCheck.valid) errors.email = emailCheck.error;
  return {
    valid: nameCheck.valid && mobileCheck.valid && emailCheck.valid,
    errors,
    normalized: {
      fullName: nameCheck.value,
      mobileE164: mobileCheck.e164,
      maskedMobile: mobileCheck.masked,
      email: emailCheck.value,
    },
  };
}

export interface NearbyVenueItem extends VenueLocationOption {
  distanceKm: number;
}

const TIER_PRIORITY_MAP = new Map<string, number>([
  ['club', 0],
  ['lower', 0],
  ['vip', 1],
  ['recliner', 1],
  ['standard', 2],
  ['upper', 2],
]);

function readAreaDistance(distanceMap: Record<string, number>, areaId: string): number {
  const matched = Object.entries(distanceMap).find(([key]) => key === areaId);
  return matched ? matched[1] : 5.0;
}

export function getAreaOption(areaId: string): AreaOption {
  return AREA_OPTIONS.find((a) => a.id === areaId) ?? AREA_OPTIONS[0];
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function detectNearestAreaFromCoords(
  lat: number,
  lng: number
): { area: AreaOption; distanceKm: number } {
  let best = AREA_OPTIONS[0];
  let bestDist = Infinity;
  for (const area of AREA_OPTIONS) {
    const d = haversineKm(lat, lng, area.lat, area.lng);
    if (d < bestDist) {
      bestDist = d;
      best = area;
    }
  }
  return { area: best, distanceKm: Number(bestDist.toFixed(1)) };
}

export function getVenueLowestPrice(venue: VenueLocationOption, fallback: number): number {
  if (!venue.tierPrices) return fallback;
  return Math.min(venue.tierPrices.front, venue.tierPrices.mid, venue.tierPrices.vip);
}

export function getEventLowestPrice(event: EventItem): number {
  if (!event.venues || event.venues.length === 0) return event.startingPrice;
  return Math.min(
    event.startingPrice,
    ...event.venues.map((v) => getVenueLowestPrice(v, event.startingPrice))
  );
}

export function getNearbyVenuesForEvent(
  event: EventItem,
  areaId: string,
  cityQuery?: string
): NearbyVenueItem[] {
  const cleanQuery = (cityQuery || '').trim();
  return [...event.venues]
    .map((v) => ({
      ...v,
      distanceKm: readAreaDistance(v.distanceKmByArea, areaId),
    }))
    .sort((a, b) => {
      if (cleanQuery) {
        const aMatch = venueMatchesCityQuery(a, cleanQuery) ? 0 : 1;
        const bMatch = venueMatchesCityQuery(b, cleanQuery) ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
      }
      return a.distanceKm - b.distanceKm;
    });
}

export function sortEventsByArea(
  events: ReadonlyArray<EventItem>,
  areaId: string,
  sortBy: 'nearest' | 'cheapest' = 'nearest',
  cityQuery?: string
): EventItem[] {
  return [...events].sort((a, b) => {
    const minA = getNearbyVenuesForEvent(a, areaId, cityQuery)[0]?.distanceKm ?? 99;
    const minB = getNearbyVenuesForEvent(b, areaId, cityQuery)[0]?.distanceKm ?? 99;
    if (sortBy === 'cheapest') {
      const priceDiff = getEventLowestPrice(a) - getEventLowestPrice(b);
      if (priceDiff !== 0) return priceDiff;
    }
    return minA - minB;
  });
}

export function formatINR(amount: number): string {
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

export function calculatePricing(seats: ReadonlyArray<Pick<SeatData, 'price'>>): PricingResult {
  const subtotal = seats.reduce((sum, seat) => sum + seat.price, 0);
  const bookingFee = Math.round(subtotal * 0.1);
  const total = subtotal + bookingFee;
  return { subtotal, bookingFee, total };
}

export function generateBookingId(prefix = 'MRD'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(randomBytes);
  let code = `${prefix}-`;
  for (const byte of randomBytes) {
    code += chars.charAt(byte % chars.length);
  }
  return code;
}

export function findBestAvailableSeat(seats: ReadonlyArray<SeatData>): SeatData | null {
  const available = seats.filter((s) => s.status === 'available');
  if (available.length === 0) return null;

  return [...available].sort((a, b) => {
    const tierA = TIER_PRIORITY_MAP.get(a.tierKey) ?? 3;
    const tierB = TIER_PRIORITY_MAP.get(b.tierKey) ?? 3;
    if (tierA !== tierB) return tierA - tierB;
    return Math.abs(a.x) - Math.abs(b.x);
  })[0];
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyDeterministicBookings(
  seats: SeatData[],
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  ratio = 0.2
): SeatData[] {
  const rng = mulberry32(hashSeed(seedKey));
  const order = seats.map((_, idx) => ({ idx, sortKey: rng() }));
  order.sort((a, b) => a.sortKey - b.sortKey);

  const count = Math.round(seats.length * ratio);
  for (let k = 0; k < count; k++) {
    const target = order.at(k);
    const seat = target ? seats.at(target.idx) : undefined;
    if (seat) {
      seat.status = 'booked';
    }
  }
  for (const seat of seats) {
    if (bookedIds.has(seat.id)) {
      seat.status = 'booked';
    }
  }
  return seats;
}

export function getVenueTiers(
  venueType: VenueType,
  customPrices?: TierPrices
): TierSummary[] {
  if (venueType === 'cinema') {
    return [
      { key: 'recliner', label: 'Royal Recliner', shortLabel: 'Recliner', price: customPrices?.vip ?? 950 },
      { key: 'club', label: 'Executive Club', shortLabel: 'Club', price: customPrices?.mid ?? 550 },
      { key: 'standard', label: 'Front Standard', shortLabel: 'Standard', price: customPrices?.front ?? 350 },
    ];
  }
  if (venueType === 'football') {
    return [
      { key: 'vip', label: 'Pitchside VIP', shortLabel: 'Pitch VIP', price: customPrices?.vip ?? 3200 },
      { key: 'lower', label: 'Lower Touchline', shortLabel: 'Lower', price: customPrices?.mid ?? 1500 },
      { key: 'upper', label: 'Upper Stand', shortLabel: 'Upper', price: customPrices?.front ?? 750 },
    ];
  }
  if (venueType === 'cricket') {
    return [
      { key: 'vip', label: 'VIP Pavilion', shortLabel: 'Pavilion VIP', price: customPrices?.vip ?? 4200 },
      { key: 'lower', label: 'Lower Oval Bowl', shortLabel: 'Lower Bowl', price: customPrices?.mid ?? 1800 },
      { key: 'upper', label: 'Upper Deck', shortLabel: 'Upper', price: customPrices?.front ?? 900 },
    ];
  }
  if (venueType === 'basketball') {
    return [
      { key: 'vip', label: 'Courtside VIP', shortLabel: 'Courtside', price: customPrices?.vip ?? 3600 },
      { key: 'lower', label: 'Lower Bowl', shortLabel: 'Lower', price: customPrices?.mid ?? 1600 },
      { key: 'upper', label: 'Upper Deck', shortLabel: 'Upper', price: customPrices?.front ?? 800 },
    ];
  }
  if (venueType === 'tennis') {
    return [
      { key: 'vip', label: 'Baseline VIP Box', shortLabel: 'Baseline VIP', price: customPrices?.vip ?? 4600 },
      { key: 'lower', label: 'Lower Center Court', shortLabel: 'Lower Bowl', price: customPrices?.mid ?? 2100 },
      { key: 'upper', label: 'Upper Canopy Ring', shortLabel: 'Upper Ring', price: customPrices?.front ?? 950 },
    ];
  }
  if (venueType === 'badminton') {
    return [
      { key: 'vip', label: 'Netline VIP', shortLabel: 'Netline VIP', price: customPrices?.vip ?? 3100 },
      { key: 'lower', label: 'Lower Court Bowl', shortLabel: 'Lower Bowl', price: customPrices?.mid ?? 1450 },
      { key: 'upper', label: 'Upper Deck', shortLabel: 'Upper', price: customPrices?.front ?? 700 },
    ];
  }
  if (venueType === 'volleyball') {
    return [
      { key: 'vip', label: 'Courtside VIP', shortLabel: 'Courtside', price: customPrices?.vip ?? 2700 },
      { key: 'lower', label: 'Lower Sideline', shortLabel: 'Lower', price: customPrices?.mid ?? 1250 },
      { key: 'upper', label: 'Upper Deck', shortLabel: 'Upper', price: customPrices?.front ?? 600 },
    ];
  }
  if (venueType === 'kabaddi') {
    return [
      { key: 'vip', label: 'Matside VIP', shortLabel: 'Matside VIP', price: customPrices?.vip ?? 3100 },
      { key: 'lower', label: 'Lower Raid Bowl', shortLabel: 'Lower Bowl', price: customPrices?.mid ?? 1400 },
      { key: 'upper', label: 'Upper Gallery', shortLabel: 'Upper', price: customPrices?.front ?? 650 },
    ];
  }
  return [
    { key: 'vip', label: 'VIP Floor', shortLabel: 'VIP', price: customPrices?.vip ?? 2500 },
    { key: 'lower', label: 'Lower Bowl', shortLabel: 'Lower', price: customPrices?.mid ?? 1200 },
    { key: 'upper', label: 'Upper Balcony', shortLabel: 'Upper', price: customPrices?.front ?? 600 },
  ];
}

export function getVenueCameraLabels(venueType: VenueType): {
  overview: string;
  front: string;
  sightline: string;
  focusTarget: [number, number, number];
} {
  if (venueType === 'cinema') {
    return {
      overview: 'Theater Overview',
      front: 'Screen Front',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 4.7, -14.8],
    };
  }
  if (venueType === 'football') {
    return {
      overview: 'Stadium Overview',
      front: 'Touchline View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 0.4, 0],
    };
  }
  if (venueType === 'cricket') {
    return {
      overview: 'Oval Sky View',
      front: '22-Yard Pitch View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 0.6, 0],
    };
  }
  if (venueType === 'basketball') {
    return {
      overview: 'Court Overview',
      front: 'Courtside View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 1.4, 0],
    };
  }
  if (venueType === 'tennis') {
    return {
      overview: 'Center Court View',
      front: 'Netline View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 0.9, 0],
    };
  }
  if (venueType === 'badminton') {
    return {
      overview: 'Shuttle Arena View',
      front: 'Net & Service View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 1.2, 0],
    };
  }
  if (venueType === 'volleyball') {
    return {
      overview: 'Court Overview',
      front: 'Attack Zone View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 1.5, 0],
    };
  }
  if (venueType === 'kabaddi') {
    return {
      overview: 'Raid Mat Overview',
      front: 'Matside View',
      sightline: 'View from Selected Seat',
      focusTarget: [0, 0.8, 0],
    };
  }
  return {
    overview: 'Full Arena View',
    front: 'Stage Front',
    sightline: 'View from Selected Seat',
    focusTarget: [0, 2.8, -13.5],
  };
}

function createCinemaRow(
  label: string,
  z: number,
  y: number,
  section: string,
  tierKey: string,
  price: number,
  wings: Array<[number, number, number]>
) {
  return { label, z, y, section, tierKey, price, wings };
}

function selectTargetSeatCount(seats: SeatData[], targetCount?: number): SeatData[] {
  if (typeof targetCount !== 'number' || !Number.isFinite(targetCount) || targetCount <= 0) {
    return seats;
  }
  const desired = Math.max(40, Math.min(400, Math.round(targetCount)));
  if (desired >= seats.length) {
    return seats;
  }
  const picked: SeatData[] = [];
  for (let k = 0; k < desired; k++) {
    const idx = Math.min(seats.length - 1, Math.floor(((k + 0.5) * seats.length) / desired));
    picked.push(seats[idx]);
  }
  return picked;
}

function generateCinemaSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices,
  targetCount?: number
): SeatData[] {
  const screenFocus: [number, number, number] = [0, 4.7, -14.8];
  const stdP = customPrices?.front ?? 350;
  const clubP = customPrices?.mid ?? 550;
  const recP = customPrices?.vip ?? 950;
  const mult =
    typeof targetCount === 'number' && targetCount > 158
      ? Math.min(2.6, targetCount / 158)
      : 1;

  const scaleWings = (wings: Array<[number, number, number]>): Array<[number, number, number]> =>
    mult === 1
      ? wings
      : wings.map(([a, b, c]) => [a, b, Math.max(2, Math.ceil(c * mult))] as [number, number, number]);

  const frontWings = scaleWings([[-8.4, -5.8, 4], [-3.6, 3.6, 6], [5.8, 8.4, 4]]);
  const clubWings = scaleWings([[-9.2, -6.0, 4], [-4.5, 4.5, 8], [6.0, 9.2, 4]]);
  const recWings = scaleWings([[-9.2, -6.2, 3], [-4.2, 4.2, 6], [6.2, 9.2, 3]]);

  const rows = [
    createCinemaRow('A', -6.5, 0.35, 'Front Standard', 'standard', stdP, frontWings),
    createCinemaRow('B', -4.4, 0.85, 'Front Standard', 'standard', stdP, frontWings),
    createCinemaRow('C', -2.3, 1.35, 'Front Standard', 'standard', stdP, frontWings),
    createCinemaRow('D', 0.5, 2.15, 'Executive Club', 'club', clubP, clubWings),
    createCinemaRow('E', 2.6, 2.75, 'Executive Club', 'club', clubP, clubWings),
    createCinemaRow('F', 4.7, 3.35, 'Executive Club', 'club', clubP, clubWings),
    createCinemaRow('G', 6.8, 3.95, 'Executive Club', 'club', clubP, clubWings),
    createCinemaRow('H', 8.9, 4.55, 'Executive Club', 'club', clubP, clubWings),
    createCinemaRow('J', 12.1, 5.85, 'Royal Recliner', 'recliner', recP, recWings),
    createCinemaRow('K', 14.5, 6.65, 'Royal Recliner', 'recliner', recP, recWings),
    createCinemaRow('L', 16.9, 7.45, 'Royal Recliner', 'recliner', recP, recWings),
  ];

  const seats: SeatData[] = [];
  for (const r of rows) {
    let col = 1;
    for (const [startX, endX, cnt] of r.wings) {
      for (let i = 0; i < cnt; i++) {
        const t = cnt === 1 ? 0.5 : i / (cnt - 1);
        const x = startX + (endX - startX) * t;
        const curvedZ = r.z - x * x * 0.011;
        const id = `${r.label}${col++}`;
        seats.push({
          id,
          section: r.section,
          tierKey: r.tierKey,
          row: r.label,
          price: r.price,
          status: 'available',
          x,
          y: r.y,
          z: curvedZ,
          baseY: r.y,
          lookAt: [x * 0.18, screenFocus[1], screenFocus[2]],
        });
      }
    }
  }

  return applyDeterministicBookings(
    selectTargetSeatCount(seats, targetCount),
    seedKey,
    bookedIds,
    0.2
  );
}

function generateFootballSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices,
  targetCount?: number
): SeatData[] {
  const pitchFocus: [number, number, number] = [0, 1.8, 0];
  const vipP = customPrices?.vip ?? 3200;
  const lowerP = customPrices?.mid ?? 1500;
  const upperP = customPrices?.front ?? 750;
  const mult =
    typeof targetCount === 'number' && targetCount > 232
      ? Math.min(2.0, targetCount / 232)
      : 1;
  const scaleWing = (cnt: number) => (mult === 1 ? cnt : Math.ceil(cnt * mult));
  const seats: SeatData[] = [];

  const touchRows = [
    { label: 'A', distZ: 14.5, y: 0.75, section: 'Pitchside VIP', tierKey: 'vip', price: vipP, wingCount: scaleWing(6) },
    { label: 'B', distZ: 17.0, y: 1.9, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: scaleWing(7) },
    { label: 'C', distZ: 19.2, y: 2.95, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: scaleWing(7) },
    { label: 'D', distZ: 22.8, y: 5.2, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: scaleWing(8) },
    { label: 'E', distZ: 25.2, y: 6.45, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: scaleWing(8) },
  ];

  for (const side of [{ prefix: 'NTH', signZ: -1 }, { prefix: 'STH', signZ: 1 }]) {
    for (const r of touchRows) {
      let col = 1;
      for (const [minX, maxX] of [[-14.2, -1.6], [1.6, 14.2]]) {
        for (let i = 0; i < r.wingCount; i++) {
          const x = minX + (maxX - minX) * (i / Math.max(1, r.wingCount - 1));
          seats.push({
            id: `${side.prefix}-${r.label}${col++}`,
            section: r.section,
            tierKey: r.tierKey,
            row: r.label,
            price: r.price,
            status: 'available',
            x,
            y: r.y,
            z: side.signZ * r.distZ,
            baseY: r.y,
            lookAt: pitchFocus,
          });
        }
      }
    }
  }

  const goalRows = [
    { label: 'B', distX: 21.6, y: 1.9, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: scaleWing(5) },
    { label: 'C', distX: 23.8, y: 2.95, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: scaleWing(5) },
    { label: 'D', distX: 27.4, y: 5.2, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: scaleWing(6) },
    { label: 'E', distX: 29.8, y: 6.45, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: scaleWing(6) },
  ];

  for (const side of [{ prefix: 'WST', signX: -1 }, { prefix: 'EST', signX: 1 }]) {
    for (const r of goalRows) {
      let col = 1;
      for (const [minZ, maxZ] of [[-10.2, -1.5], [1.5, 10.2]]) {
        for (let i = 0; i < r.wingCount; i++) {
          const z = minZ + (maxZ - minZ) * (i / Math.max(1, r.wingCount - 1));
          seats.push({
            id: `${side.prefix}-${r.label}${col++}`,
            section: r.section,
            tierKey: r.tierKey,
            row: r.label,
            price: r.price,
            status: 'available',
            x: side.signX * r.distX,
            y: r.y,
            z,
            baseY: r.y,
            lookAt: pitchFocus,
          });
        }
      }
    }
  }

  return applyDeterministicBookings(
    selectTargetSeatCount(seats, targetCount),
    seedKey,
    bookedIds,
    0.2
  );
}

function generateCricketSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices,
  targetCount?: number
): SeatData[] {
  const pitchFocus: [number, number, number] = [0, 0.9, 0];
  const vipP = customPrices?.vip ?? 4200;
  const lowerP = customPrices?.mid ?? 1800;
  const upperP = customPrices?.front ?? 900;
  const mult =
    typeof targetCount === 'number' && targetCount > 240
      ? Math.min(1.65, targetCount / 240)
      : 1;
  const scaleCnt = (n: number) => (mult === 1 ? n : Math.ceil(n * mult));

  const rings = [
    { prefix: 'PAV', row: 'A', radius: 22.8, y: 1.15, section: 'VIP Pavilion', tierKey: 'vip', price: vipP, count: scaleCnt(36) },
    { prefix: 'LWR', row: 'B', radius: 25.0, y: 2.35, section: 'Lower Oval Bowl', tierKey: 'lower', price: lowerP, count: scaleCnt(44) },
    { prefix: 'LWR', row: 'C', radius: 27.3, y: 3.55, section: 'Lower Oval Bowl', tierKey: 'lower', price: lowerP, count: scaleCnt(48) },
    { prefix: 'UPR', row: 'D', radius: 30.8, y: 6.1, section: 'Upper Deck', tierKey: 'upper', price: upperP, count: scaleCnt(54) },
    { prefix: 'UPR', row: 'E', radius: 33.4, y: 7.5, section: 'Upper Deck', tierKey: 'upper', price: upperP, count: scaleCnt(58) },
  ];

  const seats: SeatData[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      // Leave narrow sightscreen walkways at true North/South (+Z/-Z), scaled to match true oval geometry (1.18 x 0.94)
      const angle = (i / ring.count) * Math.PI * 2 + 0.08;
      const x = Math.sin(angle) * ring.radius * 1.18;
      const z = Math.cos(angle) * ring.radius * 0.94;
      seats.push({
        id: `${ring.prefix}-${ring.row}${i + 1}`,
        section: ring.section,
        tierKey: ring.tierKey,
        row: ring.row,
        price: ring.price,
        status: 'available',
        x,
        y: ring.y,
        z,
        baseY: ring.y,
        lookAt: pitchFocus,
      });
    }
  }

  return applyDeterministicBookings(
    selectTargetSeatCount(seats, targetCount),
    seedKey,
    bookedIds,
    0.2
  );
}

function generateCourtSeats(
  venueType: 'basketball' | 'tennis' | 'badminton' | 'volleyball' | 'kabaddi',
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices,
  targetCount?: number
): SeatData[] {
  const courtFocus: [number, number, number] = [0, 1.4, 0];
  const tiers = getVenueTiers(venueType, customPrices);
  const vipTier = tiers.find((t) => t.key === 'vip') ?? tiers[0];
  const lowerTier = tiers.find((t) => t.key === 'lower') ?? tiers[1];
  const upperTier = tiers.find((t) => t.key === 'upper') ?? tiers[2];

  const mult =
    typeof targetCount === 'number' && targetCount > 192
      ? Math.min(2.2, targetCount / 192)
      : 1;
  const scaleWing = (cnt: number) => (mult === 1 ? cnt : Math.ceil(cnt * mult));
  const seats: SeatData[] = [];

  const sideRows = [
    { label: 'A', distZ: 10.4, y: 0.45, section: vipTier.label, tierKey: 'vip', price: vipTier.price, wingCount: scaleWing(6) },
    { label: 'B', distZ: 12.6, y: 1.5, section: lowerTier.label, tierKey: 'lower', price: lowerTier.price, wingCount: scaleWing(6) },
    { label: 'C', distZ: 14.7, y: 2.55, section: lowerTier.label, tierKey: 'lower', price: lowerTier.price, wingCount: scaleWing(7) },
    { label: 'D', distZ: 17.8, y: 4.5, section: upperTier.label, tierKey: 'upper', price: upperTier.price, wingCount: scaleWing(7) },
    { label: 'E', distZ: 20.0, y: 5.7, section: upperTier.label, tierKey: 'upper', price: upperTier.price, wingCount: scaleWing(8) },
  ];

  for (const side of [{ prefix: 'NTH', signZ: -1 }, { prefix: 'STH', signZ: 1 }]) {
    for (const r of sideRows) {
      let col = 1;
      for (const [minX, maxX] of [[-12.6, -1.2], [1.2, 12.6]]) {
        for (let i = 0; i < r.wingCount; i++) {
          const x = minX + (maxX - minX) * (i / Math.max(1, r.wingCount - 1));
          seats.push({
            id: `${side.prefix}-${r.label}${col++}`,
            section: r.section,
            tierKey: r.tierKey,
            row: r.label,
            price: r.price,
            status: 'available',
            x,
            y: r.y,
            z: side.signZ * r.distZ,
            baseY: r.y,
            lookAt: courtFocus,
          });
        }
      }
    }
  }

  const baseRows = [
    { label: 'A', distX: 16.0, y: 0.45, section: vipTier.label, tierKey: 'vip', price: vipTier.price, wingCount: scaleWing(3) },
    { label: 'B', distX: 18.2, y: 1.5, section: lowerTier.label, tierKey: 'lower', price: lowerTier.price, wingCount: scaleWing(4) },
    { label: 'C', distX: 20.3, y: 2.55, section: lowerTier.label, tierKey: 'lower', price: lowerTier.price, wingCount: scaleWing(4) },
    { label: 'D', distX: 23.4, y: 4.5, section: upperTier.label, tierKey: 'upper', price: upperTier.price, wingCount: scaleWing(5) },
  ];

  for (const side of [{ prefix: 'WST', signX: -1 }, { prefix: 'EST', signX: 1 }]) {
    for (const r of baseRows) {
      let col = 1;
      for (const [minZ, maxZ] of [[-7.6, -1.2], [1.2, 7.6]]) {
        for (let i = 0; i < r.wingCount; i++) {
          const z = minZ + (maxZ - minZ) * (i / Math.max(1, r.wingCount - 1));
          seats.push({
            id: `${side.prefix}-${r.label}${col++}`,
            section: r.section,
            tierKey: r.tierKey,
            row: r.label,
            price: r.price,
            status: 'available',
            x: side.signX * r.distX,
            y: r.y,
            z,
            baseY: r.y,
            lookAt: courtFocus,
          });
        }
      }
    }
  }

  return applyDeterministicBookings(
    selectTargetSeatCount(seats, targetCount),
    seedKey,
    bookedIds,
    0.2
  );
}

function generateShowSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices,
  targetCount?: number
): SeatData[] {
  const ARC_CENTER_Z = -9.5;
  const stageFocus: [number, number, number] = [0, 2.8, -13.5];
  const mult =
    typeof targetCount === 'number' && targetCount > 258
      ? Math.min(1.7, targetCount / 258)
      : 1;
  const sw = (c: number) => (mult === 1 ? c : Math.ceil(c * mult));

  const arenaTiers = [
    {
      key: 'vip',
      sectionName: 'VIP Floor',
      prefix: 'VIP',
      price: customPrices?.vip ?? 2500,
      rows: [
        { label: 'A', radius: 9.6, y: 0.24 },
        { label: 'B', radius: 11.5, y: 0.6 },
        { label: 'C', radius: 13.4, y: 0.96 },
      ],
      wings: [
        { startDeg: -66, endDeg: -26, count: sw(5) },
        { startDeg: -20, endDeg: 20, count: sw(8) },
        { startDeg: 26, endDeg: 66, count: sw(5) },
      ],
    },
    {
      key: 'lower',
      sectionName: 'Lower Bowl',
      prefix: 'LWR',
      price: customPrices?.mid ?? 1200,
      rows: [
        { label: 'A', radius: 17.4, y: 2.35 },
        { label: 'B', radius: 19.5, y: 3.3 },
        { label: 'C', radius: 21.6, y: 4.25 },
        { label: 'D', radius: 23.7, y: 5.2 },
      ],
      wings: [
        { startDeg: -66, endDeg: -26, count: sw(7) },
        { startDeg: -20, endDeg: 20, count: sw(10) },
        { startDeg: 26, endDeg: 66, count: sw(7) },
      ],
    },
    {
      key: 'upper',
      sectionName: 'Upper Balcony',
      prefix: 'UPR',
      price: customPrices?.front ?? 600,
      rows: [
        { label: 'A', radius: 28.2, y: 8.2 },
        { label: 'B', radius: 30.5, y: 9.4 },
        { label: 'C', radius: 32.8, y: 10.6 },
        { label: 'D', radius: 35.1, y: 11.8 },
      ],
      wings: [
        { startDeg: -66, endDeg: -26, count: sw(8) },
        { startDeg: -20, endDeg: 20, count: sw(11) },
        { startDeg: 26, endDeg: 66, count: sw(8) },
      ],
    },
  ];

  const seats: SeatData[] = [];
  for (const tier of arenaTiers) {
    for (const row of tier.rows) {
      let col = 1;
      for (const wing of tier.wings) {
        for (let i = 0; i < wing.count; i++) {
          const t = wing.count === 1 ? 0.5 : i / (wing.count - 1);
          const deg = wing.startDeg + (wing.endDeg - wing.startDeg) * t;
          const rad = (deg * Math.PI) / 180;
          seats.push({
            id: `${tier.prefix}-${row.label}${col++}`,
            section: tier.sectionName,
            tierKey: tier.key,
            row: row.label,
            price: tier.price,
            status: 'available',
            x: Math.sin(rad) * row.radius,
            y: row.y,
            z: ARC_CENTER_Z + Math.cos(rad) * row.radius,
            baseY: row.y,
            lookAt: stageFocus,
          });
        }
      }
    }
  }

  return applyDeterministicBookings(
    selectTargetSeatCount(seats, targetCount),
    seedKey,
    bookedIds,
    0.2
  );
}

export function generateVenueSeats(
  venueType: VenueType,
  seedKey: string,
  bookedIds: ReadonlySet<string> = new Set(),
  customPrices?: TierPrices,
  seatCount?: number
): SeatData[] {
  if (venueType === 'cinema') {
    return generateCinemaSeats(seedKey, bookedIds, customPrices, seatCount);
  }
  if (venueType === 'football') {
    return generateFootballSeats(seedKey, bookedIds, customPrices, seatCount);
  }
  if (venueType === 'cricket') {
    return generateCricketSeats(seedKey, bookedIds, customPrices, seatCount);
  }
  if (
    venueType === 'basketball' ||
    venueType === 'tennis' ||
    venueType === 'badminton' ||
    venueType === 'volleyball' ||
    venueType === 'kabaddi'
  ) {
    return generateCourtSeats(venueType, seedKey, bookedIds, customPrices, seatCount);
  }
  return generateShowSeats(seedKey, bookedIds, customPrices, seatCount);
}
