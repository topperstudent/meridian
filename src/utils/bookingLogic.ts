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

export interface ConfirmedBooking {
  bookingId: string;
  eventId: string;
  eventTitle: string;
  venueId?: string;
  venueName: string;
  venueAreaTag?: string;
  venueType: VenueType;
  showtime: string;
  seats: SeatData[];
  pricing: PricingResult;
  verifiedPhoneMasked?: string;
  passSignature?: string;
  paymentMethod?: 'upi' | 'card' | 'netbanking';
  createdAt: string;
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

export function getNearbyVenuesForEvent(
  event: EventItem,
  areaId: string
): NearbyVenueItem[] {
  return [...event.venues]
    .map((v) => ({
      ...v,
      distanceKm: readAreaDistance(v.distanceKmByArea, areaId),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export function sortEventsByArea(
  events: ReadonlyArray<EventItem>,
  areaId: string
): EventItem[] {
  return [...events].sort((a, b) => {
    const minA = getNearbyVenuesForEvent(a, areaId)[0]?.distanceKm ?? 99;
    const minB = getNearbyVenuesForEvent(b, areaId)[0]?.distanceKm ?? 99;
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

function generateCinemaSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices
): SeatData[] {
  const screenFocus: [number, number, number] = [0, 4.7, -14.8];
  const stdP = customPrices?.front ?? 350;
  const clubP = customPrices?.mid ?? 550;
  const recP = customPrices?.vip ?? 950;

  const frontWings: Array<[number, number, number]> = [[-8.4, -5.8, 4], [-3.6, 3.6, 6], [5.8, 8.4, 4]];
  const clubWings: Array<[number, number, number]> = [[-9.2, -6.0, 4], [-4.5, 4.5, 8], [6.0, 9.2, 4]];
  const recWings: Array<[number, number, number]> = [[-9.2, -6.2, 3], [-4.2, 4.2, 6], [6.2, 9.2, 3]];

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

  return applyDeterministicBookings(seats, seedKey, bookedIds, 0.2);
}

function generateFootballSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices
): SeatData[] {
  const pitchFocus: [number, number, number] = [0, 1.8, 0];
  const vipP = customPrices?.vip ?? 3200;
  const lowerP = customPrices?.mid ?? 1500;
  const upperP = customPrices?.front ?? 750;
  const seats: SeatData[] = [];

  const touchRows = [
    { label: 'A', distZ: 14.5, y: 0.75, section: 'Pitchside VIP', tierKey: 'vip', price: vipP, wingCount: 6 },
    { label: 'B', distZ: 17.0, y: 1.9, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: 7 },
    { label: 'C', distZ: 19.2, y: 2.95, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: 7 },
    { label: 'D', distZ: 22.8, y: 5.2, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: 8 },
    { label: 'E', distZ: 25.2, y: 6.45, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: 8 },
  ];

  for (const side of [{ prefix: 'NTH', signZ: -1 }, { prefix: 'STH', signZ: 1 }]) {
    for (const r of touchRows) {
      let col = 1;
      for (const [minX, maxX] of [[-14.2, -1.6], [1.6, 14.2]]) {
        for (let i = 0; i < r.wingCount; i++) {
          const x = minX + (maxX - minX) * (i / (r.wingCount - 1));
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
    { label: 'B', distX: 21.6, y: 1.9, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: 5 },
    { label: 'C', distX: 23.8, y: 2.95, section: 'Lower Touchline', tierKey: 'lower', price: lowerP, wingCount: 5 },
    { label: 'D', distX: 27.4, y: 5.2, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: 6 },
    { label: 'E', distX: 29.8, y: 6.45, section: 'Upper Stand', tierKey: 'upper', price: upperP, wingCount: 6 },
  ];

  for (const side of [{ prefix: 'WST', signX: -1 }, { prefix: 'EST', signX: 1 }]) {
    for (const r of goalRows) {
      let col = 1;
      for (const [minZ, maxZ] of [[-10.2, -1.5], [1.5, 10.2]]) {
        for (let i = 0; i < r.wingCount; i++) {
          const z = minZ + (maxZ - minZ) * (i / (r.wingCount - 1));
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

  return applyDeterministicBookings(seats, seedKey, bookedIds, 0.2);
}

function generateShowSeats(
  seedKey: string,
  bookedIds: ReadonlySet<string>,
  customPrices?: TierPrices
): SeatData[] {
  const ARC_CENTER_Z = -9.5;
  const stageFocus: [number, number, number] = [0, 2.8, -13.5];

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
        { startDeg: -66, endDeg: -26, count: 5 },
        { startDeg: -20, endDeg: 20, count: 8 },
        { startDeg: 26, endDeg: 66, count: 5 },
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
        { startDeg: -66, endDeg: -26, count: 7 },
        { startDeg: -20, endDeg: 20, count: 10 },
        { startDeg: 26, endDeg: 66, count: 7 },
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
        { startDeg: -66, endDeg: -26, count: 8 },
        { startDeg: -20, endDeg: 20, count: 11 },
        { startDeg: 26, endDeg: 66, count: 8 },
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

  return applyDeterministicBookings(seats, seedKey, bookedIds, 0.2);
}

export function generateVenueSeats(
  venueType: VenueType,
  seedKey: string,
  bookedIds: ReadonlySet<string> = new Set(),
  customPrices?: TierPrices
): SeatData[] {
  if (venueType === 'cinema') {
    return generateCinemaSeats(seedKey, bookedIds, customPrices);
  }
  if (venueType === 'football') {
    return generateFootballSeats(seedKey, bookedIds, customPrices);
  }
  return generateShowSeats(seedKey, bookedIds, customPrices);
}
