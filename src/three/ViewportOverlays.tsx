import type { RefObject } from 'react';

interface ViewportOverlaysProps {
  kbAnnouncement: string;
  kbHintVisible: boolean;
  tooltipRef: RefObject<HTMLDivElement | null>;
  tooltipIdRef: RefObject<HTMLSpanElement | null>;
  tooltipPriceRef: RefObject<HTMLSpanElement | null>;
  tooltipSectionRef: RefObject<HTMLSpanElement | null>;
  tooltipStatusRef: RefObject<HTMLSpanElement | null>;
}

/** Screen-reader live region, keyboard hint bar, and floating hover seat tooltip. */
export default function ViewportOverlays({
  kbAnnouncement,
  kbHintVisible,
  tooltipRef,
  tooltipIdRef,
  tooltipPriceRef,
  tooltipSectionRef,
  tooltipStatusRef,
}: ViewportOverlaysProps) {
  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {kbAnnouncement}
      </div>

      {kbHintVisible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-4 bottom-24 z-30 hidden rounded-xl border border-amber-400/40 bg-[#0e1526]/95 px-3.5 py-2 text-[11px] font-medium text-slate-100 shadow-xl lg:block"
        >
          <span className="font-bold text-amber-300">Keyboard 3D:</span> Arrows orbit ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">[</kbd>/
          <kbd className="rounded bg-white/15 px-1 font-mono">]</kbd> cycle seats ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">Enter</kbd> select ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">V</kbd> eye view ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">+/-</kbd> zoom ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">R</kbd> reset
        </div>
      )}

      <div
        ref={tooltipRef}
        id="seat-tooltip"
        role="status"
        aria-hidden="true"
        className="fixed top-0 left-0 z-40 pointer-events-none opacity-0 min-w-[176px] rounded-xl bg-white/95 border border-slate-200 px-3.5 py-2.5 text-slate-900 shadow-2xl transition-opacity duration-150"
        style={{ transform: 'translate3d(-9999px, -9999px, 0)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <span
            ref={tooltipIdRef}
            id="tooltip-id"
            className="font-mono text-sm font-bold text-slate-950"
          >
            A1
          </span>
          <span
            ref={tooltipPriceRef}
            id="tooltip-price"
            className="font-mono text-sm font-bold text-rose-600 tabular-nums"
          >
            ₹350
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
          <span ref={tooltipSectionRef} id="tooltip-section">
            Section
          </span>
          <span aria-hidden="true">·</span>
          <span ref={tooltipStatusRef} id="tooltip-status">
            Available
          </span>
        </div>
      </div>
    </>
  );
}
