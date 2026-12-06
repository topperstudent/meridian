import { useMemo, useState } from 'react';
import {
  Building2,
  Eye,
  PauseCircle,
  PlayCircle,
  Search,
  Trash2,
} from 'lucide-react';
import { formatINR } from '../../utils/bookingLogic';
import type { ManagedListingView, PartnerSession } from '../PartnerStudio';

interface PartnerInventoryListProps {
  session: PartnerSession;
  listings: ManagedListingView[];
  loading: boolean;
  onPreviewIn3D: (eventId: string, venueId: string) => void;
  onSavePrices: (
    venueId: string,
    prices: { front: number; mid: number; vip: number },
    seatCount?: number
  ) => Promise<boolean>;
  onToggleStatus: (item: ManagedListingView) => Promise<void>;
  onDelete: (item: ManagedListingView) => Promise<void>;
}

function defaultSeatCountForType(venueType: ManagedListingView['venueType']): number {
  if (venueType === 'cinema') return 158;
  if (venueType === 'football') return 232;
  if (venueType === 'basketball') return 200;
  return 258;
}

export default function PartnerInventoryList({
  session,
  listings,
  loading,
  onPreviewIn3D,
  onSavePrices,
  onToggleStatus,
  onDelete,
}: PartnerInventoryListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingVenueId, setEditingVenueId] = useState<string | null>(null);
  const [editFront, setEditFront] = useState('');
  const [editMid, setEditMid] = useState('');
  const [editVip, setEditVip] = useState('');
  const [editSeats, setEditSeats] = useState('');

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter(
      (l) =>
        l.venueName.toLowerCase().includes(q) ||
        l.eventTitle.toLowerCase().includes(q) ||
        l.areaTag.toLowerCase().includes(q) ||
        l.ownerName.toLowerCase().includes(q)
    );
  }, [listings, searchQuery]);

  const handleSave = async (venueId: string) => {
    const parsedSeats = Number(editSeats);
    const ok = await onSavePrices(
      venueId,
      {
        front: Number(editFront),
        mid: Number(editMid),
        vip: Number(editVip),
      },
      Number.isFinite(parsedSeats) && parsedSeats >= 40 ? parsedSeats : undefined
    );
    if (ok) {
      setEditingVenueId(null);
    }
  };

  return (
    <section
      aria-labelledby="inventory-heading"
      className="rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id="inventory-heading" className="font-display text-lg font-bold text-slate-950">
            {session.role === 'admin'
              ? 'All Platform Venues & Tickets'
              : 'Your Listed Theaters & Tickets'}
          </h2>
          <p className="text-xs text-slate-600">
            Manage ticket prices, preview 3D sightlines, or pause sales anytime.
          </p>
        </div>

        <div className="relative w-full sm:w-56">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search listed venues"
            placeholder="Search venues..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-500 focus:border-slate-950 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {loading && listings.length === 0 ? (
          <div className="space-y-3 p-5">
            <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Building2 className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-slate-800">
              No theaters or venues listed under your account yet.
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Use the form on the left to publish your first theater, match ground, or live show
              with custom ticket tiers.
            </p>
          </div>
        ) : (
          filteredListings.map((item) => {
            const isEditing = editingVenueId === item.venueId;
            return (
              <div
                key={item.venueId}
                data-testid={`managed-listing-${item.venueId}`}
                className="px-5 py-4 transition-colors hover:bg-slate-50/70"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          item.status === 'live' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'live' ? 'Live' : 'Paused'}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-medium text-slate-700">{item.category}</span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="text-slate-600">{item.ownerName}</span>
                    </div>

                    <h3 className="mt-0.5 font-display text-base font-bold text-slate-950">
                      {item.venueName}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {item.eventTitle} · {item.hallOrGround} · {item.areaTag}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-600">
                      {item.seatCount ?? defaultSeatCountForType(item.venueType)} 3D seats · Slots:{' '}
                      {item.showtimes.join(' / ')}
                    </p>
                  </div>

                  <div className="text-right font-mono text-xs tabular-nums">
                    <span className="block text-[11px] font-sans text-slate-600">Tier Pricing</span>
                    <span className="font-bold text-slate-950">
                      {formatINR(item.tierPrices.front)} / {formatINR(item.tierPrices.mid)} /{' '}
                      {formatINR(item.tierPrices.vip)}
                    </span>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <label
                        htmlFor={`edit-front-${item.venueId}`}
                        className="block text-[10px] font-semibold text-slate-700"
                      >
                        Front (₹)
                      </label>
                      <input
                        id={`edit-front-${item.venueId}`}
                        type="number"
                        min={100}
                        max={25000}
                        value={editFront}
                        onChange={(e) => setEditFront(e.target.value)}
                        className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-mid-${item.venueId}`}
                        className="block text-[10px] font-semibold text-slate-700"
                      >
                        Mid (₹)
                      </label>
                      <input
                        id={`edit-mid-${item.venueId}`}
                        type="number"
                        min={100}
                        max={25000}
                        value={editMid}
                        onChange={(e) => setEditMid(e.target.value)}
                        className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-vip-${item.venueId}`}
                        className="block text-[10px] font-semibold text-slate-700"
                      >
                        VIP (₹)
                      </label>
                      <input
                        id={`edit-vip-${item.venueId}`}
                        type="number"
                        min={100}
                        max={25000}
                        value={editVip}
                        onChange={(e) => setEditVip(e.target.value)}
                        className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-seats-${item.venueId}`}
                        className="block text-[10px] font-semibold text-slate-700"
                      >
                        3D Seats
                      </label>
                      <input
                        id={`edit-seats-${item.venueId}`}
                        type="number"
                        min={40}
                        max={400}
                        value={editSeats}
                        onChange={(e) => setEditSeats(e.target.value)}
                        className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSave(item.venueId)}
                      className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingVenueId(null)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPreviewIn3D(item.eventId, item.venueId)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>Preview 3D</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingVenueId(item.venueId);
                      setEditFront(String(item.tierPrices.front));
                      setEditMid(String(item.tierPrices.mid));
                      setEditVip(String(item.tierPrices.vip));
                      setEditSeats(
                        String(item.seatCount ?? defaultSeatCountForType(item.venueType))
                      );
                    }}
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Edit Prices &amp; Seats
                  </button>

                  <button
                    type="button"
                    onClick={() => void onToggleStatus(item)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {item.status === 'live' ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Publish</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    aria-label={`Delete ${item.venueName}`}
                    onClick={() => void onDelete(item)}
                    className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
