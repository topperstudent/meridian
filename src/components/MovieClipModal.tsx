import { useEffect, useRef, useState } from 'react';
import {
  Film,
  Pause,
  Play,
  RotateCcw,
  Ticket,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { EventItem } from '../data/events';
import { useDialogA11y } from '../hooks/useDialogA11y';

interface MovieClipModalProps {
  event: EventItem | null;
  onClose: () => void;
  onBookMovie?: (event: EventItem) => void;
}

const CLIP_DURATION_SEC = 18;

export default function MovieClipModal({
  event,
  onClose,
  onBookMovie,
}: MovieClipModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [progressSec, setProgressSec] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const progressRef = useRef(0);
  const playingRef = useRef(true);
  playingRef.current = playing;

  useEffect(() => {
    if (!event) return;
    setPlaying(true);
    setProgressSec(0);
    progressRef.current = 0;
  }, [event]);

  useDialogA11y({
    isOpen: Boolean(event),
    dialogRef,
    onClose,
  });

  // Optional subtle synthesized ambient cinema chord when sound is toggled on
  useEffect(() => {
    if (!event || !soundEnabled || !playing) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.035;
      master.connect(ctx.destination);

      const freqs = [110, 164.81, 220, 277.18];
      const oscs = freqs.map((f) => {
        const osc = ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        osc.connect(master);
        osc.start();
        return osc;
      });

      return () => {
        for (const o of oscs) {
          try {
            o.stop();
          } catch {
            // ignore
          }
        }
        void ctx?.close().catch(() => {});
      };
    } catch {
      return undefined;
    }
  }, [event, soundEnabled, playing]);

  useEffect(() => {
    if (!event || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    let imgReady = false;
    img.onload = () => {
      imgReady = true;
    };
    img.src = event.image;

    const primary = event.trailerMeta?.accentHex ?? event.screenTheme?.primary ?? '#f59e0b';
    const scenes = event.trailerMeta?.scenes ?? [
      'MERIDIAN IMAX PRESENTATION',
      event.title.toUpperCase(),
      event.subtitle,
      'SELECT YOUR 3D SIGHTLINE & BOOK NOW',
    ];

    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAccum = 0;

    const drawFrame = (sec: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const tNorm = sec / CLIP_DURATION_SEC;
      const sceneIndex = Math.min(scenes.length - 1, Math.floor(tNorm * scenes.length));
      const sceneLocal = (tNorm * scenes.length) % 1;

      ctx.fillStyle = '#05070e';
      ctx.fillRect(0, 0, w, h);

      if (imgReady && img.naturalWidth > 0) {
        const zoom = reducedMotion ? 1.06 : 1.04 + Math.sin(tNorm * Math.PI * 2) * 0.08;
        const baseScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
        const dw = img.naturalWidth * baseScale;
        const dh = img.naturalHeight * baseScale;
        const panX = reducedMotion ? 0 : Math.cos(tNorm * Math.PI * 2) * 28;
        const panY = reducedMotion ? 0 : Math.sin(tNorm * Math.PI) * 14;
        ctx.save();
        ctx.globalAlpha = 0.86;
        ctx.drawImage(img, (w - dw) / 2 + panX, (h - dh) / 2 + panY, dw, dh);
        ctx.restore();
      }

      // Dramatic atmospheric vignette & projector light flare
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.12, w * 0.5, h * 0.5, w * 0.65);
      vig.addColorStop(0, 'rgba(6, 9, 18, 0.08)');
      vig.addColorStop(0.65, 'rgba(6, 9, 18, 0.52)');
      vig.addColorStop(1, 'rgba(4, 6, 12, 0.92)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      if (!reducedMotion) {
        const sweepX = ((tNorm * 1.6) % 1.4 - 0.2) * w;
        const flare = ctx.createLinearGradient(sweepX - 180, 0, sweepX + 180, h);
        flare.addColorStop(0, 'rgba(255,255,255,0)');
        flare.addColorStop(0.5, `${primary}28`);
        flare.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = flare;
        ctx.fillRect(0, 0, w, h);
      }

      // Anamorphic Cinema Letterbox Bars (top & bottom)
      ctx.fillStyle = '#030408';
      ctx.fillRect(0, 0, w, 58);
      ctx.fillRect(0, h - 58, w, 58);

      // Top metadata strip
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = primary;
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.fillText(`MERIDIAN PREVIEW REEL · ${event.metaLine.toUpperCase()}`, 34, 29);

      // Animated scene slate fade in/out
      const fadeAlpha =
        sceneLocal < 0.15
          ? sceneLocal / 0.15
          : sceneLocal > 0.85
          ? (1 - sceneLocal) / 0.15
          : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0.15, Math.min(1, fadeAlpha));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.font = '800 54px Outfit, system-ui, sans-serif';
      ctx.fillText(event.title.toUpperCase(), w / 2, h * 0.48);

      ctx.fillStyle = primary;
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(scenes[sceneIndex] ?? '', w / 2, h * 0.59);
      ctx.restore();

      // Bottom tagline inside lower bar
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        event.trailerMeta?.tagline ?? `${event.dateLabel} · Select seats in 3D`,
        w / 2,
        h - 29
      );
    };

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (playingRef.current) {
        progressRef.current = (progressRef.current + dt) % CLIP_DURATION_SEC;
        uiSyncAccum += dt;
        if (uiSyncAccum >= 0.12) {
          uiSyncAccum = 0;
          setProgressSec(progressRef.current);
        }
      }
      drawFrame(progressRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    drawFrame(progressRef.current);
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [event]);

  if (!event) return null;

  const formatTime = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/85 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movie-clip-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#0a0f1d] text-white shadow-2xl focus:outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white">
              <Film className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="movie-clip-title"
                className="font-display text-sm font-bold text-white truncate sm:text-base"
              >
                {event.title} · Movie Preview Clip
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {event.trailerMeta?.durationLabel ?? '0:18 Preview Reel'} · {event.dateLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close movie preview clip"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative bg-black">
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            className="aspect-video w-full block bg-black"
          />
        </div>

        <div className="space-y-3 border-t border-white/10 bg-[#0e1526] px-4 pt-3 pb-safe sm:px-5 sm:pb-4">
          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label="Seek movie preview clip"
              min={0}
              max={CLIP_DURATION_SEC}
              step={0.1}
              value={progressSec}
              onChange={(e) => {
                const val = Number(e.target.value);
                progressRef.current = val;
                setProgressSec(val);
              }}
              className="h-2 flex-1 cursor-pointer accent-rose-500"
            />
            <span className="font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
              {formatTime(progressSec)} / {formatTime(CLIP_DURATION_SEC)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="clip-play-pause-btn"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/25 cursor-pointer"
              >
                {playing ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  progressRef.current = 0;
                  setProgressSec(0);
                  setPlaying(true);
                }}
                aria-label="Restart movie clip"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Replay</span>
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-label={soundEnabled ? 'Mute preview audio' : 'Unmute preview audio'}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span className="hidden sm:inline">Audio On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span className="hidden sm:inline">Muted</span>
                  </>
                )}
              </button>
            </div>

            {onBookMovie && (
              <button
                type="button"
                data-testid="clip-book-movie-btn"
                onClick={() => {
                  const target = event;
                  onClose();
                  onBookMovie(target);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Book Seats</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
