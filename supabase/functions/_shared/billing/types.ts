// Provider-agnostic billing contract for Vendame Pro subscriptions.
// Swapping payment providers only requires adding a new adapter implementing
// BillingProvider and updating BILLING_PROVIDER in environment secrets.

export type BillingEnvironment = "test" | "production";

export type BillingCapabilities = {
  recurring: boolean;
  portal: boolean;
  redirect: boolean;
  qr: boolean;
};

export type CheckoutInput = {
  paymentId: string;
  storeId: string;
  buyerEmail: string;
  planName: string;
  amount: number;
  currency: string;
  intervalMonths: 1 | 12;
  externalPriceId?: string | null;
  externalCustomerId?: string | null;
  customerCountry?: string | null;
  ipCountry?: string | null;
  successUrl: string;
  cancelUrl: string;
};

export type CheckoutResult =
  | {
      kind: "redirect";
      externalRef: string;
      url: string;
      expiresAt?: string;
      managedPaymentsEnabled?: boolean;
    }
  | {
      kind: "qr";
      externalRef: string;
      qrImageBase64: string;
      expiresAt: string;
    };

export type BillingEventType =
  | "checkout.completed"
  | "payment.succeeded"
  | "payment.failed"
  | "subscription.updated"
  | "subscription.canceled"
  | "refund"
  | "dispute";

export type BillingEvent = {
  type: BillingEventType;
  providerEventId: string;
  paymentId?: string;
  storeId?: string;
  externalRef: string;
  externalSubscriptionId?: string;
  externalCustomerId?: string;
  amount?: number;
  currency?: string;
  periodStart?: string;
  periodEnd?: string;
  billingStatus?: string;
  cancelAtPeriodEnd?: boolean;
  autoRenew?: boolean;
  billingCountry?: string;
  cardCountry?: string;
  managedPaymentsEnabled?: boolean;
  receiptUrl?: string;
  invoicePdfUrl?: string;
  occurredAt: string;
  raw: unknown;
};

export type RefundPaymentInput = {
  paymentId: string;
  externalRef: string;
  amount: number;
  currency: string;
  reason?: string;
};

export type RefundPaymentResult = {
  externalRefundId: string;
};

export interface BillingProvider {
  readonly id: string;
  readonly displayName: string;
  readonly environment: BillingEnvironment;
  readonly capabilities: BillingCapabilities;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  getCheckoutStatus(
    externalRef: string,
    paymentId: string,
  ): Promise<BillingEvent | null>;
  parseWebhook(request: Request): Promise<BillingEvent[]>;
  createPortalLink?(
    externalCustomerId: string,
    returnUrl: string,
  ): Promise<string>;
  refundPayment?(input: RefundPaymentInput): Promise<RefundPaymentResult>;
  cancelSubscription?(externalSubscriptionId: string): Promise<void>;
  setCancelAtPeriodEnd?(
    externalSubscriptionId: string,
    cancelAtPeriodEnd: boolean,
  ): Promise<{ periodEnd?: string; billingStatus?: string }>;
}
