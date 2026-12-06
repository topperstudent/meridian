import type { ConfirmedBooking } from '../src/utils/bookingLogic.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function prefersHtmlResponse(acceptHeader: string | undefined): boolean {
  if (typeof acceptHeader !== 'string') return false;
  return acceptHeader.includes('text/html') && !acceptHeader.startsWith('application/json');
}

export function renderTicketVerifyErrorHtml(status: number, message: string): string {
  const safeMsg = escapeHtml(message);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Meridian Ticket Verification (${status})</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#f4f6fb; color:#0f172a; padding:24px; }
    .card { max-width:520px; margin:24px auto; background:#fff; border:1px solid #e2e8f0; border-radius:16px; overflow:hidden; box-shadow:0 16px 40px rgba(15,23,42,.08); }
    .hdr { background:#0e1526; color:#fff; padding:20px 24px; }
    .hdr small { color:#f59e0b; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
    .hdr h1 { margin:6px 0 0; font-size:20px; }
    .body { padding:24px; }
    .err { background:#fff1f2; border:1px solid #fecdd3; color:#881337; padding:14px 16px; border-radius:12px; font-size:14px; line-height:1.5; }
    .btn { display:inline-block; margin-top:18px; background:#0e1526; color:#fff; text-decoration:none; padding:11px 18px; border-radius:10px; font-size:13px; font-weight:700; }
  </style>
</head>
<body>
  <main class="card">
    <div class="hdr">
      <small>Meridian Gate Pass</small>
      <h1>Verification Notice</h1>
    </div>
    <div class="body">
      <div class="err">${safeMsg}</div>
      <a class="btn" href="/">Return to Meridian Events</a>
    </div>
  </main>
</body>
</html>`;
}

export function renderTicketVerifyHtml(
  booking: ConfirmedBooking,
  validForEntry: boolean,
  code?: string
): string {
  const status = booking.paymentStatus ?? (booking.isDemo ? 'demo' : 'paid_test');
  let statusTitle = 'Valid E-Ticket · Ready for Entry';
  let statusColor = '#047857';
  let statusBg = '#ecfdf5';
  let statusBorder = '#a7f3d0';

  if (status === 'cancelled') {
    statusTitle = 'Cancelled · Entry Denied';
    statusColor = '#be123c';
    statusBg = '#fff1f2';
    statusBorder = '#fecdd3';
  } else if (status === 'redeemed') {
    statusTitle = 'Already Redeemed · Checked In';
    statusColor = '#0369a1';
    statusBg = '#f0f9ff';
    statusBorder = '#bae6fd';
  } else if (booking.isDemo || status === 'demo') {
    statusTitle = 'Demo Pass · Sandbox Entry';
    statusColor = '#b45309';
    statusBg = '#fffbeb';
    statusBorder = '#fde68a';
  } else if (!validForEntry) {
    statusTitle = 'Invalid for Entry';
    statusColor = '#be123c';
    statusBg = '#fff1f2';
    statusBorder = '#fecdd3';
  }

  const seatsHtml = booking.seats
    .map(
      (s) =>
        `<span style="display:inline-block;background:#0e1526;color:#fff;font-family:ui-monospace,monospace;font-weight:700;font-size:13px;padding:6px 11px;border-radius:8px;margin:4px 6px 0 0;">${escapeHtml(s.id)}</span>`
    )
    .join('');

  const interactiveUrl = `/verify/${encodeURIComponent(booking.bookingId)}${
    code ? `?code=${encodeURIComponent(code)}` : ''
  }`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Meridian Pass ${escapeHtml(booking.bookingId)}</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#f4f6fb; color:#0f172a; padding:20px; }
    .card { max-width:560px; margin:16px auto; background:#fff; border:1px solid #e2e8f0; border-radius:18px; overflow:hidden; box-shadow:0 16px 40px rgba(15,23,42,.08); }
    .hdr { background:#0e1526; color:#fff; padding:22px 24px; }
    .tag { color:#f59e0b; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
    .hdr h1 { margin:6px 0 4px; font-size:22px; line-height:1.25; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .sub { color:#cbd5e1; font-size:12px; }
    .body { padding:22px 24px; }
    .status { background:${statusBg}; border:1px solid ${statusBorder}; color:${statusColor}; border-radius:12px; padding:12px 14px; font-weight:700; font-size:14px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin:16px 0; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:14px; }
    .lbl { font-size:11px; font-weight:700; text-transform:uppercase; color:#64748b; letter-spacing:.05em; }
    .val { margin-top:4px; font-size:14px; font-weight:700; color:#0f172a; }
    .actions { display:flex; flex-wrap:wrap; gap:10px; margin-top:20px; }
    .btn-primary { background:#0e1526; color:#fff; text-decoration:none; padding:11px 16px; border-radius:10px; font-size:13px; font-weight:700; }
    .btn-secondary { background:#fff; color:#0f172a; border:1px solid #cbd5e1; text-decoration:none; padding:11px 16px; border-radius:10px; font-size:13px; font-weight:700; }
  </style>
</head>
<body>
  <main class="card">
    <div class="hdr">
      <div class="tag">Meridian Digital E-Ticket</div>
      <h1>${escapeHtml(booking.eventTitle)}</h1>
      <div class="sub mono">BOOKING ${escapeHtml(booking.bookingId)}${
    booking.passSignature ? ` · SIG ${escapeHtml(booking.passSignature)}` : ''
  }</div>
    </div>
    <div class="body">
      <div class="status">${escapeHtml(statusTitle)}</div>
      <div class="grid">
        <div>
          <div class="lbl">Venue</div>
          <div class="val">${escapeHtml(booking.venueName)}</div>
        </div>
        <div>
          <div class="lbl">Date &amp; Showtime</div>
          <div class="val">${
            booking.eventDateLabel ? `${escapeHtml(booking.eventDateLabel)} · ` : ''
          }<span class="mono" style="color:#be123c">${escapeHtml(booking.showtime)}</span></div>
        </div>
        <div>
          <div class="lbl">Verified Mobile</div>
          <div class="val mono">${escapeHtml(booking.verifiedPhoneMasked || 'Protected Pass')}</div>
        </div>
        <div>
          <div class="lbl">Pass Status</div>
          <div class="val mono">${escapeHtml(status.toUpperCase())}</div>
        </div>
      </div>
      <div>
        <div class="lbl">Confirmed Seats (${booking.seats.length})</div>
        <div style="margin-top:6px;">${seatsHtml}</div>
      </div>
      <div class="actions">
        <a class="btn-primary" href="${interactiveUrl}">Open Interactive Gate Scanner</a>
        <a class="btn-secondary" href="/">Back to Events</a>
      </div>
    </div>
  </main>
</body>
</html>`;
}
