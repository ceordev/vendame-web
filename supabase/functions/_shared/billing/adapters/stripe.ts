import {
  type ManagedPaymentsMode,
  parseCountryAllowlist,
  parseManagedPaymentsMode,
  shouldUseManagedPayments,
} from "../managed-payments-countries.ts";
import type {
  BillingEnvironment,
  BillingEvent,
  BillingProvider,
  CheckoutInput,
  CheckoutResult,
  RefundPaymentInput,
  RefundPaymentResult,
} from "../types.ts";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const WEBHOOK_TOLERANCE_SECONDS = 300;

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
  environment: BillingEnvironment;
  managedPaymentsMode: ManagedPaymentsMode;
  managedPaymentsCountries: Set<string> | null;
  brandDisplayName: string;
  brandButtonColor: string;
  brandBackgroundColor: string;
  brandIconUrl: string | null;
  brandLogoUrl: string | null;
};

export function getStripeConfigFromEnv(
  envGet: (key: string) => string | undefined,
): StripeConfig | null {
  const secretKey = (envGet("STRIPE_SECRET_KEY") ?? "").trim();
  if (!secretKey) return null;

  const webhookSecret = (envGet("STRIPE_WEBHOOK_SECRET") ?? "").trim();
  const environment: BillingEnvironment =
    secretKey.startsWith("sk_live_") || secretKey.startsWith("rk_live_")
      ? "production"
      : "test";

  const iconUrl = (envGet("BILLING_BRAND_ICON_URL") ?? "").trim();
  const logoUrl = (envGet("BILLING_BRAND_LOGO_URL") ?? "").trim();

  return {
    secretKey,
    webhookSecret,
    environment,
    managedPaymentsMode: parseManagedPaymentsMode(
      envGet("STRIPE_MANAGED_PAYMENTS_MODE"),
    ),
    managedPaymentsCountries: parseCountryAllowlist(
      envGet("STRIPE_MANAGED_PAYMENTS_COUNTRIES"),
    ),
    brandDisplayName:
      (envGet("BILLING_BRAND_NAME") ?? "").trim() || "Véndame Pro",
    brandButtonColor:
      (envGet("BILLING_BRAND_COLOR") ?? "").trim() || "#5E17EB",
    brandBackgroundColor:
      (envGet("BILLING_BRAND_BG_COLOR") ?? "").trim() || "#F3EDFF",
    brandIconUrl: /^https:\/\//i.test(iconUrl) ? iconUrl : null,
    brandLogoUrl: /^https:\/\//i.test(logoUrl) ? logoUrl : null,
  };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function computeStripeHmacHex(
  secret: string,
  payload: string,
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!signatureHeader || !webhookSecret) return false;

  let timestamp = "";
  const signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const [k, v] = part.split("=", 2).map((s) => s.trim());
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }

  const tsNum = Number(timestamp);
  if (!timestamp || !Number.isFinite(tsNum) || signatures.length === 0) {
    return false;
  }
  if (Math.abs(nowEpochSeconds - tsNum) > WEBHOOK_TOLERANCE_SECONDS) {
    return false;
  }

  const expected = await computeStripeHmacHex(
    webhookSecret,
    `${timestamp}.${rawBody}`,
  );
  return signatures.some((sig) => timingSafeEqualHex(sig, expected));
}

function unixToIso(value: unknown): string | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return new Date(n * 1000).toISOString();
}

function centsToMajor(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.round(n) / 100;
}

function extractId(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as Record<string, unknown>).id;
    if (typeof id === "string" && id.trim()) return id.trim();
  }
  return undefined;
}

function extractMetadata(
  ...sources: unknown[]
): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = {};
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim() && !merged[k]) {
        merged[k] = v.trim();
      }
    }
  }
  return merged;
}

function extractCountryCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const iso = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(iso) ? iso : undefined;
}

function extractCountriesFromCharge(charge: unknown): {
  billingCountry?: string;
  cardCountry?: string;
} {
  if (!charge || typeof charge !== "object") return {};
  const c = charge as Record<string, unknown>;
  const billingDetails =
    c.billing_details && typeof c.billing_details === "object"
      ? (c.billing_details as Record<string, unknown>)
      : undefined;
  const address =
    billingDetails?.address && typeof billingDetails.address === "object"
      ? (billingDetails.address as Record<string, unknown>)
      : undefined;
  const pmDetails =
    c.payment_method_details && typeof c.payment_method_details === "object"
      ? (c.payment_method_details as Record<string, unknown>)
      : undefined;
  const card =
    pmDetails?.card && typeof pmDetails.card === "object"
      ? (pmDetails.card as Record<string, unknown>)
      : undefined;
  return {
    billingCountry: extractCountryCode(address?.country),
    cardCountry: extractCountryCode(card?.country),
  };
}

function extractHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^https:\/\//i.test(trimmed) ? trimmed : undefined;
}

function extractInvoiceLinks(invoice: unknown): {
  receiptUrl?: string;
  invoicePdfUrl?: string;
} {
  if (!invoice || typeof invoice !== "object") return {};
  const inv = invoice as Record<string, unknown>;
  return {
    receiptUrl: extractHttpUrl(inv.hosted_invoice_url),
    invoicePdfUrl: extractHttpUrl(inv.invoice_pdf),
  };
}

function extractManagedPaymentsFlag(obj: Record<string, unknown>): boolean | undefined {
  if (obj.managed_payments && typeof obj.managed_payments === "object") {
    const enabled = (obj.managed_payments as Record<string, unknown>).enabled;
    if (typeof enabled === "boolean") return enabled;
  }
  const autoTax =
    obj.automatic_tax && typeof obj.automatic_tax === "object"
      ? (obj.automatic_tax as Record<string, unknown>)
      : undefined;
  const liability =
    autoTax?.liability && typeof autoTax.liability === "object"
      ? (autoTax.liability as Record<string, unknown>)
      : undefined;
  if (liability?.type === "stripe") return true;
  return undefined;
}

export function normalizeStripeEvent(
  event: Record<string, unknown>,
): BillingEvent[] {
  const eventId = String(event.id ?? "").trim();
  const eventType = String(event.type ?? "").trim();
  const occurredAt =
    unixToIso(event.created) ?? new Date().toISOString();
  const dataObj =
    event.data && typeof event.data === "object"
      ? ((event.data as Record<string, unknown>).object as
          | Record<string, unknown>
          | undefined)
      : undefined;

  if (!eventId || !eventType || !dataObj) return [];

  if (eventType === "checkout.session.completed") {
    const meta = extractMetadata(dataObj.metadata);
    const paymentId =
      meta.payment_id ??
      (typeof dataObj.client_reference_id === "string"
        ? dataObj.client_reference_id
        : undefined);
    const paid = dataObj.payment_status === "paid";
    const customerDetails =
      dataObj.customer_details && typeof dataObj.customer_details === "object"
        ? (dataObj.customer_details as Record<string, unknown>)
        : undefined;
    const customerAddr =
      customerDetails?.address && typeof customerDetails.address === "object"
        ? (customerDetails.address as Record<string, unknown>)
        : undefined;

    return [
      {
        type: paid ? "payment.succeeded" : "checkout.completed",
        providerEventId: eventId,
        paymentId,
        storeId: meta.store_id,
        externalRef:
          extractId(dataObj.invoice) ??
          extractId(dataObj.payment_intent) ??
          String(dataObj.id ?? ""),
        externalSubscriptionId: extractId(dataObj.subscription),
        externalCustomerId: extractId(dataObj.customer),
        amount: centsToMajor(dataObj.amount_total ?? dataObj.amount_subtotal),
        currency:
          typeof dataObj.currency === "string"
            ? dataObj.currency.toUpperCase()
            : undefined,
        autoRenew: dataObj.mode === "subscription",
        billingCountry: extractCountryCode(customerAddr?.country),
        managedPaymentsEnabled: extractManagedPaymentsFlag(dataObj),
        occurredAt,
        raw: event,
      },
    ];
  }

  if (eventType === "invoice.paid" || eventType === "invoice.payment_failed") {
    const parent =
      dataObj.parent && typeof dataObj.parent === "object"
        ? (dataObj.parent as Record<string, unknown>)
        : undefined;
    const subDetails =
      parent?.subscription_details &&
      typeof parent.subscription_details === "object"
        ? (parent.subscription_details as Record<string, unknown>)
        : undefined;
    const lines =
      dataObj.lines && typeof dataObj.lines === "object"
        ? ((dataObj.lines as Record<string, unknown>).data as
            | Record<string, unknown>[]
            | undefined)
        : undefined;
    const firstLine = Array.isArray(lines) ? lines[0] : undefined;
    const linePeriod =
      firstLine?.period && typeof firstLine.period === "object"
        ? (firstLine.period as Record<string, unknown>)
        : undefined;

    const meta = extractMetadata(
      subDetails?.metadata,
      dataObj.metadata,
      firstLine?.metadata,
    );

    const externalSubscriptionId =
      extractId(dataObj.subscription) ?? extractId(subDetails?.subscription);
    const customerAddr =
      dataObj.customer_address && typeof dataObj.customer_address === "object"
        ? (dataObj.customer_address as Record<string, unknown>)
        : undefined;
    const chargeCountries = extractCountriesFromCharge(dataObj.charge);
    const invoiceLinks = extractInvoiceLinks(dataObj);

    return [
      {
        type:
          eventType === "invoice.paid" ? "payment.succeeded" : "payment.failed",
        providerEventId: eventId,
        paymentId: meta.payment_id,
        storeId: meta.store_id,
        externalRef: String(dataObj.id ?? ""),
        externalSubscriptionId,
        externalCustomerId: extractId(dataObj.customer),
        amount: centsToMajor(dataObj.amount_paid ?? dataObj.amount_due),
        currency:
          typeof dataObj.currency === "string"
            ? dataObj.currency.toUpperCase()
            : undefined,
        periodStart: unixToIso(linePeriod?.start ?? dataObj.period_start),
        periodEnd: unixToIso(linePeriod?.end ?? dataObj.period_end),
        billingStatus: eventType === "invoice.paid" ? "active" : "past_due",
        autoRenew: true,
        billingCountry:
          chargeCountries.billingCountry ??
          extractCountryCode(customerAddr?.country),
        cardCountry: chargeCountries.cardCountry,
        managedPaymentsEnabled: extractManagedPaymentsFlag(dataObj),
        receiptUrl: invoiceLinks.receiptUrl,
        invoicePdfUrl: invoiceLinks.invoicePdfUrl,
        occurredAt,
        raw: event,
      },
    ];
  }

  if (
    eventType === "customer.subscription.updated" ||
    eventType === "customer.subscription.deleted"
  ) {
    const meta = extractMetadata(dataObj.metadata);
    const items =
      dataObj.items && typeof dataObj.items === "object"
        ? ((dataObj.items as Record<string, unknown>).data as
            | Record<string, unknown>[]
            | undefined)
        : undefined;
    const firstItem = Array.isArray(items) ? items[0] : undefined;

    return [
      {
        type:
          eventType === "customer.subscription.deleted"
            ? "subscription.canceled"
            : "subscription.updated",
        providerEventId: eventId,
        paymentId: meta.payment_id,
        storeId: meta.store_id,
        externalRef: String(dataObj.id ?? ""),
        externalSubscriptionId: String(dataObj.id ?? ""),
        externalCustomerId: extractId(dataObj.customer),
        billingStatus:
          eventType === "customer.subscription.deleted"
            ? "canceled"
            : String(dataObj.status ?? "active"),
        cancelAtPeriodEnd: Boolean(dataObj.cancel_at_period_end),
        periodEnd: unixToIso(
          firstItem?.current_period_end ?? dataObj.current_period_end,
        ),
        occurredAt,
        raw: event,
      },
    ];
  }

  if (eventType === "charge.refunded") {
    return [
      {
        type: "refund",
        providerEventId: eventId,
        externalRef:
          extractId(dataObj.invoice) ??
          extractId(dataObj.payment_intent) ??
          String(dataObj.id ?? ""),
        externalCustomerId: extractId(dataObj.customer),
        amount: centsToMajor(dataObj.amount_refunded),
        currency:
          typeof dataObj.currency === "string"
            ? dataObj.currency.toUpperCase()
            : undefined,
        occurredAt,
        raw: event,
      },
    ];
  }

  if (eventType === "charge.dispute.created") {
    return [
      {
        type: "dispute",
        providerEventId: eventId,
        externalRef:
          extractId(dataObj.payment_intent) ??
          extractId(dataObj.charge) ??
          String(dataObj.id ?? ""),
        amount: centsToMajor(dataObj.amount),
        currency:
          typeof dataObj.currency === "string"
            ? dataObj.currency.toUpperCase()
            : undefined,
        occurredAt,
        raw: event,
      },
    ];
  }

  return [];
}

async function stripeRequest<T = Record<string, unknown>>(
  config: StripeConfig,
  path: string,
  options: {
    method: "GET" | "POST" | "DELETE";
    form?: URLSearchParams;
    idempotencyKey?: string;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.secretKey}`,
  };
  if (options.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    method: options.method,
    headers,
    body: options.form?.toString(),
    signal: AbortSignal.timeout(20_000),
  });

  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (!response.ok) {
    const errObj =
      payload.error && typeof payload.error === "object"
        ? (payload.error as Record<string, unknown>)
        : undefined;
    const message =
      typeof errObj?.message === "string"
        ? errObj.message
        : `Stripe API error (${response.status})`;
    throw new Error(message);
  }
  return payload as T;
}

export class StripeBillingProvider implements BillingProvider {
  readonly id = "stripe";
  readonly displayName = "Stripe";
  readonly environment: BillingEnvironment;
  readonly capabilities = {
    recurring: true,
    portal: true,
    redirect: true,
    qr: false,
  };

  private readonly config: StripeConfig;

  constructor(config: StripeConfig) {
    this.config = config;
    this.environment = config.environment;
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    if (!input.externalPriceId) {
      throw new Error(
        "No existe un precio configurado en Stripe para este plan y periodo.",
      );
    }

    const useManagedPayments = shouldUseManagedPayments(
      this.config.managedPaymentsMode,
      [input.customerCountry, input.ipCountry],
      this.config.managedPaymentsCountries,
    );

    const buildForm = (managedPayments: boolean, requireTosConsent: boolean) => {
      const form = new URLSearchParams();
      form.set("mode", "subscription");
      form.set("locale", "es");
      form.set("line_items[0][price]", input.externalPriceId!);
      form.set("line_items[0][quantity]", "1");
      form.set("success_url", input.successUrl);
      form.set("cancel_url", input.cancelUrl);
      form.set("client_reference_id", input.paymentId);
      form.set("allow_promotion_codes", "true");
      // Stripe requires expires_at to be at least 30 minutes from creation (+60s buffer for clock/latency)
      form.set(
        "expires_at",
        String(Math.floor(Date.now() / 1000) + 31 * 60),
      );

      form.set("metadata[payment_id]", input.paymentId);
      form.set("metadata[store_id]", input.storeId);
      form.set("metadata[environment]", this.environment);

      form.set("subscription_data[metadata][payment_id]", input.paymentId);
      form.set("subscription_data[metadata][store_id]", input.storeId);
      form.set("subscription_data[metadata][environment]", this.environment);

      if (input.externalCustomerId) {
        form.set("customer", input.externalCustomerId);
      } else if (input.buyerEmail) {
        form.set("customer_email", input.buyerEmail);
      }

      form.set("branding_settings[display_name]", this.config.brandDisplayName);
      form.set("branding_settings[button_color]", this.config.brandButtonColor);
      form.set(
        "branding_settings[background_color]",
        this.config.brandBackgroundColor,
      );
      form.set("branding_settings[border_style]", "rounded");
      form.set("branding_settings[font_family]", "inter");
      if (this.config.brandIconUrl) {
        form.set("branding_settings[icon][type]", "url");
        form.set("branding_settings[icon][url]", this.config.brandIconUrl);
      }
      if (this.config.brandLogoUrl) {
        form.set("branding_settings[logo][type]", "url");
        form.set("branding_settings[logo][url]", this.config.brandLogoUrl);
      }

      if (requireTosConsent) {
        form.set("consent_collection[terms_of_service]", "required");
      }

      if (managedPayments) {
        form.set("managed_payments[enabled]", "true");
      }
      return form;
    };

    let session: Record<string, unknown> | undefined;
    let appliedManagedPayments = useManagedPayments;
    let requireTosConsent = true;

    for (let attempt = 0; attempt < 3; attempt++) {
      const idempotencyKey = `checkout-${input.paymentId}-${appliedManagedPayments ? "mor" : "std"}-${requireTosConsent ? "tos" : "notos"}`;
      try {
        session = await stripeRequest(this.config, "/checkout/sessions", {
          method: "POST",
          form: buildForm(appliedManagedPayments, requireTosConsent),
          idempotencyKey,
        });
        break;
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        // If Managed Payments is not yet activated on the Stripe account, fall back
        // gracefully to standard Checkout so payments are never blocked.
        if (appliedManagedPayments && /managed.?payments/i.test(message)) {
          appliedManagedPayments = false;
          continue;
        }
        // If Dashboard ToS URL is not yet configured in Stripe, retry without
        // consent_collection so checkouts remain available (app-side consent is still recorded).
        if (
          requireTosConsent &&
          /(consent_collection|terms_of_service)/i.test(message)
        ) {
          requireTosConsent = false;
          continue;
        }
        throw err;
      }
    }

    if (!session) {
      throw new Error("Stripe no devolvió la sesión de checkout.");
    }

    const sessionId = String(session.id ?? "").trim();
    const url = String(session.url ?? "").trim();
    if (!sessionId || !url) {
      throw new Error("Stripe no devolvió la URL de checkout.");
    }

    return {
      kind: "redirect",
      externalRef: sessionId,
      url,
      expiresAt: unixToIso(session.expires_at),
      managedPaymentsEnabled: appliedManagedPayments,
    };
  }

  async getCheckoutStatus(
    externalRef: string,
    paymentId: string,
  ): Promise<BillingEvent | null> {
    const query =
      "expand[]=subscription&expand[]=invoice&expand[]=payment_intent.latest_charge&expand[]=subscription.latest_invoice";
    const session = await stripeRequest<Record<string, unknown>>(
      this.config,
      `/checkout/sessions/${encodeURIComponent(externalRef)}?${query}`,
      { method: "GET" },
    );

    const status = String(session.status ?? "");
    const paymentStatus = String(session.payment_status ?? "");

    if (paymentStatus === "paid" || status === "complete") {
      const sub =
        session.subscription && typeof session.subscription === "object"
          ? (session.subscription as Record<string, unknown>)
          : undefined;
      const items =
        sub?.items && typeof sub.items === "object"
          ? ((sub.items as Record<string, unknown>).data as
              | Record<string, unknown>[]
              | undefined)
          : undefined;
      const firstItem = Array.isArray(items) ? items[0] : undefined;

      const customerDetails =
        session.customer_details && typeof session.customer_details === "object"
          ? (session.customer_details as Record<string, unknown>)
          : undefined;
      const customerAddr =
        customerDetails?.address && typeof customerDetails.address === "object"
          ? (customerDetails.address as Record<string, unknown>)
          : undefined;
      const pi =
        session.payment_intent && typeof session.payment_intent === "object"
          ? (session.payment_intent as Record<string, unknown>)
          : undefined;
      const chargeCountries = extractCountriesFromCharge(pi?.latest_charge);
      const directInvLinks = extractInvoiceLinks(session.invoice);
      const latestInvLinks = extractInvoiceLinks(sub?.latest_invoice);

      return {
        type: "payment.succeeded",
        providerEventId: `poll:${externalRef}`,
        paymentId,
        externalRef:
          extractId(session.invoice) ??
          extractId(sub?.latest_invoice) ??
          externalRef,
        externalSubscriptionId: extractId(session.subscription),
        externalCustomerId: extractId(session.customer),
        amount: centsToMajor(session.amount_total ?? session.amount_subtotal),
        currency:
          typeof session.currency === "string"
            ? session.currency.toUpperCase()
            : "USD",
        periodStart: unixToIso(
          firstItem?.current_period_start ?? sub?.current_period_start,
        ),
        periodEnd: unixToIso(
          firstItem?.current_period_end ?? sub?.current_period_end,
        ),
        autoRenew: session.mode === "subscription",
        billingCountry:
          chargeCountries.billingCountry ??
          extractCountryCode(customerAddr?.country),
        cardCountry: chargeCountries.cardCountry,
        managedPaymentsEnabled: extractManagedPaymentsFlag(session),
        receiptUrl: directInvLinks.receiptUrl ?? latestInvLinks.receiptUrl,
        invoicePdfUrl:
          directInvLinks.invoicePdfUrl ?? latestInvLinks.invoicePdfUrl,
        occurredAt: new Date().toISOString(),
        raw: session,
      };
    }

    if (status === "expired") {
      return {
        type: "payment.failed",
        providerEventId: `poll-expired:${externalRef}`,
        paymentId,
        externalRef,
        occurredAt: new Date().toISOString(),
        raw: session,
      };
    }

    return null;
  }

  async parseWebhook(request: Request): Promise<BillingEvent[]> {
    const rawBody = await request.text();
    const sigHeader = request.headers.get("stripe-signature");

    const valid = await verifyStripeSignature(
      rawBody,
      sigHeader,
      this.config.webhookSecret,
    );
    if (!valid) {
      throw new Error("Firma de webhook de Stripe inválida.");
    }

    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const events = normalizeStripeEvent(parsed);

    // Best-effort enrichment of card_country, billing_country, and invoice links
    // for succeeded payments (never fails the webhook if Stripe lookup fails).
    for (const ev of events) {
      if (
        ev.type === "payment.succeeded" &&
        (!ev.cardCountry ||
          !ev.billingCountry ||
          !ev.receiptUrl ||
          !ev.invoicePdfUrl) &&
        ev.externalRef.startsWith("in_")
      ) {
        try {
          const inv = await stripeRequest<Record<string, unknown>>(
            this.config,
            `/invoices/${encodeURIComponent(ev.externalRef)}?expand[]=charge&expand[]=payments.data.payment.payment_intent.latest_charge`,
            { method: "GET" },
          );
          const fromDirectCharge = extractCountriesFromCharge(inv.charge);
          const invLinks = extractInvoiceLinks(inv);
          const paymentsObj =
            inv.payments && typeof inv.payments === "object"
              ? ((inv.payments as Record<string, unknown>).data as
                  | Record<string, unknown>[]
                  | undefined)
              : undefined;
          const firstPayment = Array.isArray(paymentsObj)
            ? paymentsObj[0]
            : undefined;
          const paymentInner =
            firstPayment?.payment && typeof firstPayment.payment === "object"
              ? (firstPayment.payment as Record<string, unknown>)
              : undefined;
          const pi =
            paymentInner?.payment_intent &&
            typeof paymentInner.payment_intent === "object"
              ? (paymentInner.payment_intent as Record<string, unknown>)
              : undefined;
          const fromPiCharge = extractCountriesFromCharge(pi?.latest_charge);

          ev.billingCountry =
            ev.billingCountry ??
            fromPiCharge.billingCountry ??
            fromDirectCharge.billingCountry;
          ev.cardCountry =
            ev.cardCountry ??
            fromPiCharge.cardCountry ??
            fromDirectCharge.cardCountry;
          ev.receiptUrl = ev.receiptUrl ?? invLinks.receiptUrl;
          ev.invoicePdfUrl = ev.invoicePdfUrl ?? invLinks.invoicePdfUrl;
        } catch {
          // ignore lookup errors; webhook processing continues cleanly
        }
      }
    }

    return events;
  }

  async createPortalLink(
    externalCustomerId: string,
    returnUrl: string,
  ): Promise<string> {
    const form = new URLSearchParams();
    form.set("customer", externalCustomerId);
    form.set("return_url", returnUrl);

    const session = await stripeRequest<Record<string, unknown>>(
      this.config,
      "/billing_portal/sessions",
      { method: "POST", form },
    );

    const url = String(session.url ?? "").trim();
    if (!url) {
      throw new Error("No se pudo abrir el portal de gestión de suscripción.");
    }
    return url;
  }

  async cancelSubscription(externalSubscriptionId: string): Promise<void> {
    const id = externalSubscriptionId.trim();
    if (!id) return;
    try {
      await stripeRequest(
        this.config,
        `/subscriptions/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
    } catch (err) {
      // Ignore if already canceled or not found
      if (
        err instanceof Error &&
        /(no such subscription|already canceled|already been canceled)/i.test(
          err.message,
        )
      ) {
        return;
      }
      throw err;
    }
  }

  async setCancelAtPeriodEnd(
    externalSubscriptionId: string,
    cancelAtPeriodEnd: boolean,
  ): Promise<{ periodEnd?: string; billingStatus?: string }> {
    const id = externalSubscriptionId.trim();
    if (!id) {
      throw new Error("No se encontró el identificador de la suscripción.");
    }
    const form = new URLSearchParams();
    form.set("cancel_at_period_end", cancelAtPeriodEnd ? "true" : "false");

    const sub = await stripeRequest<Record<string, unknown>>(
      this.config,
      `/subscriptions/${encodeURIComponent(id)}`,
      { method: "POST", form },
    );

    const items =
      sub.items && typeof sub.items === "object"
        ? ((sub.items as Record<string, unknown>).data as
            | Record<string, unknown>[]
            | undefined)
        : undefined;
    const firstItem = Array.isArray(items) ? items[0] : undefined;

    return {
      periodEnd: unixToIso(
        firstItem?.current_period_end ?? sub.current_period_end,
      ),
      billingStatus: typeof sub.status === "string" ? sub.status : "active",
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const amountCents = Math.round(input.amount * 100);
    if (!Number.isFinite(amountCents) || amountCents < 50) {
      throw new Error("El monto de reembolso es demasiado bajo.");
    }

    let ref = input.externalRef.trim();
    let paymentIntentId: string | undefined;
    let chargeId: string | undefined;

    if (ref.startsWith("cs_")) {
      const session = await stripeRequest<Record<string, unknown>>(
        this.config,
        `/checkout/sessions/${encodeURIComponent(ref)}?expand[]=subscription.latest_invoice`,
        { method: "GET" },
      );
      paymentIntentId = extractId(session.payment_intent);
      const sub =
        session.subscription && typeof session.subscription === "object"
          ? (session.subscription as Record<string, unknown>)
          : undefined;
      const invId = extractId(session.invoice) ?? extractId(sub?.latest_invoice);
      if (!paymentIntentId && invId) {
        ref = invId;
      }
    }

    if (!paymentIntentId && ref.startsWith("in_")) {
      const inv = await stripeRequest<Record<string, unknown>>(
        this.config,
        `/invoices/${encodeURIComponent(ref)}?expand[]=payments.data.payment.payment_intent`,
        { method: "GET" },
      );
      paymentIntentId = extractId(inv.payment_intent);
      chargeId = extractId(inv.charge);
      if (!paymentIntentId) {
        const paymentsObj =
          inv.payments && typeof inv.payments === "object"
            ? ((inv.payments as Record<string, unknown>).data as
                | Record<string, unknown>[]
                | undefined)
            : undefined;
        const firstPayment = Array.isArray(paymentsObj)
          ? paymentsObj[0]
          : undefined;
        const paymentInner =
          firstPayment?.payment && typeof firstPayment.payment === "object"
            ? (firstPayment.payment as Record<string, unknown>)
            : undefined;
        paymentIntentId = extractId(paymentInner?.payment_intent);
        chargeId = chargeId ?? extractId(paymentInner?.charge);
      }
    } else if (!paymentIntentId && ref.startsWith("pi_")) {
      paymentIntentId = ref;
    } else if (!paymentIntentId && ref.startsWith("ch_")) {
      chargeId = ref;
    }

    if (!paymentIntentId && !chargeId) {
      throw new Error(
        "No se pudo localizar el cobro original en Stripe para emitir el reembolso.",
      );
    }

    const form = new URLSearchParams();
    form.set("amount", String(amountCents));
    form.set("reason", "requested_by_customer");
    if (paymentIntentId) {
      form.set("payment_intent", paymentIntentId);
    } else if (chargeId) {
      form.set("charge", chargeId);
    }
    form.set("metadata[payment_id]", input.paymentId);
    if (input.reason) {
      form.set("metadata[customer_reason]", input.reason.slice(0, 450));
    }

    const refund = await stripeRequest<Record<string, unknown>>(
      this.config,
      "/refunds",
      {
        method: "POST",
        form,
        idempotencyKey: `refund-${input.paymentId}`,
      },
    );

    const externalRefundId = String(refund.id ?? "").trim();
    if (!externalRefundId) {
      throw new Error("Stripe no devolvió el identificador del reembolso.");
    }
    return { externalRefundId };
  }
}
