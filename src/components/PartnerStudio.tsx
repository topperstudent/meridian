import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Building2, CheckCircle2, LogOut } from 'lucide-react';
import type {
  EventCategory,
  EventItem,
  TierPrices,
  VenueType,
  VenueVibeKey,
} from '../data/events';
import {
  deleteFirestoreListing,
  fetchLiveFirestoreEvents,
  fetchManagedFirestoreListings,
  isFirebaseToken,
  updateFirestoreListing,
} from '../services/firestoreService';
import { safeFetchJson } from '../utils/apiClient';
import { formatINR } from '../utils/bookingLogic';
import { isLocalFallbackToken, localGetListings } from '../utils/localFallback';
import PartnerAuthCard from './partner/PartnerAuthCard';
import PartnerCreateForm from './partner/PartnerCreateForm';
import PartnerInventoryList from './partner/PartnerInventoryList';
import PartnerPaymentsDashboard from './partner/PartnerPaymentsDashboard';

export interface PartnerSession {
  partnerId: string;
  organizationName: string;
  email: string;
  role: 'partner' | 'admin';
}

export interface ManagedListingView {
  venueId: string;
  eventId: string;
  eventTitle: string;
  category: EventCategory;
  venueType: VenueType;
  venueName: string;
  areaTag: string;
  hallOrGround: string;
  features: string;
  vibe: VenueVibeKey;
  showtimes: string[];
  seatCount?: number;
  tierPrices: TierPrices;
  status: 'live' | 'paused';
  ownerId: string;
  ownerName: string;
  createdAt: string;
}

interface PartnerStudioProps {
  events: EventItem[];
  authToken: string | null;
  session: PartnerSession | null;
  onAuthenticated: (token: string, session: PartnerSession) => void;
  onSignOut: () => void;
  onCatalogUpdated: (events: EventItem[]) => void;
  onPreviewIn3D: (eventId: string, venueId: string) => void;
  onBackToCatalog: () => void;
}

export default function PartnerStudio({
  events,
  authToken,
  session,
  onAuthenticated,
  onSignOut,
  onCatalogUpdated,
  onPreviewIn3D,
  onBackToCatalog,
}: PartnerStudioProps) {
  const [needsFirstRunClaim, setNeedsFirstRunClaim] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<'listings' | 'payments'>('listings');
  const [listings, setListings] = useState<ManagedListingView[]>([]);
  const [loadingListings, setLoadingListings] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const callbacksRef = useRef({ onCatalogUpdated, onSignOut });
  callbacksRef.current = { onCatalogUpdated, onSignOut };

  useEffect(() => {
    let active = true;
    safeFetchJson<{ ok?: boolean; needsFirstRunClaim?: boolean }>('/api/admin/auth/status').then(
      (res) => {
        if (active && res.ok && res.data?.ok) {
          setNeedsFirstRunClaim(Boolean(res.data.needsFirstRunClaim));
        }
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const partnerId = session?.partnerId;

  useEffect(() => {
    if (!authToken || !partnerId || !session) return;
    if (isLocalFallbackToken(authToken)) {
      setListings(localGetListings(session));
      setLoadingListings(false);
      return;
    }

    let active = true;
    setLoadingListings(true);

    if (isFirebaseToken(authToken)) {
      fetchManagedFirestoreListings(session)
        .then((items) => {
          if (active) setListings(items);
        })
        .catch((err) => {
          if (active) {
            setFormError(err instanceof Error ? err.message : 'Failed to load listings.');
          }
        })
        .finally(() => {
          if (active) setLoadingListings(false);
        });

      return () => {
        active = false;
      };
    }

    safeFetchJson<{ ok?: boolean; listings?: ManagedListingView[]; events?: EventItem[] }>(
      '/api/partner/listings',
      {
        headers: { Authorization: `Bearer ${authToken}` },
      }
    )
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data?.ok) {
          setListings(res.data.listings || []);
          if (Array.isArray(res.data.events)) {
            callbacksRef.current.onCatalogUpdated(res.data.events);
          }
        } else if (res.status === 401) {
          callbacksRef.current.onSignOut();
        }
      })
      .finally(() => {
        if (active) setLoadingListings(false);
      });

    return () => {
      active = false;
    };
  }, [authToken, partnerId, session]);

  const handleToggleStatus = async (item: ManagedListingView) => {
    if (!authToken) return;
    const nextStatus = item.status === 'live' ? 'paused' : 'live';
    if (isFirebaseToken(authToken)) {
      try {
        await updateFirestoreListing(item.venueId, { status: nextStatus });
        setListings((prev) =>
          prev.map((l) => (l.venueId === item.venueId ? { ...l, status: nextStatus } : l))
        );
        const refreshed = await fetchLiveFirestoreEvents(events);
        onCatalogUpdated(refreshed);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Could not update listing status.');
      }
      return;
    }
    if (isLocalFallbackToken(authToken)) {
      setListings((prev) =>
        prev.map((l) => (l.venueId === item.venueId ? { ...l, status: nextStatus } : l))
      );
      return;
    }
    const res = await safeFetchJson<{
      ok?: boolean;
      listing?: ManagedListingView;
      events?: EventItem[];
    }>(`/api/partner/listings/${encodeURIComponent(item.venueId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok && res.data?.ok && res.data.listing) {
      setListings((prev) => prev.map((l) => (l.venueId === item.venueId ? res.data!.listing! : l)));
      if (Array.isArray(res.data.events)) onCatalogUpdated(res.data.events);
    }
  };

  const handleSavePrices = async (
    venueId: string,
    tierPrices: TierPrices,
    seatCount?: number
  ): Promise<boolean> => {
    if (!authToken) return false;
    setFormError(null);
    const cleanSeatCount =
      typeof seatCount === 'number' && Number.isFinite(seatCount)
        ? Math.max(40, Math.min(400, Math.round(seatCount)))
        : undefined;

    if (isFirebaseToken(authToken)) {
      try {
        await updateFirestoreListing(venueId, {
          tierPrices,
          ...(cleanSeatCount ? { seatCount: cleanSeatCount } : {}),
        });
        setListings((prev) =>
          prev.map((l) =>
            l.venueId === venueId
              ? { ...l, tierPrices, ...(cleanSeatCount ? { seatCount: cleanSeatCount } : {}) }
              : l
          )
        );
        const refreshed = await fetchLiveFirestoreEvents(events);
        onCatalogUpdated(refreshed);
        setStatusMessage('Updated ticket prices & seat capacity in Cloud Firestore.');
        return true;
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Failed to update ticket prices.');
        return false;
      }
    }
    if (isLocalFallbackToken(authToken)) {
      setListings((prev) =>
        prev.map((l) =>
          l.venueId === venueId
            ? { ...l, tierPrices, ...(cleanSeatCount ? { seatCount: cleanSeatCount } : {}) }
            : l
        )
      );
      setStatusMessage('Updated ticket tier prices.');
      return true;
    }
    const res = await safeFetchJson<{
      ok?: boolean;
      listing?: ManagedListingView;
      events?: EventItem[];
      error?: string;
    }>(`/api/partner/listings/${encodeURIComponent(venueId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        tierPrices,
        ...(cleanSeatCount ? { seatCount: cleanSeatCount } : {}),
      }),
    });
    if (!res.ok || !res.data?.ok || !res.data.listing) {
      setFormError(res.error || res.data?.error || 'Failed to update ticket prices.');
      return false;
    }
    setListings((prev) => prev.map((l) => (l.venueId === venueId ? res.data!.listing! : l)));
    if (Array.isArray(res.data.events)) onCatalogUpdated(res.data.events);
    setStatusMessage(`Updated ticket tier prices & seats for ${res.data.listing.venueName}.`);
    return true;
  };

  const handleDeleteListing = async (item: ManagedListingView) => {
    if (!authToken) return;
    setFormError(null);
    if (isFirebaseToken(authToken)) {
      try {
        await deleteFirestoreListing(item.venueId);
        setListings((prev) => prev.filter((l) => l.venueId !== item.venueId));
        const refreshed = await fetchLiveFirestoreEvents(events);
        onCatalogUpdated(refreshed);
        setStatusMessage(`Removed "${item.venueName}" from live listings.`);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Could not remove listing.');
      }
      return;
    }
    if (isLocalFallbackToken(authToken)) {
      setListings((prev) => prev.filter((l) => l.venueId !== item.venueId));
      setStatusMessage(`Removed "${item.venueName}" from live listings.`);
      return;
    }
    const res = await safeFetchJson<{ ok?: boolean; events?: EventItem[]; error?: string }>(
      `/api/partner/listings/${encodeURIComponent(item.venueId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      }
    );
    if (!res.ok || !res.data?.ok) {
      setFormError(res.error || res.data?.error || 'Could not remove listing.');
      return;
    }
    setListings((prev) => prev.filter((l) => l.venueId !== item.venueId));
    if (Array.isArray(res.data.events)) onCatalogUpdated(res.data.events);
    setStatusMessage(`Removed "${item.venueName}" from live listings.`);
  };

  const totalShowtimes = useMemo(
    () => listings.reduce((sum, l) => sum + l.showtimes.length, 0),
    [listings]
  );

  const lowestListedPrice = useMemo(() => {
    if (listings.length === 0) return 0;
    return Math.min(
      ...listings.map((l) => Math.min(l.tierPrices.front, l.tierPrices.mid, l.tierPrices.vip))
    );
  }, [listings]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-7xl px-3 pb-20 pt-5 focus:outline-none sm:px-6 sm:pt-6 lg:px-8"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0e1526] px-4 py-4 text-white shadow-lg sm:mb-8 sm:px-6 sm:py-5">
        <div>
          <p className="text-xs font-semibold tracking-wide text-amber-300">
            Meridian Organizer &amp; Admin Studio
          </p>
          <h1 className="mt-1 font-display text-xl font-bold tracking-tight text-white sm:text-3xl">
            List Theaters, Match Grounds &amp; Tickets
          </h1>
          <p className="mt-1 text-sm text-slate-200">
            Venue owners and admins can publish screens, stadiums, showtimes, and custom 3D seat
            pricing directly to the live catalog.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToCatalog}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold text-white whitespace-nowrap hover:bg-white/20 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to User Booking</span>
        </button>
      </div>

      {!session || !authToken ? (
        <PartnerAuthCard
          needsFirstRunClaim={needsFirstRunClaim}
          onClaimedFirstRunAdmin={() => setNeedsFirstRunClaim(false)}
          onAuthenticated={onAuthenticated}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-white">
                <Building2 className="h-5 w-5 text-amber-400" aria-hidden="true" />
              </span>
              <div>
                <p
                  data-testid="partner-session-org"
                  className="font-display text-base font-bold text-slate-950"
                >
                  {session.organizationName}
                </p>
                <p className="text-xs text-slate-600">
                  {session.role === 'admin' ? 'Platform Admin' : 'Verified Venue Partner'} ·{' '}
                  {session.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="partner-signout-btn"
              onClick={onSignOut}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Partner Studio sections"
            className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'listings'}
              data-testid="partner-tab-listings"
              onClick={() => setActiveTab('listings')}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer sm:text-sm ${
                activeTab === 'listings'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Venues &amp; Showtimes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'payments'}
              data-testid="partner-tab-payments"
              onClick={() => setActiveTab('payments')}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer sm:text-sm ${
                activeTab === 'payments'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Payments &amp; Ledger
            </button>
          </div>

          {activeTab === 'payments' ? (
            <PartnerPaymentsDashboard
              authToken={authToken}
              session={session}
              onSignOut={onSignOut}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
                  <p className="text-xs font-medium text-slate-600">Managed Venues</p>
                  <p
                    data-testid="kpi-venue-count"
                    className="mt-1 font-mono text-2xl font-bold text-slate-950 tabular-nums"
                  >
                    {listings.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
                  <p className="text-xs font-medium text-slate-600">Active Showtimes</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                    {totalShowtimes}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
                  <p className="text-xs font-medium text-slate-600">Lowest Listed Ticket</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                    {listings.length > 0 ? formatINR(lowestListedPrice) : '—'}
                  </p>
                </div>
              </div>

              {statusMessage && (
                <div
                  role="status"
                  data-testid="listing-success-banner"
                  className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>{statusMessage}</span>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                <PartnerCreateForm
                  events={events}
                  authToken={authToken}
                  session={session}
                  onError={(msg) => {
                    setFormError(msg || null);
                    if (msg) setStatusMessage(null);
                  }}
                  onCreated={(listing, nextEvents) => {
                    if (nextEvents) onCatalogUpdated(nextEvents);
                    setListings((prev) => [listing, ...prev]);
                    setStatusMessage(
                      `Published "${listing.venueName}" live to Meridian's 3D booking catalog.`
                    );
                  }}
                />

                <PartnerInventoryList
                  session={session}
                  listings={listings}
                  loading={loadingListings}
                  onPreviewIn3D={onPreviewIn3D}
                  onSavePrices={handleSavePrices}
                  onToggleStatus={handleToggleStatus}
                  onDelete={handleDeleteListing}
                />
              </div>
            </>
          )}
        </div>
      )}
    </main>
  );
}
