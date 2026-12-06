import { useMemo } from 'react';
import { CheckCircle2, Download, ShieldCheck, Ticket, X } from 'lucide-react';
import { EVENTS } from '../data/events';
import { formatINR, type ConfirmedBooking } from '../utils/bookingLogic';

interface TicketPassModalProps {
  booking: ConfirmedBooking;
  onClose: () => void;
}

function buildQrGrid(seedText: string, size = 13): boolean[][] {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const grid: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 4 && c < 4;
      const inTopRight = r < 4 && c >= size - 4;
      const inBottomLeft = r >= size - 4 && c < 4;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const lr = r < 4 ? r : r - (size - 4);
        const lc = c < 4 ? c : c - (size - 4);
        row.push(
          lr === 0 ||
            lr === 3 ||
            lc === 0 ||
            lc === 3 ||
            (lr === 1 && lc === 1) ||
            (lr === 2 && lc === 2)
        );
      } else {
        h ^= (r * 31 + c * 17) >>> 0;
        h = Math.imul(h, 16777619);
        row.push((h & 1) === 1);
      }
    }
    grid.push(row);
  }
  return grid;
}

function downloadTicketPng(booking: ConfirmedBooking, qrGrid: boolean[][]) {
  const w = 720;
  const h = 440;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0e1526';
  ctx.fillRect(0, 0, w, 118);

  ctx.fillStyle = '#f59e0b';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('MERIDIAN VERIFIED E-TICKET  ·  PAID', 38, 46);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px Outfit, system-ui, sans-serif';
  ctx.fillText(booking.eventTitle, 38, 90);

  ctx.fillStyle = '#475569';
  ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${booking.venueName}  ·  ${booking.showtime}`, 38, 162);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`SEATS: ${booking.seats.map((s) => s.id).join(', ')}`, 38, 224);

  ctx.fillStyle = '#e11d48';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`PAID: ${formatINR(booking.pricing.total)}`, 38, 274);

  if (booking.verifiedPhoneMasked) {
    ctx.fillStyle = '#059669';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`VERIFIED MOBILE: ${booking.verifiedPhoneMasked}`, 38, 322);
  }

  ctx.fillStyle = '#64748b';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText(
    `ID: ${booking.bookingId}${booking.passSignature ? `  ·  SIG: ${booking.passSignature}` : ''}`,
    38,
    370
  );

  const qrSize = 156;
  const qx = w - qrSize - 42;
  const qy = 178;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.fillRect(qx - 10, qy - 10, qrSize + 20, qrSize + 20);
  ctx.strokeRect(qx - 10, qy - 10, qrSize + 20, qrSize + 20);
  const cell = qrSize / qrGrid.length;
  ctx.fillStyle = '#0f172a';
  qrGrid.forEach((row, r) => {
    row.forEach((on, c) => {
      if (on) ctx.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
    });
  });

  const link = document.createElement('a');
  link.download = `Meridian-Ticket-${booking.bookingId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export default function TicketPassModal({ booking, onClose }: TicketPassModalProps) {
  const eventImage = useMemo(() => {
    const found = EVENTS.find((e) => e.id === booking.eventId);
    if (found) return found.image;
    if (booking.venueType === 'cinema') {
      return '/src/assets/images/hero_eetha_cinema_1796533406131.webp';
    }
    if (booking.venueType === 'football') {
      return '/src/assets/images/football_stadium_night_1796533408139.webp';
    }
    return '/src/assets/images/concert_arena_show_1796533408837.webp';
  }, [booking.eventId, booking.venueType]);

  const qrGrid = useMemo(
    () =>
      buildQrGrid(
        `${booking.bookingId}:${booking.passSignature ?? ''}:${booking.seats
          .map((s) => s.id)
          .join(',')}`
      ),
    [booking.bookingId, booking.passSignature, booking.seats]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-pass-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:rounded-2xl">
        {/* Obsidian Ticket Header */}
        <div className="flex items-center justify-between bg-[#0e1526] px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <div>
              <h3
                id="ticket-pass-title"
                className="font-display text-base font-bold text-white"
              >
                Payment Done · E-Ticket Ready
              </h3>
              <p className="font-mono text-xs text-emerald-300">
                {booking.bookingId} · PAID
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket"
            className="rounded-lg border border-white/15 bg-white/8 p-1.5 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Ticket Body */}
        <div className="px-6 py-5">
          <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <img
              src={eventImage}
              alt={booking.eventTitle}
              referrerPolicy="no-referrer"
              className="h-16 w-20 shrink-0 rounded-lg object-cover"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-600">
                <Ticket className="h-3 w-3" aria-hidden="true" />
                <span>Verified Entry Pass</span>
              </div>
              <p className="mt-0.5 font-display text-base font-bold text-slate-950 truncate">
                {booking.eventTitle}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 truncate">
                {booking.venueName}
                {booking.venueAreaTag ? ` · ${booking.venueAreaTag}` : ''} ·{' '}
                {booking.showtime}
              </p>
            </div>
          </div>

          {booking.verifiedPhoneMasked && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {booking.verifiedPhoneMasked === 'Instant Pass'
                  ? 'Verified Instant E-Ticket'
                  : `Pass Holder: ${booking.verifiedPhoneMasked}`}
              </span>
              {booking.passSignature && (
                <span className="font-mono text-[11px] text-emerald-700">
                  SIG {booking.passSignature}
                </span>
              )}
            </div>
          )}

          {/* Perforated Divider */}
          <div className="relative my-5 border-t border-dashed border-slate-300">
            <span
              aria-hidden="true"
              className="absolute -left-9 -top-3 h-6 w-6 rounded-full bg-slate-950/75"
            />
            <span
              aria-hidden="true"
              className="absolute -right-9 -top-3 h-6 w-6 rounded-full bg-slate-950/75"
            />
          </div>

          {/* Seats + QR Pass */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  Reserved Seats ({booking.seats.length})
                </p>
                <p
                  data-testid="ticket-seats-list"
                  className="mt-1 font-mono text-sm font-bold text-slate-950"
                >
                  {booking.seats.map((s) => s.id).join(' · ')}
                </p>
              </div>

              <div className="space-y-1 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Tickets</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatINR(booking.pricing.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Booking Fee</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatINR(booking.pricing.bookingFee)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-bold text-slate-950">
                  <span>Total Paid</span>
                  <span className="font-mono text-emerald-700 tabular-nums">
                    {formatINR(booking.pricing.total)}
                  </span>
                </div>
              </div>
            </div>

            {/* Crisp Deterministic Entry QR Code */}
            <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs">
              <svg
                width="96"
                height="96"
                viewBox={`0 0 ${qrGrid.length} ${qrGrid.length}`}
                aria-label={`Entry QR code for ${booking.bookingId}`}
              >
                {qrGrid.map((row, r) =>
                  row.map((on, c) =>
                    on ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c}
                        y={r}
                        width={1}
                        height={1}
                        fill="#0f172a"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={() => downloadTicketPng(booking, qrGrid)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Save Ticket</span>
          </button>

          <button
            type="button"
            data-testid="modal-done-btn"
            onClick={onClose}
            className="flex-1 rounded-xl bg-slate-950 py-2.5 text-sm font-bold text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
