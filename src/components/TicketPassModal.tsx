import { useMemo } from 'react';
import { CheckCircle2, Download, Ticket, X } from 'lucide-react';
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
        row.push(lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr === 1 && lc === 1) || (lr === 2 && lc === 2));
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
  const h = 420;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0b101c';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  ctx.fillStyle = '#f59e0b';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText(`MERIDIAN E-TICKET  ·  PAID`, 40, 56);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 32px Outfit, system-ui, sans-serif';
  ctx.fillText(booking.eventTitle, 40, 108);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${booking.venueName}  ·  ${booking.showtime}`, 40, 142);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText(`SEATS: ${booking.seats.map((s) => s.id).join(', ')}`, 40, 210);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`PAID: ${formatINR(booking.pricing.total)}`, 40, 260);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(`BOOKING ID: ${booking.bookingId}`, 40, 340);

  // QR Box on right
  const qrSize = 156;
  const qx = w - qrSize - 44;
  const qy = 148;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qx - 10, qy - 10, qrSize + 20, qrSize + 20);
  const cell = qrSize / qrGrid.length;
  ctx.fillStyle = '#070a12';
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
  const event = useMemo(
    () => EVENTS.find((e) => e.id === booking.eventId),
    [booking.eventId]
  );

  const qrGrid = useMemo(
    () => buildQrGrid(`${booking.bookingId}:${booking.seats.map((s) => s.id).join(',')}`),
    [booking.bookingId, booking.seats]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/82 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-pass-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-t-3xl border border-white/15 bg-[#0d1322] shadow-2xl sm:rounded-2xl">
        {/* Ticket Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-emerald-500/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <div>
              <h3
                id="ticket-pass-title"
                className="font-display text-base font-bold text-slate-50"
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
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Event Banner + Seat Details */}
        <div className="px-6 py-5">
          <div className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            {event && (
              <img
                src={event.image}
                alt={booking.eventTitle}
                referrerPolicy="no-referrer"
                className="h-16 w-20 shrink-0 rounded-lg object-cover"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                <Ticket className="h-3 w-3" aria-hidden="true" />
                <span>Verified Entry Pass</span>
              </div>
              <p className="mt-0.5 font-display text-base font-bold text-slate-50 truncate">
                {booking.eventTitle}
              </p>
              <p className="mt-0.5 text-xs text-slate-400 truncate">
                {booking.venueName}
                {booking.venueAreaTag ? ` · ${booking.venueAreaTag}` : ''} · {booking.showtime}
              </p>
            </div>
          </div>

          {/* Perforated Divider */}
          <div className="relative my-5 border-t border-dashed border-white/20">
            <span
              aria-hidden="true"
              className="absolute -left-9 -top-3 h-6 w-6 rounded-full bg-black/82"
            />
            <span
              aria-hidden="true"
              className="absolute -right-9 -top-3 h-6 w-6 rounded-full bg-black/82"
            />
          </div>

          {/* Seats + QR Pass */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Reserved Seats ({booking.seats.length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {booking.seats.map((s) => (
                    <span
                      key={s.id}
                      className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-amber-200"
                    >
                      {s.id}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1 text-xs text-slate-400">
                <div className="flex justify-between">
                  <span>Tickets</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {formatINR(booking.pricing.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Booking Fee</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {formatINR(booking.pricing.bookingFee)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-semibold text-slate-50">
                  <span>Total Paid</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {formatINR(booking.pricing.total)}
                  </span>
                </div>
              </div>
            </div>

            {/* Crisp Deterministic Entry QR Code */}
            <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-inner">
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
                        fill="#070a12"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex gap-2.5 border-t border-white/10 px-6 py-4">
          <button
            type="button"
            onClick={() => downloadTicketPng(booking, qrGrid)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/14 bg-white/6 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/12 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Save Ticket</span>
          </button>

          <button
            type="button"
            data-testid="modal-done-btn"
            onClick={onClose}
            className="flex-1 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
