import { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Landmark,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { formatINR, type PaymentMethodType, type PricingResult } from '../../utils/bookingLogic';

interface PaymentOptionsPanelProps {
  customerName: string;
  selectedMethod: PaymentMethodType;
  selectedSubLabel: string;
  seatCount: number;
  busy: boolean;
  onSelectMethod: (method: PaymentMethodType, subLabel: string) => void;
  onBackToDetails: () => void;
}

interface AllOptionGroup {
  id: Exclude<PaymentMethodType, 'razorpay'>;
  title: string;
  badges: string[];
  icon: typeof Smartphone;
  subOptions: string[];
}

const ALL_PAYMENT_GROUPS: AllOptionGroup[] = [
  {
    id: 'upi',
    title: 'UPI',
    badges: ['GPay', 'PhonePe', 'Paytm'],
    icon: Smartphone,
    subOptions: ['Google Pay', 'PhonePe UPI', 'Paytm UPI', 'UPI ID / QR Code'],
  },
  {
    id: 'card',
    title: 'Cards',
    badges: ['Visa', 'Mastercard', 'RuPay'],
    icon: CreditCard,
    subOptions: ['Credit Card', 'Debit Card', 'RuPay Card'],
  },
  {
    id: 'netbanking',
    title: 'Netbanking',
    badges: ['HDFC', 'ICICI', 'Axis'],
    icon: Landmark,
    subOptions: ['Axis Bank', 'HDFC Bank', 'ICICI Bank', 'BOB', 'Canara Bank', 'PNB'],
  },
  {
    id: 'emi',
    title: 'EMI',
    badges: ['No Cost', 'Cards'],
    icon: CalendarClock,
    subOptions: ['Credit Card EMI', 'Debit Card EMI'],
  },
  {
    id: 'wallet',
    title: 'Wallet',
    badges: ['PhonePe', 'Mobikwik'],
    icon: Wallet,
    subOptions: ['PhonePe Wallet', 'Mobikwik', 'Airtel Money'],
  },
  {
    id: 'paylater',
    title: 'Pay Later',
    badges: ['Simpl', 'LazyPay'],
    icon: Building2,
    subOptions: ['Simpl', 'LazyPay', 'ICICI PayLater'],
  },
];

function computeFeeBreakup(pricing: PricingResult): {
  amount: number;
  convenienceCharges: number;
  gstOnConvenience: number;
  totalCharges: number;
} {
  const gstOnConvenience = Math.round(pricing.bookingFee - pricing.bookingFee / 1.18);
  const convenienceCharges = Math.max(0, pricing.bookingFee - gstOnConvenience);
  return {
    amount: pricing.subtotal,
    convenienceCharges,
    gstOnConvenience,
    totalCharges: pricing.total,
  };
}

export default function PaymentOptionsPanel({
  customerName,
  selectedMethod,
  selectedSubLabel,
  seatCount,
  busy,
  onSelectMethod,
  onBackToDetails,
}: PaymentOptionsPanelProps) {
  const [expandedGroup, setExpandedGroup] = useState<AllOptionGroup['id'] | null>(
    selectedMethod === 'razorpay' ? 'upi' : selectedMethod
  );

  return (
    <div data-testid="razorpay-payment-options-panel" className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
      {/* Razorpay-style merchant trust banner matching user reference */}
      <div className="flex items-center justify-between gap-2 bg-[#1652f0] px-4 py-3 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToDetails}
            disabled={busy}
            aria-label="Back to customer details"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold leading-tight">
              Meridian Tickets
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-100">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Razorpay Trusted Business · Test Mode</span>
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 font-mono text-[11px] font-bold text-white">
          {seatCount} {seatCount === 1 ? 'seat' : 'seats'}
        </span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-base font-bold text-slate-950">Payment Options</h4>
          <span className="truncate text-[11px] font-medium text-slate-500">
            {customerName} · {selectedSubLabel}
          </span>
        </div>

        {/* Preferred quick options */}
        <div>
          <p className="mb-2 text-xs font-semibold text-slate-600">Preferred Payment Options</p>
          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              data-testid="pref-pay-upi"
              disabled={busy}
              onClick={() => {
                onSelectMethod('upi', 'Google Pay / UPI');
                setExpandedGroup('upi');
              }}
              className={`flex w-full items-center justify-between px-3.5 py-3 text-left transition-colors cursor-pointer ${
                selectedMethod === 'upi' ? 'bg-blue-50/70' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-slate-900">
                    UPI / QR Instant Pay
                  </span>
                  <span className="block text-[11px] text-slate-500">GPay · PhonePe · Paytm</span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="pref-pay-card"
              disabled={busy}
              onClick={() => {
                onSelectMethod('card', 'Credit / Debit Card');
                setExpandedGroup('card');
              }}
              className={`flex w-full items-center justify-between px-3.5 py-3 text-left transition-colors cursor-pointer ${
                selectedMethod === 'card' ? 'bg-blue-50/70' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-slate-900">Pay Via Card</span>
                  <span className="block text-[11px] text-slate-500">Visa · Mastercard · RuPay</span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* All Payment Options accordion */}
        <div>
          <p className="mb-2 text-xs font-semibold text-slate-600">All Payment Options</p>
          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {ALL_PAYMENT_GROUPS.map((group) => {
              const Icon = group.icon;
              const isExpanded = expandedGroup === group.id;
              const isSelected = selectedMethod === group.id;
              return (
                <div key={group.id}>
                  <button
                    type="button"
                    data-testid={`payment-group-${group.id}`}
                    aria-expanded={isExpanded}
                    disabled={busy}
                    onClick={() => {
                      setExpandedGroup(isExpanded ? null : group.id);
                      onSelectMethod(group.id, group.subOptions[0] ?? group.title);
                    }}
                    className={`flex w-full items-center justify-between px-3.5 py-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 text-[#1652f0]" aria-hidden="true" />
                      <span className="text-sm font-semibold text-slate-900">{group.title}</span>
                      <span className="hidden items-center gap-1 sm:inline-flex">
                        {group.badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                          >
                            {badge}
                          </span>
                        ))}
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isExpanded && (
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50/70 px-3.5 py-3">
                      {group.subOptions.map((sub) => {
                        const activeSub = isSelected && selectedSubLabel === sub;
                        return (
                          <button
                            key={sub}
                            type="button"
                            disabled={busy}
                            onClick={() => onSelectMethod(group.id, sub)}
                            className={`min-h-[38px] rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                              activeSub
                                ? 'border-[#1652f0] bg-blue-50 text-[#1652f0]'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            {sub}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] text-slate-600">
          <p className="font-semibold text-slate-800">Extra Fees Notice</p>
          <p className="mt-0.5">
            A 10% convenience fee (incl. GST) is verified by Meridian before issuing your verified Test Mode e-ticket.
          </p>
        </div>
      </div>
    </div>
  );
}

export function PaymentOptionsFooter({
  displayPricing,
  busy,
  onContinueAndPay,
}: {
  displayPricing: PricingResult;
  busy: boolean;
  onContinueAndPay: () => void;
}) {
  const [feeBreakupOpen, setFeeBreakupOpen] = useState(false);
  const fees = computeFeeBreakup(displayPricing);

  return (
    <div className="border-t border-slate-200 bg-white">
      {feeBreakupOpen && (
        <div
          data-testid="fee-breakup-sheet"
          className="border-b border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-6"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h5 className="font-display text-sm font-bold text-slate-950">Fee Breakup</h5>
            <button
              type="button"
              onClick={() => setFeeBreakupOpen(false)}
              aria-label="Close fee breakup"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <dl className="space-y-1.5 text-xs text-slate-700">
            <div className="flex items-center justify-between">
              <dt>Amount</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(fees.amount)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>Convenience Charges</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(fees.convenienceCharges)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>GST on Convenience Charges</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(fees.gstOnConvenience)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-950">
              <dt>Total Charges</dt>
              <dd className="font-mono tabular-nums">{formatINR(fees.totalCharges)}</dd>
            </div>
          </dl>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-safe sm:px-6 sm:pb-4">
        <div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-base font-bold text-slate-950 tabular-nums">
              {formatINR(fees.totalCharges)}
            </span>
            <span className="text-[11px] font-semibold text-emerald-700">+ Fee</span>
          </div>
          <button
            type="button"
            data-testid="toggle-fee-breakup-btn"
            onClick={() => setFeeBreakupOpen((v) => !v)}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-600 hover:text-slate-950 cursor-pointer"
          >
            <span>{feeBreakupOpen ? 'Hide Details' : 'View Details'}</span>
            {feeBreakupOpen ? (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>

        <button
          type="button"
          data-testid="payment-done-btn"
          disabled={busy}
          onClick={onContinueAndPay}
          className="inline-flex min-h-[44px] flex-1 max-w-[230px] items-center justify-center rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:bg-slate-300 cursor-pointer"
        >
          {busy ? 'Processing Payment...' : 'Payment Done'}
        </button>
      </div>
    </div>
  );
}
