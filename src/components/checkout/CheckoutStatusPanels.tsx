import { AlertTriangle, CheckCircle2, Lock, XCircle } from 'lucide-react';
import { formatINR, type PricingResult } from '../../utils/bookingLogic';
import { formatCountdownMMSS } from '../../utils/razorpayClient';

interface SandboxPayPanelProps {
  orderId: string;
  keyId: string;
  serverPricing: PricingResult;
  remainingSeconds: number;
  busy: boolean;
  onSuccess: () => void;
  onFail: () => void;
}

export function SandboxPayPanel({
  orderId,
  keyId,
  serverPricing,
  remainingSeconds,
  busy,
  onSuccess,
  onFail,
}: SandboxPayPanelProps) {
  return (
    <div data-testid="razorpay-sandbox-panel" className="mt-5 space-y-4">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
        <div className="flex items-start gap-2.5">
          <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold">Razorpay TEST MODE · Server Sandbox Order</p>
            <p className="mt-1 text-amber-900">
              Order <span className="font-mono font-semibold">{orderId}</span> for{' '}
              <strong>{formatINR(serverPricing.total)}</strong> is locked for{' '}
              <span className="font-mono font-bold">{formatCountdownMMSS(remainingSeconds)}</span>.
            </p>
            <p className="mt-1.5 text-[11px] text-amber-800">
              Live Razorpay Test Key ID: <span className="font-mono">{keyId}</span>. Add{' '}
              <span className="font-mono">RAZORPAY_KEY_SECRET</span> in environment variables to open Razorpay&apos;s hosted Test Checkout popup.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        <button
          type="button"
          data-testid="sandbox-pay-success-btn"
          disabled={busy}
          onClick={onSuccess}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-600 disabled:bg-slate-300 cursor-pointer"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>
            {busy
              ? 'Verifying Signature...'
              : `Complete Test Payment (${formatINR(serverPricing.total)})`}
          </span>
        </button>

        <button
          type="button"
          data-testid="sandbox-pay-fail-btn"
          disabled={busy}
          onClick={onFail}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
        >
          <XCircle className="h-4 w-4" aria-hidden="true" />
          <span>Simulate Payment Failure (Verify Seat Release)</span>
        </button>
      </div>
    </div>
  );
}

export function CheckoutFailedPanel({ failureReason }: { failureReason: string | null }) {
  return (
    <div data-testid="checkout-failed-panel" className="mt-5 space-y-4">
      <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
        <div className="flex items-start gap-2.5">
          <XCircle className="h-5 w-5 text-rose-600 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold text-rose-950">Payment Failed or Cancelled</p>
            <p className="mt-1 leading-relaxed">
              {failureReason ||
                'Your payment was not verified. No ticket was issued and seats were released.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CheckoutOfflineDemoPanel() {
  return (
    <div data-testid="checkout-offline-demo-panel" className="mt-5 space-y-3">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Payment Server Unreachable</p>
            <p className="mt-1 leading-relaxed">
              Cannot verify Razorpay payments while the backend API is offline. You may issue a local preview pass explicitly labeled <strong>DEMO (UNVERIFIED)</strong> — it will not represent a verified payment.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
