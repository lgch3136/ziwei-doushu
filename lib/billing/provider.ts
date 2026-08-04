import type { NormalizedPaymentCallback } from './contracts';
import { buildPaymentCallbackIdempotencyKey } from './contracts';
import type { Money } from './domain';

export interface RawPaymentWebhook {
  readonly headers: Readonly<Record<string, string>>;
  readonly rawBody: Uint8Array;
  readonly receivedAt: string;
}

export interface PaymentSignatureProof {
  readonly method: string;
  readonly keyId?: string;
  readonly verifiedAt: string;
}

export interface VerifiedPaymentWebhook {
  readonly callback: NormalizedPaymentCallback;
  readonly signature: PaymentSignatureProof;
}

export type PaymentWebhookVerificationResult =
  | { readonly ok: true; readonly value: VerifiedPaymentWebhook }
  | { readonly ok: false; readonly reason: 'invalid_signature' | 'malformed_payload' | 'unsupported_event' };

export interface PaymentProviderAdapter {
  readonly providerId: string;
  verifyAndNormalize(input: RawPaymentWebhook): Promise<PaymentWebhookVerificationResult>;
}

export interface ExpectedPaymentCallback {
  readonly providerId: string;
  readonly merchantAccountId: string;
  readonly orderId: string;
  readonly paymentReference: string;
  readonly amount: Money;
  readonly eventWindowStartsAt: string;
  readonly eventWindowEndsAt: string;
}

export type PaymentCallbackValidationIssueCode =
  | 'provider_mismatch'
  | 'merchant_mismatch'
  | 'order_mismatch'
  | 'payment_reference_mismatch'
  | 'amount_mismatch'
  | 'currency_mismatch'
  | 'idempotency_key_mismatch'
  | 'invalid_payload_digest'
  | 'invalid_event_time'
  | 'event_outside_window'
  | 'invalid_signature_proof';

export interface PaymentCallbackValidationIssue {
  readonly code: PaymentCallbackValidationIssueCode;
  readonly message: string;
}

function isValidIsoTime(value: string): boolean {
  return value.trim().length > 0 && Number.isFinite(Date.parse(value));
}

export function validateVerifiedPaymentWebhook(
  verified: VerifiedPaymentWebhook,
  expected: ExpectedPaymentCallback,
): readonly PaymentCallbackValidationIssue[] {
  const { callback, signature } = verified;
  const issues: PaymentCallbackValidationIssue[] = [];
  const add = (code: PaymentCallbackValidationIssueCode, message: string) => {
    issues.push(Object.freeze({ code, message }));
  };

  if (callback.providerId !== expected.providerId) {
    add('provider_mismatch', 'The callback provider does not match the payment attempt.');
  }
  if (callback.merchantAccountId !== expected.merchantAccountId) {
    add('merchant_mismatch', 'The callback merchant does not match the configured merchant account.');
  }
  if (callback.orderId !== expected.orderId) {
    add('order_mismatch', 'The callback order does not match the payment attempt.');
  }
  if (callback.paymentReference !== expected.paymentReference) {
    add('payment_reference_mismatch', 'The callback payment reference does not match the payment attempt.');
  }
  if (callback.amount.currency !== expected.amount.currency) {
    add('currency_mismatch', 'The callback currency does not match the order currency.');
  }
  if (callback.amount.amountMinor !== expected.amount.amountMinor) {
    add('amount_mismatch', 'The callback amount does not match the expected amount.');
  }

  const expectedIdempotencyKey = buildPaymentCallbackIdempotencyKey(callback);
  if (callback.idempotencyKey !== expectedIdempotencyKey) {
    add('idempotency_key_mismatch', 'The callback idempotency key is not derived from the provider event.');
  }
  if (!/^[a-f0-9]{32,128}$/i.test(callback.payloadDigest)) {
    add('invalid_payload_digest', 'The callback payload digest must be a hexadecimal digest.');
  }

  const occurredAt = Date.parse(callback.occurredAt);
  const startsAt = Date.parse(expected.eventWindowStartsAt);
  const endsAt = Date.parse(expected.eventWindowEndsAt);
  if (!isValidIsoTime(callback.occurredAt) || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt < startsAt) {
    add('invalid_event_time', 'The callback or expected event window contains an invalid timestamp.');
  } else if (occurredAt < startsAt || occurredAt > endsAt) {
    add('event_outside_window', 'The callback occurred outside the accepted payment event window.');
  }

  if (!signature.method.trim() || !isValidIsoTime(signature.verifiedAt)) {
    add('invalid_signature_proof', 'A verified callback must retain its signature method and verification time.');
  }

  return Object.freeze(issues);
}
