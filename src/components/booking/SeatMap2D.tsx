import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const seatButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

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

  const flatAvailableRows = useMemo(() => {
    const rows: SeatData[][] = [];
    for (const group of sectionGroups) {
      for (const rowGroup of group.rows) {
        const availableInRow = rowGroup.seats.filter((s) => s.status !== 'booked');
        if (availableInRow.length > 0) {
          rows.push(availableInRow);
        }
      }
    }
    return rows;
  }, [sectionGroups]);

  const seatCoordMap = useMemo(() => {
    const map = new Map<string, { rowIndex: number; colIndex: number }>();
    flatAvailableRows.forEach((rowSeats, rowIndex) => {
      rowSeats.forEach((seat, colIndex) => {
        map.set(seat.id, { rowIndex, colIndex });
      });
    });
    return map;
  }, [flatAvailableRows]);

  const handleSeatKeyDown = useCallback(
    (seatId: string, e: KeyboardEvent<HTMLButtonElement>) => {
      const coord = seatCoordMap.get(seatId);
      if (!coord) return;
      const currentRow = flatAvailableRows[coord.rowIndex];
      if (!currentRow) return;

      let targetSeat: SeatData | undefined;
      if (e.key === 'ArrowRight') {
        targetSeat = currentRow[Math.min(currentRow.length - 1, coord.colIndex + 1)];
      } else if (e.key === 'ArrowLeft') {
        targetSeat = currentRow[Math.max(0, coord.colIndex - 1)];
      } else if (e.key === 'Home') {
        targetSeat = currentRow[0];
      } else if (e.key === 'End') {
        targetSeat = currentRow[currentRow.length - 1];
      } else if (e.key === 'ArrowDown') {
        const nextRow = flatAvailableRows[Math.min(flatAvailableRows.length - 1, coord.rowIndex + 1)];
        if (nextRow) {
          targetSeat = nextRow[Math.min(nextRow.length - 1, coord.colIndex)];
        }
      } else if (e.key === 'ArrowUp') {
        const prevRow = flatAvailableRows[Math.max(0, coord.rowIndex - 1)];
        if (prevRow) {
          targetSeat = prevRow[Math.min(prevRow.length - 1, coord.colIndex)];
        }
      }

      if (targetSeat && targetSeat.id !== seatId) {
        e.preventDefault();
        seatButtonRefs.current.get(targetSeat.id)?.focus();
      }
    },
    [flatAvailableRows, seatCoordMap]
  );

  const tierOpenCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const seat of seats) {
      if (seat.status !== 'booked') {
        counts.set(seat.tierKey, (counts.get(seat.tierKey) ?? 0) + 1);
      }
    }
    return counts;
  }, [seats]);

  const handleFilterChange = (nextKey: string, label: string, openCount: number) => {
    setActiveTierFilter(nextKey);
    setLiveAnnouncement(`Showing ${openCount} open seats in ${label}.`);
  };

  const handleSeatClick = (seat: SeatData) => {
    const nextSelected = seat.status !== 'selected';
    onToggleSeat(seat.id);
    setLiveAnnouncement(
      nextSelected
        ? `Seat ${seat.id} in ${seat.section} selected, ${formatINR(seat.price)}.`
        : `Seat ${seat.id} deselected.`
    );
  };

  const handleBestSeatClick = () => {
    onBestAvailable();
    setLiveAnnouncement('Best available seat added to your selection.');
  };

  const focalSurfaceLabel =
    event.venueType === 'cinema'
      ? `${venueChoice.hallOrGround} · SCREEN THIS WAY`
      : event.venueType === 'football'
      ? `${venueChoice.hallOrGround} · PITCH CENTER`
      : event.venueType === 'cricket'
      ? `${venueChoice.hallOrGround} · 22-YARD PITCH`
      : event.venueType === 'basketball'
      ? `${venueChoice.hallOrGround} · HARDWOOD COURT`
      : `${venueChoice.hallOrGround} · MAIN STAGE THIS WAY`;

  const totalOpenSeats = seats.filter((s) => s.status !== 'booked').length;

  return (
    <div
      data-testid="seat-map-2d"
      className="light-scroll h-full w-full overflow-y-auto bg-[#070a12] px-3 pt-24 pb-44 sm:px-6 sm:pt-28 lg:pt-28 lg:pb-10 lg:pr-[384px]"
    >
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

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
              onClick={() => handleFilterChange('all', 'All Sections', totalOpenSeats)}
              aria-pressed={activeTierFilter === 'all'}
              className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTierFilter === 'all'
                  ? 'bg-sky-600 text-white'
                  : 'bg-white/8 text-slate-200 hover:bg-white/15'
              }`}
            >
              All Sections ({totalOpenSeats})
            </button>
            {tiers.map((tier) => {
              const active = activeTierFilter === tier.key;
              const openCount = tierOpenCounts.get(tier.key) ?? 0;
              return (
                <button
                  key={tier.key}
                  type="button"
                  onClick={() => handleFilterChange(tier.key, tier.shortLabel, openCount)}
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
              onClick={handleBestSeatClick}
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
          <p className="mt-1 text-[11px] text-slate-300">
            Use Tab or Arrow keys to navigate between open seats and Enter or Space to select.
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
              className="inline-flex h-4 w-4 items-center justify-center rounded-md border border-emerald-300 bg-emerald-500 text-[10px] font-bold text-slate-950"
            >
              ✓
            </span>
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-md border border-orange-300 bg-orange-500"
            />
            Your Booked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-md border border-rose-500 bg-rose-600"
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

              <div className="space-y-2.5" role="grid" aria-label={`${group.section} seats`}>
                {group.rows.map((rowGroup) => (
                  <div
                    key={`${group.section}-${rowGroup.row}`}
                    role="row"
                    className="flex items-center gap-2.5"
                  >
                    <span className="w-10 shrink-0 font-mono text-[11px] font-semibold text-slate-300">
                      {rowGroup.row}
                    </span>

                    <div className="dark-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                      {rowGroup.seats.map((seat) => {
                        const isSelected = seat.status === 'selected';
                        const isBooked = seat.status === 'booked';
                        const isMine = isBooked && Boolean(seat.bookedByMe);
                        const isSightline = seatedSeatId === seat.id;

                        return (
                          <div key={seat.id} role="gridcell" className="flex shrink-0 items-center gap-0.5">
                            <button
                              ref={(el) => {
                                if (el) seatButtonRefs.current.set(seat.id, el);
                                else seatButtonRefs.current.delete(seat.id);
                              }}
                              type="button"
                              data-testid={`seat-2d-${seat.id}`}
                              disabled={isBooked}
                              aria-pressed={isSelected}
                              aria-label={`Seat ${seat.id}, ${seat.section}, ${formatINR(
                                seat.price
                              )}, ${
                                isMine
                                  ? 'Your Booked Seat'
                                  : isBooked
                                  ? 'Booked'
                                  : isSelected
                                  ? 'Selected'
                                  : 'Available'
                              }`}
                              onClick={() => handleSeatClick(seat)}
                              onKeyDown={(e) => handleSeatKeyDown(seat.id, e)}
                              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1 rounded-lg border px-2 font-mono text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
                                isMine
                                  ? 'cursor-not-allowed border-orange-300 bg-orange-500 text-slate-950 shadow-sm'
                                  : isBooked
                                  ? 'cursor-not-allowed border-rose-500/80 bg-rose-600/85 text-white/85 line-through'
                                  : isSelected
                                  ? 'cursor-pointer border-emerald-300 bg-emerald-500 text-slate-950 shadow-sm'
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
