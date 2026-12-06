import type { FormEvent } from 'react';
import { Mail, Phone, ShieldCheck, User } from 'lucide-react';
import type { CustomerValidationErrors } from '../../utils/bookingLogic';

interface CheckoutDetailsFormProps {
  fullName: string;
  phone: string;
  email: string;
  fieldErrors: CustomerValidationErrors;
  busy: boolean;
  onChangeFullName: (val: string) => void;
  onChangePhone: (val: string) => void;
  onChangeEmail: (val: string) => void;
  onBlurField: (field: 'fullName' | 'mobile' | 'email') => void;
  onSubmit: (e: FormEvent) => void;
}

export default function CheckoutDetailsForm({
  fullName,
  phone,
  email,
  fieldErrors,
  busy,
  onChangeFullName,
  onChangePhone,
  onChangeEmail,
  onBlurField,
  onSubmit,
}: CheckoutDetailsFormProps) {
  return (
    <form
      id="customer-checkout-form"
      onSubmit={onSubmit}
      noValidate
      className="mt-5 space-y-4"
    >
      <div>
        <label
          htmlFor="checkout-fullname"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
        >
          <User className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>Full Name *</span>
        </label>
        <input
          id="checkout-fullname"
          data-testid="fullname-input"
          type="text"
          autoComplete="name"
          required
          aria-invalid={Boolean(fieldErrors.fullName)}
          aria-describedby={fieldErrors.fullName ? 'error-fullname' : undefined}
          placeholder="e.g. Aarav Sharma"
          value={fullName}
          onChange={(e) => onChangeFullName(e.target.value)}
          onBlur={() => onBlurField('fullName')}
          disabled={busy}
          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
        />
        {fieldErrors.fullName && (
          <p id="error-fullname" data-testid="error-fullname" className="mt-1 text-xs font-medium text-rose-700">
            {fieldErrors.fullName}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="checkout-phone"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
        >
          <Phone className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>Indian Mobile Number *</span>
        </label>
        <input
          id="checkout-phone"
          data-testid="phone-input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          aria-invalid={Boolean(fieldErrors.mobile)}
          aria-describedby={fieldErrors.mobile ? 'error-phone' : undefined}
          placeholder="e.g. 9876543210 or +91 9876543210"
          value={phone}
          onChange={(e) => onChangePhone(e.target.value)}
          onBlur={() => onBlurField('mobile')}
          disabled={busy}
          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
        />
        {fieldErrors.mobile && (
          <p id="error-phone" data-testid="error-phone" className="mt-1 text-xs font-medium text-rose-700">
            {fieldErrors.mobile}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="checkout-email"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
        >
          <Mail className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>Email Address (for Digital Ticket) *</span>
        </label>
        <input
          id="checkout-email"
          data-testid="email-input"
          type="email"
          autoComplete="email"
          required
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? 'error-email' : undefined}
          placeholder="e.g. aarav@example.com"
          value={email}
          onChange={(e) => onChangeEmail(e.target.value)}
          onBlur={() => onBlurField('email')}
          disabled={busy}
          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base font-medium text-slate-950 placeholder:text-slate-400 focus:border-slate-950 focus:outline-none sm:text-sm"
        />
        {fieldErrors.email && (
          <p id="error-email" data-testid="error-email" className="mt-1 text-xs font-medium text-rose-700">
            {fieldErrors.email}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
        <p className="flex items-center gap-1.5 font-semibold">
          <ShieldCheck className="h-4 w-4 text-sky-700 shrink-0" aria-hidden="true" />
          <span>Razorpay TEST MODE Checkout</span>
        </p>
        <p className="mt-1 text-[11px] text-sky-800">
          Seats are locked atomically on the server and total fare is calculated strictly on the backend before opening Razorpay Checkout. No live money is debited.
        </p>
      </div>
    </form>
  );
}
