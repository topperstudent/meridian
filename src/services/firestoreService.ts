import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AREA_OPTIONS,
  type EventCategory,
  type EventItem,
  type TierPrices,
  type VenueLocationOption,
  type VenueStyleKey,
  type VenueType,
  type VenueVibeKey,
} from '../data/events';
import type { ManagedListingView, PartnerSession } from '../components/PartnerStudio';
import { ADMIN_EMAILS, db, handleFirestoreError, OperationType } from '../firebase';
import {
  generateVenueSeats,
  type ConfirmedBooking,
  type PaymentMethodType,
} from '../utils/bookingLogic';

export const FIREBASE_TOKEN_PREFIX = 'firebase.';

export function isFirebaseToken(token: string | null): boolean {
  return typeof token === 'string' && token.startsWith(FIREBASE_TOKEN_PREFIX);
}

interface FirestoreListingDoc {
  listingId: string;
  mode: 'new_event' | 'add_venue';
  existingEventId?: string;
  category: EventCategory;
  title: string;
  subtitle: string;
  venueId: string;
  venueName: string;
  areaId: string;
  areaTag: string;
  distanceKm: number;
  hallOrGround: string;
  features: string;
  vibe: VenueVibeKey;
  venueStyle?: VenueStyleKey;
  showtimes: string[];
  seatCount?: number;
  priceFront: number;
  priceMid: number;
  priceVip: number;
  status: 'live' | 'paused';
  ownerId: string;
  ownerName: string;
}

interface FirestoreBookingDoc {
  bookingId: string;
  userId: string;
  eventId: string;
  eventTitle: string;
  eventDateLabel?: string;
  venueId: string;
  venueName: string;
  venueAreaTag: string;
  venueType: VenueType;
  showtime: string;
  seatIds: string[];
  subtotal: number;
  bookingFee: number;
  total: number;
  paymentMethod: PaymentMethodType;
  passLabel: string;
  passSignature: string;
  customerName?: string;
  paymentStatus?: 'paid_test' | 'demo' | 'cancelled' | 'redeemed';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  qrVerificationToken?: string;
  cancelledAt?: string;
  redeemedAt?: string;
}

function sanitizeId(raw: string, fallback = 'id'): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return (clean || fallback).slice(0, 80);
}

function defaultPosterForCategory(category: EventCategory): string {
  if (category === 'Movies') return '/src/assets/images/hero_eetha_cinema_1796533406131.webp';
  if (category === 'Football') return '/src/assets/images/football_stadium_night_1796533408139.webp';
  if (category === 'Cricket' || category === 'Tennis' || category === 'Kabaddi') {
    return '/src/assets/images/concert_arena_show_1796533408837.webp';
  }
  if (category === 'Basketball' || category === 'Badminton' || category === 'Volleyball') {
    return '/src/assets/images/basketball_arena_night_1796548121549.jpg';
  }
  return '/src/assets/images/concert_arena_show_1796533408837.webp';
}

function categoryToVenueType(category: EventCategory): VenueType {
  if (category === 'Movies') return 'cinema';
  if (category === 'Football') return 'football';
  if (category === 'Cricket') return 'cricket';
  if (category === 'Basketball') return 'basketball';
  if (category === 'Tennis') return 'tennis';
  if (category === 'Badminton') return 'badminton';
  if (category === 'Volleyball') return 'volleyball';
  if (category === 'Kabaddi') return 'kabaddi';
  return 'show';
}

function toManagedListingView(docData: FirestoreListingDoc): ManagedListingView {
  return {
    venueId: docData.listingId,
    eventId:
      docData.mode === 'add_venue' && docData.existingEventId
        ? docData.existingEventId
        : `ev_${docData.listingId}`,
    eventTitle: docData.title,
    category: docData.category,
    venueType: categoryToVenueType(docData.category),
    venueName: docData.venueName,
    areaTag: docData.areaTag,
    hallOrGround: docData.hallOrGround,
    features: docData.features,
    vibe: docData.vibe,
    showtimes: docData.showtimes,
    ...(typeof docData.seatCount === 'number' ? { seatCount: docData.seatCount } : {}),
    tierPrices: {
      front: docData.priceFront,
      mid: docData.priceMid,
      vip: docData.priceVip,
    },
    status: docData.status,
    ownerId: docData.ownerId,
    ownerName: docData.ownerName,
    createdAt: 'Cloud Synced',
  };
}

export async function checkIsAdminUser(user: User): Promise<boolean> {
  if (user.email && ADMIN_EMAILS.has(user.email.toLowerCase()) && user.emailVerified) {
    return true;
  }
  const adminDocPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (err) {
    // Non-admin users might get permission-denied only if rules reject; handle safely
    if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
      return false;
    }
    handleFirestoreError(err, OperationType.GET, adminDocPath);
  }
}

export async function ensureFirebaseUserSession(
  user: User,
  customOrgName?: string
): Promise<PartnerSession> {
  const isAdmin = await checkIsAdminUser(user);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Organizer').slice(0, 80);
  const requestedOrg = (customOrgName || '').trim().slice(0, 64);
  const defaultOrg = isAdmin
    ? 'Meridian Platform Admin'
    : requestedOrg.length >= 2
    ? requestedOrg
    : `${displayName}'s Venues`.slice(0, 64);

  const userPath = `users/${user.uid}`;
  let finalOrg = defaultOrg;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        organizationName: defaultOrg,
        role: isAdmin ? 'admin' : 'partner',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data() as { organizationName?: string };
      if (requestedOrg.length >= 2 && requestedOrg !== data.organizationName) {
        await updateDoc(ref, {
          organizationName: requestedOrg,
          updatedAt: serverTimestamp(),
        });
        finalOrg = requestedOrg;
      } else if (typeof data.organizationName === 'string' && data.organizationName.length >= 2) {
        finalOrg = data.organizationName;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  return {
    partnerId: user.uid,
    organizationName: finalOrg,
    email: user.email || '',
    role: isAdmin ? 'admin' : 'partner',
  };
}

export async function fetchLiveFirestoreEvents(baseEvents: EventItem[]): Promise<EventItem[]> {
  const path = 'listings';
  let docs: FirestoreListingDoc[] = [];
  try {
    const q = query(collection(db, path), where('status', '==', 'live'), limit(50));
    const snap = await getDocs(q);
    docs = snap.docs.map((d) => d.data() as FirestoreListingDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }

  if (docs.length === 0) return baseEvents;

  const merged: EventItem[] = baseEvents.map((ev) => ({
    ...ev,
    venues: [...ev.venues],
  }));

  for (const item of docs) {
    const areaObj = AREA_OPTIONS.find((a) => a.id === item.areaId) ?? AREA_OPTIONS[0];
    const distanceKmByArea: Record<string, number> = Object.fromEntries(
      AREA_OPTIONS.map((a, idx) => [
        a.id,
        a.id === areaObj.id
          ? Number(item.distanceKm.toFixed(1))
          : Number((item.distanceKm + 6.5 + idx * 3.1).toFixed(1)),
      ])
    );

    const venueOpt: VenueLocationOption = {
      id: item.venueId,
      name: item.venueName,
      areaTag: item.areaTag,
      hallOrGround: item.hallOrGround,
      features: item.features,
      vibe: item.vibe,
      ...(item.venueStyle ? { venueStyle: item.venueStyle } : {}),
      distanceKmByArea,
      showtimes: item.showtimes,
      ...(typeof item.seatCount === 'number' ? { seatCount: item.seatCount } : {}),
      tierPrices: {
        front: item.priceFront,
        mid: item.priceMid,
        vip: item.priceVip,
      },
      ownerId: item.ownerId,
      ownerName: item.ownerName,
    };

    if (item.mode === 'add_venue' && item.existingEventId) {
      const target = merged.find((e) => e.id === item.existingEventId);
      if (target && !target.venues.some((v) => v.id === venueOpt.id)) {
        target.venues.unshift(venueOpt);
        target.startingPrice = Math.min(
          target.startingPrice,
          item.priceFront,
          item.priceMid,
          item.priceVip
        );
      }
    } else {
      const evId = `ev_${item.listingId}`;
      if (!merged.some((e) => e.id === evId)) {
        const venueType = categoryToVenueType(item.category);
        const minPrice = Math.min(item.priceFront, item.priceMid, item.priceVip);
        const parts = item.title.split(/\s+vs\s+/i);
        const matchMeta =
          venueType === 'football' ||
          venueType === 'basketball' ||
          venueType === 'cricket' ||
          venueType === 'tennis' ||
          venueType === 'badminton' ||
          venueType === 'volleyball' ||
          venueType === 'kabaddi'
            ? {
                competition:
                  venueType === 'basketball'
                    ? 'PRO HARDWOOD SERIES · LIVE FIXTURE'
                    : venueType === 'cricket'
                    ? 'CRICKET STADIUM SERIES · LIVE FIXTURE'
                    : venueType === 'tennis'
                    ? 'CENTER COURT TENNIS · LIVE MATCH'
                    : venueType === 'badminton'
                    ? 'BWF BADMINTON SERIES · SHOW COURT'
                    : venueType === 'volleyball'
                    ? 'PRO VOLLEYBALL · LIVE MATCH'
                    : venueType === 'kabaddi'
                    ? 'PRO KABADDI LEAGUE · LIVE RAID'
                    : 'MATCHDAY · FLOODLIGHT FIXTURE',
                homeTeam: (parts[0] || 'Home Squad').trim().slice(0, 28),
                awayTeam: (parts[1] || 'Visitors').trim().slice(0, 28),
                homeShort:
                  (parts[0] || 'HOME').replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'HOME',
                awayShort:
                  (parts[1] || 'AWAY').replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'AWAY',
                homeColor: venueType === 'badminton' ? '#059669' : '#0284c7',
                awayColor:
                  venueType === 'basketball' || venueType === 'volleyball'
                    ? '#ea580c'
                    : venueType === 'cricket'
                    ? '#eab308'
                    : '#e11d48',
              }
            : undefined;

        merged.unshift({
          id: evId,
          title: item.title,
          subtitle: item.subtitle || `Hosted by ${item.ownerName}`,
          category: item.category,
          venueType,
          venueName: item.venueName,
          city: areaObj.city,
          dateLabel: 'Live Cloud Listing · Dec 2026',
          showtimes: item.showtimes,
          image: defaultPosterForCategory(item.category),
          metaLine: `${item.category} · ${item.hallOrGround} · Listed by ${item.ownerName}`,
          startingPrice: minPrice,
          ownerId: item.ownerId,
          ownerName: item.ownerName,
          ...(venueType === 'cinema'
            ? {
                screenTheme: {
                  primary:
                    item.vibe === 'cobalt'
                      ? '#38bdf8'
                      : item.vibe === 'emerald'
                      ? '#10b981'
                      : '#f59e0b',
                  secondary: '#be123c',
                  label: `${item.title.toUpperCase().slice(0, 18)} · ${item.hallOrGround
                    .toUpperCase()
                    .slice(0, 10)}`,
                },
              }
            : {}),
          ...(matchMeta ? { matchMeta } : {}),
          venues: [venueOpt],
        });
      }
    }
  }

  return merged;
}

export async function fetchManagedFirestoreListings(
  session: PartnerSession
): Promise<ManagedListingView[]> {
  const path = 'listings';
  try {
    const q =
      session.role === 'admin'
        ? query(collection(db, path), limit(50))
        : query(collection(db, path), where('ownerId', '==', session.partnerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => toManagedListingView(d.data() as FirestoreListingDoc));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createFirestoreListing(
  session: PartnerSession,
  events: EventItem[],
  input: {
    mode: 'new_event' | 'add_venue';
    existingEventId?: string;
    category: EventCategory;
    title: string;
    subtitle: string;
    venueName: string;
    areaId: string;
    distanceKm: number;
    hallOrGround: string;
    features: string;
    vibe: VenueVibeKey;
    venueStyle?: VenueStyleKey;
    showtimes: string[];
    seatCount?: number;
    tierPrices: TierPrices;
  }
): Promise<{ listing: ManagedListingView; events: EventItem[] }> {
  const areaObj = AREA_OPTIONS.find((a) => a.id === input.areaId) ?? AREA_OPTIONS[0];
  const suffix = Math.random().toString(36).slice(2, 8);
  const listingId = sanitizeId(`lst_${input.venueName}_${suffix}`, `lst_${suffix}`);
  const venueId = listingId;

  const existingEv =
    input.mode === 'add_venue'
      ? events.find((e) => e.id === input.existingEventId)
      : undefined;
  const resolvedCategory: EventCategory = existingEv ? existingEv.category : input.category;
  const resolvedTitle = existingEv ? existingEv.title : input.title.trim().slice(0, 80);

  const cleanShowtimes = input.showtimes
    .map((s) => s.trim().slice(0, 24))
    .filter((s) => s.length >= 3)
    .slice(0, 6);
  if (cleanShowtimes.length === 0) cleanShowtimes.push('19:30');

  const priceFront = Math.min(25000, Math.max(100, Math.round(Number(input.tierPrices.front) || 350)));
  const priceMid = Math.min(25000, Math.max(100, Math.round(Number(input.tierPrices.mid) || 600)));
  const priceVip = Math.min(25000, Math.max(100, Math.round(Number(input.tierPrices.vip) || 1000)));
  const distanceKm = Math.min(60, Math.max(0.1, Number(input.distanceKm) || 1.5));
  const cleanSeatCount =
    typeof input.seatCount === 'number' && Number.isFinite(input.seatCount)
      ? Math.min(400, Math.max(40, Math.round(input.seatCount)))
      : undefined;

  const docData: FirestoreListingDoc = {
    listingId,
    mode: input.mode,
    ...(input.mode === 'add_venue' && input.existingEventId
      ? { existingEventId: input.existingEventId.slice(0, 80) }
      : {}),
    category: resolvedCategory,
    title: resolvedTitle.length >= 2 ? resolvedTitle : 'Live Screening',
    subtitle: input.subtitle.trim().slice(0, 160),
    venueId,
    venueName: input.venueName.trim().slice(0, 80),
    areaId: areaObj.id,
    areaTag: areaObj.label.slice(0, 60),
    distanceKm,
    hallOrGround: input.hallOrGround.trim().slice(0, 60),
    features: (input.features.trim() || '3D Interactive Sightlines').slice(0, 140),
    vibe: input.vibe,
    ...(input.venueStyle ? { venueStyle: input.venueStyle } : {}),
    showtimes: cleanShowtimes,
    ...(cleanSeatCount !== undefined ? { seatCount: cleanSeatCount } : {}),
    priceFront,
    priceMid,
    priceVip,
    status: 'live',
    ownerId: session.partnerId,
    ownerName: session.organizationName.slice(0, 64),
  };

  const docPath = `listings/${listingId}`;
  try {
    await setDoc(doc(db, 'listings', listingId), {
      ...docData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  const nextEvents = await fetchLiveFirestoreEvents(events);
  return {
    listing: toManagedListingView(docData),
    events: nextEvents,
  };
}

export async function updateFirestoreListing(
  listingId: string,
  updates: {
    status?: 'live' | 'paused';
    tierPrices?: TierPrices;
    seatCount?: number;
  }
): Promise<void> {
  const docPath = `listings/${listingId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status) {
    patch.status = updates.status;
  }
  if (updates.tierPrices) {
    patch.priceFront = Math.min(25000, Math.max(100, Math.round(updates.tierPrices.front)));
    patch.priceMid = Math.min(25000, Math.max(100, Math.round(updates.tierPrices.mid)));
    patch.priceVip = Math.min(25000, Math.max(100, Math.round(updates.tierPrices.vip)));
  }
  if (typeof updates.seatCount === 'number' && Number.isFinite(updates.seatCount)) {
    patch.seatCount = Math.min(400, Math.max(40, Math.round(updates.seatCount)));
  }

  try {
    await updateDoc(doc(db, 'listings', listingId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteFirestoreListing(listingId: string): Promise<void> {
  const docPath = `listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'listings', listingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function fetchSlotBookedSeatsFromFirestore(slotKey: string): Promise<string[]> {
  const path = 'slotSeats';
  try {
    const q = query(collection(db, path), where('slotKey', '==', slotKey), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => String((d.data() as { seatId?: string }).seatId || '')).filter(Boolean);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeSlotBookedSeatsFromFirestore(
  slotKey: string,
  onSeats: (seatIds: string[]) => void
): () => void {
  const path = 'slotSeats';
  const q = query(collection(db, path), where('slotKey', '==', slotKey), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const ids = snap.docs
        .map((d) => String((d.data() as { seatId?: string }).seatId || ''))
        .filter(Boolean);
      onSeats(ids);
    },
    () => {
      // Keep non-fatal fallback if offline or unauthenticated on restricted environment
    }
  );
}

export async function persistFirestoreBooking(
  uid: string,
  booking: ConfirmedBooking
): Promise<void> {
  const venuePart = booking.venueId ?? booking.venueName;
  const slotKey = `${booking.eventId}::${venuePart}::${booking.showtime}`.slice(0, 160);
  const bookingPath = `bookings/${booking.bookingId}`;

  const bookingPayload: FirestoreBookingDoc = {
    bookingId: booking.bookingId,
    userId: uid,
    eventId: booking.eventId.slice(0, 80),
    eventTitle: booking.eventTitle.slice(0, 100),
    ...(booking.eventDateLabel ? { eventDateLabel: booking.eventDateLabel.slice(0, 80) } : {}),
    venueId: venuePart.slice(0, 80),
    venueName: booking.venueName.slice(0, 100),
    venueAreaTag: (booking.venueAreaTag || '').slice(0, 80),
    venueType: booking.venueType,
    showtime: booking.showtime.slice(0, 24),
    seatIds: booking.seats.map((s) => s.id).slice(0, 10),
    subtotal: booking.pricing.subtotal,
    bookingFee: booking.pricing.bookingFee,
    total: booking.pricing.total,
    paymentMethod: booking.paymentMethod ?? 'razorpay',
    passLabel: (booking.verifiedPhoneMasked || 'Instant Pass').slice(0, 40),
    passSignature: (booking.passSignature || 'VERIFIED').slice(0, 24),
    ...(booking.customerName ? { customerName: booking.customerName.slice(0, 80) } : {}),
    ...(booking.paymentStatus ? { paymentStatus: booking.paymentStatus } : {}),
    ...(booking.razorpayOrderId ? { razorpayOrderId: booking.razorpayOrderId.slice(0, 80) } : {}),
    ...(booking.razorpayPaymentId
      ? { razorpayPaymentId: booking.razorpayPaymentId.slice(0, 80) }
      : {}),
    ...(booking.qrVerificationToken
      ? { qrVerificationToken: booking.qrVerificationToken.slice(0, 40) }
      : {}),
  };

  try {
    await runTransaction(db, async (tx) => {
      const targetSeats = booking.seats.slice(0, 10);
      const seatEntries = targetSeats.map((s) => {
        const slotSeatId = sanitizeId(`${slotKey}_${s.id}`, `seat_${s.id}`).slice(0, 128);
        return {
          seatId: s.id.slice(0, 20),
          slotSeatId,
          ref: doc(db, 'slotSeats', slotSeatId),
        };
      });

      const existingSnaps = await Promise.all(seatEntries.map((entry) => tx.get(entry.ref)));
      const conflicts = seatEntries
        .filter((_, idx) => existingSnaps[idx].exists())
        .map((entry) => entry.seatId);
      if (conflicts.length > 0) {
        throw new Error(`Seat already reserved in cloud: ${conflicts.join(', ')}`);
      }

      tx.set(doc(db, 'bookings', booking.bookingId), {
        ...bookingPayload,
        createdAt: serverTimestamp(),
      });

      for (const entry of seatEntries) {
        tx.set(entry.ref, {
          slotSeatId: entry.slotSeatId,
          slotKey,
          seatId: entry.seatId,
          bookingId: booking.bookingId,
          bookedBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, bookingPath);
  }
}

export async function cancelFirestoreBooking(booking: ConfirmedBooking): Promise<void> {
  const venuePart = booking.venueId ?? booking.venueName;
  const slotKey = `${booking.eventId}::${venuePart}::${booking.showtime}`.slice(0, 160);
  const bookingPath = `bookings/${booking.bookingId}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.bookingId), {
      paymentStatus: 'cancelled',
      cancelledAt: new Date().toISOString().slice(0, 40),
    });

    for (const s of booking.seats.slice(0, 10)) {
      const slotSeatId = sanitizeId(`${slotKey}_${s.id}`, `seat_${s.id}`).slice(0, 128);
      batch.delete(doc(db, 'slotSeats', slotSeatId));
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, bookingPath);
  }
}

export async function fetchUserBookingsFromFirestore(
  uid: string,
  events: EventItem[]
): Promise<ConfirmedBooking[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as FirestoreBookingDoc;
      const ev = events.find((e) => e.id === data.eventId);
      const venue = ev?.venues.find((v) => v.id === data.venueId);
      const slotKey = `${data.eventId}::${data.venueId}::${data.showtime}`;
      const generated = generateVenueSeats(
        data.venueType,
        slotKey,
        new Set(),
        venue?.tierPrices,
        venue?.seatCount
      );
      const seatMap = new Map(generated.map((s) => [s.id, s]));
      const seats = (data.seatIds || []).map((sid) => {
        const found = seatMap.get(sid);
        return found
          ? { ...found, status: 'booked' as const }
          : {
              id: sid,
              section: 'Reserved',
              tierKey: 'mid',
              row: sid.slice(0, 1) || 'A',
              price: Math.round(data.subtotal / Math.max(1, data.seatIds.length)),
              status: 'booked' as const,
              x: 0,
              y: 0,
              z: 0,
              baseY: 0,
              lookAt: [0, 0, 0] as [number, number, number],
            };
      });

      return {
        bookingId: data.bookingId,
        eventId: data.eventId,
        eventTitle: data.eventTitle,
        ...(data.eventDateLabel ? { eventDateLabel: data.eventDateLabel } : {}),
        venueId: data.venueId,
        venueName: data.venueName,
        venueAreaTag: data.venueAreaTag,
        venueType: data.venueType,
        showtime: data.showtime,
        seats,
        pricing: {
          subtotal: data.subtotal,
          bookingFee: data.bookingFee,
          total: data.total,
        },
        ...(data.customerName ? { customerName: data.customerName } : {}),
        verifiedPhoneMasked: data.passLabel,
        passSignature: data.passSignature,
        ...(data.qrVerificationToken ? { qrVerificationToken: data.qrVerificationToken } : {}),
        paymentMethod: data.paymentMethod,
        paymentStatus: data.paymentStatus ?? 'paid_test',
        isDemo: data.paymentStatus === 'demo',
        ...(data.razorpayOrderId ? { razorpayOrderId: data.razorpayOrderId } : {}),
        ...(data.razorpayPaymentId ? { razorpayPaymentId: data.razorpayPaymentId } : {}),
        ...(data.cancelledAt ? { cancelledAt: data.cancelledAt } : {}),
        ...(data.redeemedAt ? { redeemedAt: data.redeemedAt } : {}),
        createdAt: 'Synced',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
