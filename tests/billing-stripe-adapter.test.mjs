import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseCountryAllowlist,
  parseManagedPaymentsMode,
  shouldUseManagedPayments,
} from "../supabase/functions/_shared/billing/managed-payments-countries.ts";
import {
  computeStripeHmacHex,
  normalizeStripeEvent,
  verifyStripeSignature,
} from "../supabase/functions/_shared/billing/adapters/stripe.ts";

test("Managed Payments country routing covers tax-supported countries and skips unsupported ones", () => {
  assert.equal(parseManagedPaymentsMode(undefined), "countries");
  assert.equal(parseManagedPaymentsMode("off"), "off");
  assert.equal(parseManagedPaymentsMode("all"), "all");

  // Tax-covered countries -> Managed Payments ON
  assert.equal(shouldUseManagedPayments("countries", "US"), true);
  assert.equal(shouldUseManagedPayments("countries", "es"), true);
  assert.equal(shouldUseManagedPayments("countries", "MX"), true);
  assert.equal(shouldUseManagedPayments("countries", "GB"), true);

  // Non-tax-covered LATAM countries -> Managed Payments OFF (standard Stripe Checkout)
  assert.equal(shouldUseManagedPayments("countries", "BO"), false);
  assert.equal(shouldUseManagedPayments("countries", "CO"), false);
  assert.equal(shouldUseManagedPayments("countries", "CL"), false);
  assert.equal(shouldUseManagedPayments("countries", null), false);

  // Combined store country + Cloudflare IP country routing
  assert.equal(shouldUseManagedPayments("countries", ["BO", "MX"]), true);
  assert.equal(shouldUseManagedPayments("countries", ["MX", "BO"]), true);
  assert.equal(shouldUseManagedPayments("countries", ["BO", "PE"]), false);
  assert.equal(shouldUseManagedPayments("countries", ["BO", "XX"]), false);

  // Explicit modes
  assert.equal(shouldUseManagedPayments("all", "BO"), true);
  assert.equal(shouldUseManagedPayments("off", "US"), false);

  // Custom override list
  const custom = parseCountryAllowlist("us, mx");
  assert.equal(shouldUseManagedPayments("countries", "MX", custom), true);
  assert.equal(shouldUseManagedPayments("countries", "ES", custom), false);
});

test("Stripe webhook signature verification accepts valid signatures and rejects tampered or stale payloads", async () => {
  const secret = "whsec_test_1234567890";
  const body = JSON.stringify({ id: "evt_1", type: "invoice.paid" });
  const now = 1_750_000_000;
  const sig = await computeStripeHmacHex(secret, `${now}.${body}`);
  const header = `t=${now},v1=${sig}`;

  assert.equal(await verifyStripeSignature(body, header, secret, now + 10), true);
  assert.equal(
    await verifyStripeSignature(body + " ", header, secret, now + 10),
    false,
  );
  assert.equal(
    await verifyStripeSignature(body, header, "whsec_wrong", now + 10),
    false,
  );
  // Stale timestamp (> 300s)
  assert.equal(
    await verifyStripeSignature(body, header, secret, now + 400),
    false,
  );
});

test("Stripe event normalization maps invoice.paid, subscription updates, refunds and disputes to neutral BillingEvents", () => {
  const paidEvents = normalizeStripeEvent({
    id: "evt_paid_1",
    type: "invoice.paid",
    created: 1_750_000_000,
    data: {
      object: {
        id: "in_123",
        customer: "cus_123",
        currency: "usd",
        amount_paid: 967, // $7.99 + tax
        parent: {
          subscription_details: {
            subscription: "sub_123",
            metadata: {
              payment_id: "pay-uuid-1",
              store_id: "store-uuid-1",
            },
          },
        },
        lines: {
          data: [
            {
              period: {
                start: 1_750_000_000,
                end: 1_752_592_000,
              },
            },
          ],
        },
      },
    },
  });

  assert.equal(paidEvents.length, 1);
  assert.equal(paidEvents[0].type, "payment.succeeded");
  assert.equal(paidEvents[0].paymentId, "pay-uuid-1");
  assert.equal(paidEvents[0].externalRef, "in_123");
  assert.equal(paidEvents[0].externalSubscriptionId, "sub_123");
  assert.equal(paidEvents[0].externalCustomerId, "cus_123");
  assert.equal(paidEvents[0].amount, 9.67);
  assert.equal(paidEvents[0].currency, "USD");
  assert.equal(paidEvents[0].autoRenew, true);

  const subUpdated = normalizeStripeEvent({
    id: "evt_sub_upd",
    type: "customer.subscription.updated",
    created: 1_750_000_100,
    data: {
      object: {
        id: "sub_123",
        customer: "cus_123",
        status: "active",
        cancel_at_period_end: true,
        current_period_end: 1_752_592_000,
      },
    },
  });
  assert.equal(subUpdated[0].type, "subscription.updated");
  assert.equal(subUpdated[0].cancelAtPeriodEnd, true);

  const refundEvents = normalizeStripeEvent({
    id: "evt_ref_1",
    type: "charge.refunded",
    created: 1_750_000_200,
    data: {
      object: {
        id: "ch_123",
        invoice: "in_123",
        amount_refunded: 799,
        currency: "usd",
      },
    },
  });
  assert.equal(refundEvents[0].type, "refund");
  assert.equal(refundEvents[0].externalRef, "in_123");
  assert.equal(refundEvents[0].amount, 7.99);
});
