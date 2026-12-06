import { Eye, LogOut, Minus, Plus } from 'lucide-react';

interface CameraPresetBarProps {
  activePreset: 'overview' | 'front' | 'seat' | null;
  isSeatedMode: boolean;
  seatedSeatId: string | null;
  hasSelectedSeats: boolean;
  overviewLabel: string;
  frontLabel: string;
  sightlineLabel: string;
  hallOrGround: string;
  onPreset: (mode: 'overview' | 'front' | 'seat' | 'zoomIn' | 'zoomOut') => void;
  onLeaveSeat: () => void;
}

export default function CameraPresetBar({
  activePreset,
  isSeatedMode,
  seatedSeatId,
  hasSelectedSeats,
  overviewLabel,
  frontLabel,
  sightlineLabel,
  hallOrGround,
  onPreset,
  onLeaveSeat,
}: CameraPresetBarProps) {
  return (
    <div
      role="region"
      aria-label="Camera views"
      className="pointer-events-auto hidden lg:flex fixed bottom-5 left-[calc((100vw-384px)/2)] z-20 -translate-x-1/2 flex-col items-center gap-2 max-w-[calc(100vw-408px)]"
    >
      <div className="flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#0e1526]/95 p-1.5 shadow-2xl">
        <button
          type="button"
          data-preset="overview"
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
          </div>
        )}
      </div>

      <p className="rounded-lg bg-[#0e1526]/90 px-3 py-1 text-xs text-slate-200">
        {isSeatedMode
          ? `Human-Eye Seat View (${seatedSeatId}) · Subtle head & neck motion · Move cursor to glance`
          : `${hallOrGround} · Drag to orbit · Scroll to zoom · Click any blue seat`}
      </p>
    </div>
  );
}
