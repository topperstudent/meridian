import crypto from 'node:crypto';
import type {
  ConfirmedBooking,
  PaymentMethodType,
  PricingResult,
  SeatData,
} from '../src/utils/bookingLogic.ts';
import { safeEqualHex } from './otpAuth.ts';

export type RazorpayOrderFetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status: number; json: () => Promise<Record<string, unknown>> }>;

export interface ConfirmBookingPayload {
  verificationToken: string;
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  paymentMethod: 'upi' | 'card' | 'netbanking';
  customerName?: string;
  customerEmail?: string;
}

export interface DirectBookingPayload {
  phone?: string;
  customerName?: string;
  customerEmail?: string;
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  paymentMethod: 'upi' | 'card' | 'netbanking';
}

export interface ConfirmBookingResult {
  ok: boolean;
  status: number;
  booking?: ConfirmedBooking;
  idempotentReplay?: boolean;
  slotKey?: string;
  error?: string;
}

export interface SeatLockRecord {
  lockId: string;
  slotKey: string;
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  seats: SeatData[];
  pricing: PricingResult;
  customerName: string;
  customerEmail: string;
  phoneHash: string;
  maskedPhone: string;
  createdAt: number;
  expiresAt: number;
  released: boolean;
  consumed: boolean;
  razorpayOrderId?: string;
  paymentMode?: 'razorpay_test' | 'test_simulator';
}

export interface CreateSeatLockPayload {
  eventId: string;
  venueId: string;
  showtime: string;
  seatIds: string[];
  customerName: string;
  phone: string;
  email: string;
}

export interface CreateSeatLockResult {
  ok: boolean;
  status: number;
  lockId?: string;
  slotKey?: string;
  seatIds?: string[];
  pricing?: PricingResult;
  maskedPhone?: string;
  expiresAt?: number;
  expiresInSeconds?: number;
  error?: string;
}

export interface CreateRazorpayOrderPayload extends CreateSeatLockPayload {
  lockId?: string;
}

export interface CreateRazorpayOrderResult {
  ok: boolean;
  status: number;
  mode?: 'razorpay_test' | 'test_simulator';
  razorpayConfigured?: boolean;
  orderId?: string;
  keyId?: string;
  amountPaise?: number;
  currency?: 'INR';
  lockId?: string;
  slotKey?: string;
  pricing?: PricingResult;
  expiresAt?: number;
  expiresInSeconds?: number;
  error?: string;
}

export interface VerifyRazorpayPaymentPayload {
  lockId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  clientAmountPaise?: number;
  paymentMethod?: PaymentMethodType;
}

export interface RazorpayWebhookResult {
  ok: boolean;
  status: number;
  handled?: boolean;
  event?: string;
  booking?: ConfirmedBooking;
  idempotentReplay?: boolean;
  slotKey?: string;
  error?: string;
}

export async function initiateRemoteRazorpayOrder(params: {
  lock: SeatLockRecord;
  keyId: string;
  keySecret: string;
  amountPaise: number;
  razorpayFetch: RazorpayOrderFetcher;
}): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
  try {
    const basicAuth = Buffer.from(`${params.keyId}:${params.keySecret}`).toString('base64');
    const rzpRes = await params.razorpayFetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: 'INR',
        receipt: params.lock.lockId,
        notes: {
          eventId: params.lock.eventId,
          venueId: params.lock.venueId,
          showtime: params.lock.showtime,
          seats: params.lock.seatIds.join(','),
        },
      }),
    });
    const rzpData = await rzpRes.json();
    const rzpOrderId = typeof rzpData.id === 'string' ? rzpData.id : '';
    if (!rzpRes.ok || !rzpOrderId) {
      return {
        ok: false,
        error: 'Unable to initiate Razorpay test order. Check Razorpay credentials.',
      };
    }
    return { ok: true, orderId: rzpOrderId };
  } catch {
    return {
      ok: false,
      error: 'Razorpay API unreachable while creating checkout order.',
    };
  }
}

export function verifyRazorpayPaymentSignature(params: {
  paymentMode: 'razorpay_test' | 'test_simulator' | undefined;
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
  hmacSecret: string;
}): { ok: boolean; status: number; error?: string } {
  if (params.paymentMode === 'razorpay_test') {
    if (!params.keySecret) {
      return { ok: false, status: 500, error: 'Razorpay verification secret unavailable.' };
    }
    const expectedSig = crypto
      .createHmac('sha256', params.keySecret)
      .update(`${params.orderId}|${params.paymentId}`)
      .digest('hex');
    if (!safeEqualHex(expectedSig, params.signature)) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid Razorpay payment signature. Booking was not confirmed.',
      };
    }
    return { ok: true, status: 200 };
  }

  const expectedSimSig = crypto
    .createHmac('sha256', params.hmacSecret)
    .update(`sim:${params.orderId}|${params.paymentId}`)
    .digest('hex');
  if (!safeEqualHex(expectedSimSig, params.signature)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid sandbox payment signature. Booking was not confirmed.',
    };
  }
  return { ok: true, status: 200 };
}

export function verifyAndParseWebhook(
  rawBody: string | Buffer,
  signatureHeader: string,
  webhookSecret: string
):
  | {
      ok: true;
      eventType: string;
      orderId: string;
      paymentId: string;
      paidAmount: number;
    }
  | { ok: false; status: number; error: string } {
  if (!webhookSecret) {
    return { ok: false, status: 503, error: 'Webhook verification secret not configured.' };
  }
  if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    return { ok: false, status: 401, error: 'Missing webhook signature.' };
  }

  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  if (!safeEqualHex(expected, signatureHeader.trim())) {
    return { ok: false, status: 401, error: 'Invalid webhook signature.' };
  }

  let parsed: {
    event?: string;
    payload?: {
      payment?: {
        entity?: { id?: string; order_id?: string; amount?: number };
      };
    };
  };
  try {
    parsed = JSON.parse(typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'));
  } catch {
    return { ok: false, status: 400, error: 'Malformed webhook payload.' };
  }

  const entity = parsed.payload?.payment?.entity;
  return {
    ok: true,
    eventType: typeof parsed.event === 'string' ? parsed.event : '',
    orderId: typeof entity?.order_id === 'string' ? entity.order_id : '',
    paymentId: typeof entity?.id === 'string' ? entity.id : '',
    paidAmount: typeof entity?.amount === 'number' ? Math.round(entity.amount) : 0,
  };
}
