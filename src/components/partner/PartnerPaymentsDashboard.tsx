import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeIndianRupee,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { isFirebaseToken } from '../../services/firestoreService';
import { safeFetchJson } from '../../utils/apiClient';
import { formatINR, type PaymentMethodType } from '../../utils/bookingLogic';
import { isLocalFallbackToken } from '../../utils/localFallback';
import type { PartnerSession } from '../PartnerStudio';

interface PartnerPaymentRecord {
  bookingId: string;
  eventId: string;
  eventTitle: string;
  venueId: string;
  venueName: string;
  showtime: string;
  seatCount: number;
  seatIds: string[];
  subtotal: number;
  bookingFee: number;
  total: number;
  paymentMethod: PaymentMethodType;
  paymentStatus: 'paid_test' | 'demo' | 'cancelled' | 'redeemed';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  verifiedPhoneMasked: string;
  createdAt: string;
  isDemo: boolean;
}

interface PartnerPaymentsSummary {
  grossRevenue: number;
  platformFees: number;
  netPayout: number;
  paidCount: number;
  cancelledCount: number;
  refundedTotal: number;
}

interface PartnerPaymentsDashboardProps {
  authToken: string;
  session: PartnerSession;
  onSignOut: () => void;
}

const EMPTY_SUMMARY: PartnerPaymentsSummary = {
  grossRevenue: 0,
  platformFees: 0,
  netPayout: 0,
  paidCount: 0,
  cancelledCount: 0,
  refundedTotal: 0,
};

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replaceAll('"', '""')}"`;
}

function statusBadgeClass(status: PartnerPaymentRecord['paymentStatus']): string {
  if (status === 'paid_test') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (status === 'redeemed') return 'bg-sky-50 text-sky-800 border-sky-200';
  if (status === 'cancelled') return 'bg-rose-50 text-rose-800 border-rose-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

function statusLabel(status: PartnerPaymentRecord['paymentStatus']): string {
  if (status === 'paid_test') return 'Paid (Test)';
  if (status === 'redeemed') return 'Checked In';
  if (status === 'cancelled') return 'Cancelled';
  return 'Demo';
}

export default function PartnerPaymentsDashboard({
  authToken,
  session,
  onSignOut,
}: PartnerPaymentsDashboardProps) {
  const [summary, setSummary] = useState<PartnerPaymentsSummary>(EMPTY_SUMMARY);
  const [transactions, setTransactions] = useState<PartnerPaymentRecord[]>([]);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'cancelled'>('all');

  const isClientOnlySession = isFirebaseToken(authToken) || isLocalFallbackToken(authToken);

  const loadPayments = useCallback(async () => {
    if (isClientOnlySession) {
      setLoading(false);
      setTransactions([]);
      setSummary(EMPTY_SUMMARY);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const res = await safeFetchJson<{
      ok?: boolean;
      razorpayConfigured?: boolean;
      summary?: PartnerPaymentsSummary;
      transactions?: PartnerPaymentRecord[];
      error?: string;
    }>('/api/partner/payments', {
      headers: { Authorization: `Bearer ${authToken}` },
    });

    if (res.status === 401) {
      onSignOut();
      return;
    }
    if (!res.ok || !res.data?.ok) {
      setErrorMsg(res.error || res.data?.error || 'Could not load partner payments ledger.');
      setLoading(false);
      return;
    }

    setRazorpayConfigured(Boolean(res.data.razorpayConfigured));
    setSummary(res.data.summary ?? EMPTY_SUMMARY);
    setTransactions(Array.isArray(res.data.transactions) ? res.data.transactions : []);
    setLoading(false);
  }, [authToken, isClientOnlySession, onSignOut]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter === 'paid' && tx.paymentStatus === 'cancelled') return false;
      if (statusFilter === 'cancelled' && tx.paymentStatus !== 'cancelled') return false;
      if (!q) return true;
      return (
        tx.bookingId.toLowerCase().includes(q) ||
        tx.eventTitle.toLowerCase().includes(q) ||
        tx.venueName.toLowerCase().includes(q) ||
        (tx.razorpayOrderId ?? '').toLowerCase().includes(q) ||
        (tx.razorpayPaymentId ?? '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, statusFilter, transactions]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const header = [
      'Booking ID',
      'Event',
      'Venue',
      'Showtime',
      'Seats',
      'Method',
      'Subtotal (INR)',
      'Convenience Fee (INR)',
      'Total (INR)',
      'Status',
      'Razorpay Order ID',
      'Razorpay Payment ID',
      'Customer Mobile',
      'Time',
    ];
    const rows = filtered.map((tx) => [
      tx.bookingId,
      tx.eventTitle,
      tx.venueName,
      tx.showtime,
      tx.seatIds.join(' '),
      tx.paymentMethod.toUpperCase(),
      tx.subtotal,
      tx.bookingFee,
      tx.total,
      statusLabel(tx.paymentStatus),
      tx.razorpayOrderId ?? '',
      tx.razorpayPaymentId ?? '',
      tx.verifiedPhoneMasked,
      tx.createdAt,
    ]);
    const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `meridian-payments-${session.role}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section data-testid="partner-payments-dashboard" className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Gross Collections</p>
          <p data-testid="payments-gross-kpi" className="mt-1 font-mono text-2xl font-bold text-slate-950 tabular-nums">
            {formatINR(summary.grossRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{summary.paidCount} verified orders</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Organizer Net Payout</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatINR(summary.netPayout)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Ticket face value (before fees)</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Convenience Fees</p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {formatINR(summary.platformFees)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">10% platform &amp; GST fee</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Cancelled / Released</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-700 tabular-nums">
            {formatINR(summary.refundedTotal)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{summary.cancelledCount} cancelled bookings</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <BadgeIndianRupee className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-slate-950">
                {session.role === 'admin' ? 'Platform Razorpay Payments Ledger' : 'Organizer Payments Ledger'}
              </h2>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span>
                {razorpayConfigured
                  ? 'Connected to Razorpay Test Mode credentials (server-verified signatures).'
                  : 'Showing sandbox test bookings verified on the Meridian server.'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadPayments()}
              disabled={loading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search booking, order ID, venue..."
              aria-label="Search payment transactions"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-950 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'paid', label: 'Paid & Checked In' },
                { id: 'cancelled', label: 'Cancelled' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === f.id ? 'bg-slate-950 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {isClientOnlySession ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-5 text-center text-xs text-amber-900">
            Sign in with a Partner / Admin server session (email sign-in or 1-Click Partner Demo) to inspect live Razorpay payment settlements.
          </div>
        ) : loading ? (
          <div className="mt-4 py-10 text-center text-xs font-medium text-slate-500">
            Loading verified payment transactions...
          </div>
        ) : filtered.length === 0 ? (
          <div
            data-testid="payments-empty-state"
            className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center"
          >
            <p className="text-sm font-bold text-slate-800">No payments recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              {session.role === 'admin'
                ? 'Confirmed customer Razorpay test orders across all venues will appear here.'
                : 'Confirmed customer Razorpay test orders for your published venues will appear here.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-3">Booking</th>
                  <th className="py-2.5 pr-3">Event &amp; Venue</th>
                  <th className="py-2.5 pr-3">Seats</th>
                  <th className="py-2.5 pr-3">Method</th>
                  <th className="py-2.5 pr-3">Razorpay Ref</th>
                  <th className="py-2.5 pr-3 text-right">Total</th>
                  <th className="py-2.5 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => (
                  <tr key={tx.bookingId} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-3 align-top">
                      <span className="font-mono font-bold text-slate-950">{tx.bookingId}</span>
                      <span className="block text-[11px] text-slate-500">{tx.createdAt} · {tx.verifiedPhoneMasked}</span>
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <span className="font-semibold text-slate-900">{tx.eventTitle}</span>
                      <span className="block text-[11px] text-slate-500">{tx.venueName} · {tx.showtime}</span>
                    </td>
                    <td className="py-3 pr-3 align-top font-mono text-slate-700">
                      {tx.seatIds.join(', ')}
                    </td>
                    <td className="py-3 pr-3 align-top uppercase font-semibold text-slate-700">
                      {tx.paymentMethod}
                    </td>
                    <td className="py-3 pr-3 align-top font-mono text-[11px] text-slate-600">
                      {tx.razorpayPaymentId || tx.razorpayOrderId || 'Verified'}
                    </td>
                    <td className="py-3 pr-3 align-top text-right font-mono font-bold text-slate-950 tabular-nums">
                      {formatINR(tx.total)}
                      <span className="block text-[10px] font-normal text-slate-500">
                        Fee {formatINR(tx.bookingFee)}
                      </span>
                    </td>
                    <td className="py-3 pl-3 align-top text-right">
                      <span className={`inline-block rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(tx.paymentStatus)}`}>
                        {statusLabel(tx.paymentStatus)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
