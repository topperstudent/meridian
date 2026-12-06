import { Eye, Grid2x2, LogOut, Minus, Plus, RotateCcw } from 'lucide-react';
import type { TierSummary } from '../../utils/bookingLogic';

interface CameraPresetBarProps {
  activePreset: 'overview' | 'front' | 'seat' | 'section' | null;
  activeTierKey?: string | null;
  tiers: TierSummary[];
  isSeatedMode: boolean;
  seatedSeatId: string | null;
  hasSelectedSeats: boolean;
  overviewLabel: string;
  frontLabel: string;
  sightlineLabel: string;
  hallOrGround: string;
  onPreset: (
    mode: 'overview' | 'front' | 'reset' | 'section' | 'seat' | 'zoomIn' | 'zoomOut',
    tierKey?: string
  ) => void;
  onLeaveSeat: () => void;
  onSwitchTo2D: () => void;
}

export default function CameraPresetBar({
  activePreset,
  activeTierKey,
  tiers,
  isSeatedMode,
  seatedSeatId,
  hasSelectedSeats,
  overviewLabel,
  frontLabel,
  sightlineLabel,
  hallOrGround,
  onPreset,
  onLeaveSeat,
  onSwitchTo2D,
}: CameraPresetBarProps) {
  return (
    <div
      role="region"
      aria-label="Camera views"
      className="pointer-events-auto hidden lg:flex fixed bottom-5 left-[calc((100vw-384px)/2)] z-20 -translate-x-1/2 flex-col items-center gap-2 max-w-[calc(100vw-408px)]"
    >
      {tiers.length > 0 && !isSeatedMode && (
        <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-white/15 bg-[#0e1526]/90 px-2 py-1 shadow-xl">
          <span className="px-1.5 text-[11px] font-semibold text-slate-300">Sections:</span>
          {tiers.map((tier) => {
            const isTierActive = activePreset === 'section' && activeTierKey === tier.key;
            return (
              <button
                key={tier.key}
                type="button"
                onClick={() => onPreset('section', tier.key)}
                aria-pressed={isTierActive}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isTierActive
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                {tier.shortLabel}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#0e1526]/95 p-1.5 shadow-2xl">
        <button
          type="button"
          data-preset="overview"
          aria-pressed={activePreset === 'overview'}
          onClick={() => onPreset('overview')}
          className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            activePreset === 'overview'
              ? 'bg-sky-600 text-white'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          {overviewLabel}
        </button>

        <button
          type="button"
          data-preset="front"
          aria-pressed={activePreset === 'front'}
          onClick={() => onPreset('front')}
          className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            activePreset === 'front'
              ? 'bg-sky-600 text-white'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          {frontLabel}
        </button>

        {isSeatedMode ? (
          <button
            type="button"
            data-testid="leave-seat-btn"
            onClick={onLeaveSeat}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 whitespace-nowrap hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Leave Seat ({seatedSeatId})</span>
          </button>
        ) : (
          <button
            type="button"
            data-preset="seat"
            data-testid="view-from-seat-btn"
            disabled={!hasSelectedSeats}
            onClick={() => onPreset('seat')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              !hasSelectedSeats
                ? 'cursor-not-allowed text-slate-400 opacity-60'
                : 'cursor-pointer bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sightlineLabel}</span>
          </button>
        )}

        {!isSeatedMode && (
          <div className="flex items-center gap-0.5 border-l border-white/15 pl-1.5 ml-0.5">
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => onPreset('zoomIn')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => onPreset('zoomOut')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset camera"
              title="Reset Camera"
              onClick={() => onPreset('reset')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          data-testid="switch-to-2d-btn"
          onClick={onSwitchTo2D}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-white/20 transition-colors cursor-pointer ml-0.5"
        >
          <Grid2x2 className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
          <span>2D Map</span>
        </button>
      </div>

      <p className="rounded-lg bg-[#0e1526]/90 px-3 py-1 text-xs text-slate-200">
        {isSeatedMode
          ? `Human-Eye Seat View (${seatedSeatId}) · Press Esc or Leave Seat to return`
          : `${hallOrGround} · Drag to orbit · Scroll to zoom · Click any blue seat`}
      </p>
    </div>
  );
}
