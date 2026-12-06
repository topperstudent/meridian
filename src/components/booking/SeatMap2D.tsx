import { useMemo, useState } from 'react';
import { Check, Eye, Sparkles, View } from 'lucide-react';
import type { EventItem, VenueLocationOption } from '../../data/events';
import {
  formatINR,
  type SeatData,
  type TierSummary,
} from '../../utils/bookingLogic';

interface SeatMap2DProps {
  event: EventItem;
  venueChoice: VenueLocationOption;
  seats: SeatData[];
  tiers: TierSummary[];
  seatedSeatId: string | null;
  onToggleSeat: (seatId: string) => void;
  onBestAvailable: () => void;
  onSwitchTo3D?: () => void;
  onViewIn3D?: (seatId: string) => void;
  webglUnavailableReason?: string | null;
}

export default function SeatMap2D({
  event,
  venueChoice,
  seats,
  tiers,
  seatedSeatId,
  onToggleSeat,
  onBestAvailable,
  onSwitchTo3D,
  onViewIn3D,
  webglUnavailableReason,
}: SeatMap2DProps) {
  const [activeTierFilter, setActiveTierFilter] = useState<string>('all');

  const sectionGroups = useMemo(() => {
    const filtered =
      activeTierFilter === 'all'
        ? seats
        : seats.filter((s) => s.tierKey === activeTierFilter);

    const bySection = new Map<
      string,
      {
        section: string;
        tierKey: string;
        price: number;
        rows: Map<string, SeatData[]>;
      }
    >();

    for (const seat of filtered) {
      let sec = bySection.get(seat.section);
      if (!sec) {
        sec = {
          section: seat.section,
          tierKey: seat.tierKey,
          price: seat.price,
          rows: new Map<string, SeatData[]>(),
        };
        bySection.set(seat.section, sec);
      }
      const list = sec.rows.get(seat.row) ?? [];
      list.push(seat);
      sec.rows.set(seat.row, list);
    }

    return Array.from(bySection.values()).map((sec) => ({
      section: sec.section,
      tierKey: sec.tierKey,
      price: sec.price,
      rows: Array.from(sec.rows.entries()).map(([row, rowSeats]) => ({
        row,
        seats: [...rowSeats].sort((a, b) => a.x - b.x || a.id.localeCompare(b.id)),
      })),
    }));
  }, [seats, activeTierFilter]);

  const tierOpenCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const seat of seats) {
      if (seat.status !== 'booked') {
        counts.set(seat.tierKey, (counts.get(seat.tierKey) ?? 0) + 1);
      }
    }
    return counts;
  }, [seats]);

  const focalSurfaceLabel =
    event.venueType === 'cinema'
      ? `${venueChoice.hallOrGround} · SCREEN THIS WAY`
      : event.venueType === 'football'
      ? `${venueChoice.hallOrGround} · PITCH CENTER`
      : event.venueType === 'basketball'
      ? `${venueChoice.hallOrGround} · HARDWOOD COURT`
      : `${venueChoice.hallOrGround} · MAIN STAGE THIS WAY`;

  return (
    <div
      data-testid="seat-map-2d"
      className="light-scroll h-full w-full overflow-y-auto bg-[#070a12] px-3 pt-24 pb-44 sm:px-6 sm:pt-28 lg:pt-28 lg:pb-10 lg:pr-[384px]"
    >
      <div className="mx-auto max-w-4xl space-y-4">
        {webglUnavailableReason && (
          <div
            role="status"
            className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-3 text-xs text-amber-100"
          >
            <strong className="font-bold text-amber-300">2D Seat Map Active:</strong>{' '}
            {webglUnavailableReason}
          </div>
        )}

        {/* Section / Tier Filter Controls + 3D Switch */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-[#0e1526] p-3 text-white shadow-lg">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setActiveTierFilter('all')}
              aria-pressed={activeTierFilter === 'all'}
              className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTierFilter === 'all'
                  ? 'bg-sky-600 text-white'
                  : 'bg-white/8 text-slate-200 hover:bg-white/15'
              }`}
            >
              All Sections ({seats.filter((s) => s.status !== 'booked').length})
            </button>
            {tiers.map((tier) => {
              const active = activeTierFilter === tier.key;
              const openCount = tierOpenCounts.get(tier.key) ?? 0;
              return (
                <button
                  key={tier.key}
                  type="button"
                  onClick={() => setActiveTierFilter(tier.key)}
                  aria-pressed={active}
                  className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'bg-white/8 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {tier.shortLabel} · {formatINR(tier.price)} ({openCount})
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onBestAvailable}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Best Seat</span>
            </button>

            {onSwitchTo3D && (
              <button
                type="button"
                onClick={onSwitchTo3D}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <View className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span>3D View</span>
              </button>
            )}
          </div>
        </div>

        {/* Screen / Stage / Field Reference Banner */}
        <div className="rounded-2xl border border-sky-400/30 bg-gradient-to-b from-sky-500/20 to-slate-900/80 px-4 py-3 text-center">
          <p className="font-mono text-[11px] font-bold tracking-widest text-sky-200 uppercase">
            {focalSurfaceLabel}
          </p>
        </div>

        {/* Accessible 2D Legend */}
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-200">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-md border border-sky-400 bg-sky-500/30"
            />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-flex h-4 w-4 items-center justify-center rounded-md border border-amber-300 bg-amber-500 text-[10px] font-bold text-slate-950"
            >
              ✓
            </span>
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-md border border-rose-900 bg-rose-950/80"
            />
            Booked
          </span>
        </div>

        {/* Section-by-Section Keyboard Accessible Grid */}
        <div className="space-y-4">
          {sectionGroups.map((group) => (
            <section
              key={group.section}
              aria-label={`${group.section}, ${formatINR(group.price)}`}
              className="rounded-2xl border border-white/10 bg-[#0e1526]/95 p-3.5 sm:p-5 text-white shadow-lg"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <h2 className="font-display text-sm font-bold text-white sm:text-base">
                  {group.section}
                </h2>
                <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                  {formatINR(group.price)} / seat
                </span>
              </div>

              <div className="space-y-2.5">
                {group.rows.map((rowGroup) => (
                  <div
                    key={`${group.section}-${rowGroup.row}`}
                    className="flex items-center gap-2.5"
                  >
                    <span className="w-10 shrink-0 font-mono text-[11px] font-semibold text-slate-300">
                      {rowGroup.row}
                    </span>

                    <div className="dark-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                      {rowGroup.seats.map((seat) => {
                        const isSelected = seat.status === 'selected';
                        const isBooked = seat.status === 'booked';
                        const isSightline = seatedSeatId === seat.id;

                        return (
                          <div key={seat.id} className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              data-testid={`seat-2d-${seat.id}`}
                              disabled={isBooked}
                              aria-pressed={isSelected}
                              aria-label={`Seat ${seat.id}, ${seat.section}, ${formatINR(
                                seat.price
                              )}, ${
                                isBooked
                                  ? 'Booked'
                                  : isSelected
                                  ? 'Selected'
                                  : 'Available'
                              }`}
                              onClick={() => onToggleSeat(seat.id)}
                              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1 rounded-lg border px-2 font-mono text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
                                isBooked
                                  ? 'cursor-not-allowed border-rose-900/70 bg-rose-950/60 text-rose-300/60 line-through'
                                  : isSelected
                                  ? 'cursor-pointer border-amber-300 bg-amber-400 text-slate-950 shadow-sm'
                                  : 'cursor-pointer border-sky-400/50 bg-sky-500/20 text-sky-100 hover:bg-sky-500/40'
                              }`}
                            >
                              {isSelected && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                              <span>{seat.id}</span>
                            </button>

                            {isSelected && onViewIn3D && (
                              <button
                                type="button"
                                aria-label={`Inspect sightline for seat ${seat.id} in 3D`}
                                title={`3D view from ${seat.id}`}
                                onClick={() => onViewIn3D(seat.id)}
                                className={`inline-flex h-10 w-8 items-center justify-center rounded-lg border text-xs transition-colors cursor-pointer ${
                                  isSightline
                                    ? 'border-amber-300 bg-amber-500 text-slate-950'
                                    : 'border-white/15 bg-white/10 text-amber-300 hover:bg-white/20'
                                }`}
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
