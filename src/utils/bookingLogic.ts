import {
  AREA_OPTIONS,
  type AreaOption,
  type EventItem,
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
      distanceKm: v.distanceKmByArea[areaId] ?? 5.0,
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
  let code = `${prefix}-`;
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function findBestAvailableSeat(seats: ReadonlyArray<SeatData>): SeatData | null {
  const available = seats.filter((s) => s.status === 'available');
  if (available.length === 0) return null;

  // Prefer mid-tier/center seats with clean central sightlines
  const tierPriority: Record<string, number> = {
    club: 0,
    lower: 0,
    vip: 1,
    recliner: 1,
    standard: 2,
    upper: 2,
  };

  return [...available].sort((a, b) => {
    const tierDiff = (tierPriority[a.tierKey] ?? 3) - (tierPriority[b.tierKey] ?? 3);
    if (tierDiff !== 0) return tierDiff;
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

function applyDeterministicBookings(seats: SeatData[], seedKey: string, ratio = 0.2): SeatData[] {
  const rng = mulberry32(hashSeed(seedKey));
  const indices = seats.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const count = Math.round(seats.length * ratio);
  for (let k = 0; k < count; k++) {
    seats[indices[k]].status = 'booked';
  }
  return seats;
}

export function getVenueTiers(venueType: VenueType): TierSummary[] {
  if (venueType === 'cinema') {
    return [
      { key: 'recliner', label: 'Royal Recliner', shortLabel: 'Recliner', price: 950 },
      { key: 'club', label: 'Executive Club', shortLabel: 'Club', price: 550 },
      { key: 'standard', label: 'Front Standard', shortLabel: 'Standard', price: 350 },
    ];
  }
  if (venueType === 'football') {
    return [
      { key: 'vip', label: 'Pitchside VIP', shortLabel: 'Pitch VIP', price: 3200 },
      { key: 'lower', label: 'Lower Touchline', shortLabel: 'Lower', price: 1500 },
      { key: 'upper', label: 'Upper Stand', shortLabel: 'Upper', price: 750 },
    ];
  }
  return [
    { key: 'vip', label: 'VIP Floor', shortLabel: 'VIP', price: 2500 },
    { key: 'lower', label: 'Lower Bowl', shortLabel: 'Lower', price: 1200 },
    { key: 'upper', label: 'Upper Balcony', shortLabel: 'Upper', price: 600 },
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

export function generateVenueSeats(
  venueType: VenueType,
  seedKey: string,
  bookedIds: ReadonlySet<string> = new Set()
): SeatData[] {
  const seats: SeatData[] = [];

  if (venueType === 'cinema') {
    const screenFocus: [number, number, number] = [0, 4.7, -14.8];
    const rows = [
      // Front Standard (3 rows × 14 seats = 42)
      { label: 'A', z: -6.5, y: 0.35, section: 'Front Standard', tierKey: 'standard', price: 350, blocks: [-8.4, -5.8, -4.4, -1.8, 1.8, 4.4, 5.8, 8.4], counts: [4, 6, 4] },
      { label: 'B', z: -4.4, y: 0.85, section: 'Front Standard', tierKey: 'standard', price: 350, blocks: [-8.4, -5.8, -4.4, -1.8, 1.8, 4.4, 5.8, 8.4], counts: [4, 6, 4] },
      { label: 'C', z: -2.3, y: 1.35, section: 'Front Standard', tierKey: 'standard', price: 350, blocks: [-8.4, -5.8, -4.4, -1.8, 1.8, 4.4, 5.8, 8.4], counts: [4, 6, 4] },
      // Executive Club (5 rows × 16 seats = 80)
      { label: 'D', z: 0.5, y: 2.15, section: 'Executive Club', tierKey: 'club', price: 550, blocks: [-9.2, -6.0, -4.5, 4.5, 6.0, 9.2], counts: [4, 8, 4] },
      { label: 'E', z: 2.6, y: 2.75, section: 'Executive Club', tierKey: 'club', price: 550, blocks: [-9.2, -6.0, -4.5, 4.5, 6.0, 9.2], counts: [4, 8, 4] },
      { label: 'F', z: 4.7, y: 3.35, section: 'Executive Club', tierKey: 'club', price: 550, blocks: [-9.2, -6.0, -4.5, 4.5, 6.0, 9.2], counts: [4, 8, 4] },
      { label: 'G', z: 6.8, y: 3.95, section: 'Executive Club', tierKey: 'club', price: 550, blocks: [-9.2, -6.0, -4.5, 4.5, 6.0, 9.2], counts: [4, 8, 4] },
      { label: 'H', z: 8.9, y: 4.55, section: 'Executive Club', tierKey: 'club', price: 550, blocks: [-9.2, -6.0, -4.5, 4.5, 6.0, 9.2], counts: [4, 8, 4] },
      // Royal Recliner Balcony (3 rows × 12 seats = 36) -> Total = 158 seats
      { label: 'J', z: 12.1, y: 5.85, section: 'Royal Recliner', tierKey: 'recliner', price: 950, blocks: [-9.2, -6.2, -4.2, 4.2, 6.2, 9.2], counts: [3, 6, 3] },
      { label: 'K', z: 14.5, y: 6.65, section: 'Royal Recliner', tierKey: 'recliner', price: 950, blocks: [-9.2, -6.2, -4.2, 4.2, 6.2, 9.2], counts: [3, 6, 3] },
      { label: 'L', z: 16.9, y: 7.45, section: 'Royal Recliner', tierKey: 'recliner', price: 950, blocks: [-9.2, -6.2, -4.2, 4.2, 6.2, 9.2], counts: [3, 6, 3] },
    ];

    for (const r of rows) {
      let col = 1;
      const wings: Array<[number, number, number]> =
        r.blocks.length === 8
          ? [
              [r.blocks[0], r.blocks[1], r.counts[0]],
              [r.blocks[2], r.blocks[4], r.counts[1]],
              [r.blocks[5], r.blocks[7], r.counts[2]],
            ]
          : [
              [r.blocks[0], r.blocks[1], r.counts[0]],
              [r.blocks[2], r.blocks[3], r.counts[1]],
              [r.blocks[4], r.blocks[5], r.counts[2]],
            ];

      // Normalize front-row center span cleanly across (-3.8 to +3.8)
      if (r.blocks.length === 8) {
        wings[1] = [-3.6, 3.6, r.counts[1]];
        wings[2] = [5.8, 8.4, r.counts[2]];
      }

      for (const [startX, endX, cnt] of wings) {
        for (let i = 0; i < cnt; i++) {
          const t = cnt === 1 ? 0.5 : i / (cnt - 1);
          const x = startX + (endX - startX) * t;
          // Gentle theater arc matching the curved IMAX screen
          const curvedZ = r.z - (x * x) * 0.011;
          const id = `${r.label}${col++}`;
          seats.push({
            id,
            section: r.section,
            tierKey: r.tierKey,
            row: r.label,
            price: r.price,
            status: bookedIds.has(id) ? 'booked' : 'available',
            x,
            y: r.y,
            z: curvedZ,
            baseY: r.y,
            lookAt: [x * 0.18, screenFocus[1], screenFocus[2]],
          });
        }
      }
    }

    applyDeterministicBookings(seats, seedKey, 0.2);
    for (const s of seats) {
      if (bookedIds.has(s.id)) s.status = 'booked';
    }
    return seats;
  }

  if (venueType === 'football') {
    const pitchFocus: [number, number, number] = [0, 1.8, 0];

    // Touchline Stands: North (z < 0) and South (z > 0)
    // Each side: 1 VIP row (14 seats) + 3 Lower rows (16 seats) + 3 Upper rows (18 seats) = 116 per side?
    // Let's keep spacing spacious & crisp:
    // North & South sides:
    //   VIP row (A): 12 seats (left 6 + aisle + right 6)
    //   Lower rows (B, C): 14 seats each (left 7 + aisle + right 7)
    //   Upper rows (D, E): 16 seats each (left 8 + aisle + right 8)
    //   => 72 seats per touchline side = 144 seats
    // East & West Goal-End Stands:
    //   Lower rows (B, C): 10 seats each (5 + aisle + 5)
    //   Upper rows (D, E): 12 seats each (6 + aisle + 6)
    //   => 44 seats per goal end = 88 seats
    // Total football stadium seats = 144 + 88 = 232 individual 3D seats!

    const touchSides = [
      { prefix: 'NTH', signZ: -1 },
      { prefix: 'STH', signZ: 1 },
    ];

    const touchRows = [
      { label: 'A', distZ: 14.5, y: 0.75, section: 'Pitchside VIP', tierKey: 'vip', price: 3200, wingCount: 6 },
      { label: 'B', distZ: 17.0, y: 1.9, section: 'Lower Touchline', tierKey: 'lower', price: 1500, wingCount: 7 },
      { label: 'C', distZ: 19.2, y: 2.95, section: 'Lower Touchline', tierKey: 'lower', price: 1500, wingCount: 7 },
      { label: 'D', distZ: 22.8, y: 5.2, section: 'Upper Stand', tierKey: 'upper', price: 750, wingCount: 8 },
      { label: 'E', distZ: 25.2, y: 6.45, section: 'Upper Stand', tierKey: 'upper', price: 750, wingCount: 8 },
    ];

    for (const side of touchSides) {
      for (const r of touchRows) {
        let col = 1;
        const wings: Array<[number, number]> = [
          [-14.2, -1.6],
          [1.6, 14.2],
        ];
        for (const [minX, maxX] of wings) {
          for (let i = 0; i < r.wingCount; i++) {
            const t = i / (r.wingCount - 1);
            const x = minX + (maxX - minX) * t;
            const z = side.signZ * r.distZ;
            const id = `${side.prefix}-${r.label}${col++}`;
            seats.push({
              id,
              section: r.section,
              tierKey: r.tierKey,
              row: r.label,
              price: r.price,
              status: bookedIds.has(id) ? 'booked' : 'available',
              x,
              y: r.y,
              z,
              baseY: r.y,
              lookAt: pitchFocus,
            });
          }
        }
      }
    }

    const goalSides = [
      { prefix: 'WST', signX: -1 },
      { prefix: 'EST', signX: 1 },
    ];

    const goalRows = [
      { label: 'B', distX: 21.6, y: 1.9, section: 'Lower Touchline', tierKey: 'lower', price: 1500, wingCount: 5 },
      { label: 'C', distX: 23.8, y: 2.95, section: 'Lower Touchline', tierKey: 'lower', price: 1500, wingCount: 5 },
      { label: 'D', distX: 27.4, y: 5.2, section: 'Upper Stand', tierKey: 'upper', price: 750, wingCount: 6 },
      { label: 'E', distX: 29.8, y: 6.45, section: 'Upper Stand', tierKey: 'upper', price: 750, wingCount: 6 },
    ];

    for (const side of goalSides) {
      for (const r of goalRows) {
        let col = 1;
        const wings: Array<[number, number]> = [
          [-10.2, -1.5],
          [1.5, 10.2],
        ];
        for (const [minZ, maxZ] of wings) {
          for (let i = 0; i < r.wingCount; i++) {
            const t = i / (r.wingCount - 1);
            const z = minZ + (maxZ - minZ) * t;
            const x = side.signX * r.distX;
            const id = `${side.prefix}-${r.label}${col++}`;
            seats.push({
              id,
              section: r.section,
              tierKey: r.tierKey,
              row: r.label,
              price: r.price,
              status: bookedIds.has(id) ? 'booked' : 'available',
              x,
              y: r.y,
              z,
              baseY: r.y,
              lookAt: pitchFocus,
            });
          }
        }
      }
    }

    applyDeterministicBookings(seats, seedKey, 0.2);
    for (const s of seats) {
      if (bookedIds.has(s.id)) s.status = 'booked';
    }
    return seats;
  }

  // 'show' — 3D Concert Arena (258 curved tiered seats)
  const ARC_CENTER_Z = -9.5;
  const stageFocus: [number, number, number] = [0, 2.8, -13.5];

  const arenaTiers = [
    {
      key: 'vip',
      sectionName: 'VIP Floor',
      prefix: 'VIP',
      price: 2500,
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
      price: 1200,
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
      price: 600,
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

  for (const tier of arenaTiers) {
    for (const row of tier.rows) {
      let col = 1;
      for (const wing of tier.wings) {
        for (let i = 0; i < wing.count; i++) {
          const t = wing.count === 1 ? 0.5 : i / (wing.count - 1);
          const deg = wing.startDeg + (wing.endDeg - wing.startDeg) * t;
          const rad = (deg * Math.PI) / 180;
          const x = Math.sin(rad) * row.radius;
          const z = ARC_CENTER_Z + Math.cos(rad) * row.radius;
          const y = row.y;
          const id = `${tier.prefix}-${row.label}${col++}`;
          seats.push({
            id,
            section: tier.sectionName,
            tierKey: tier.key,
            row: row.label,
            price: tier.price,
            status: bookedIds.has(id) ? 'booked' : 'available',
            x,
            y,
            z,
            baseY: y,
            lookAt: stageFocus,
          });
        }
      }
    }
  }

  applyDeterministicBookings(seats, seedKey, 0.2);
  for (const s of seats) {
    if (bookedIds.has(s.id)) s.status = 'booked';
  }
  return seats;
}
