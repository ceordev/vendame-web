import { createClient } from "npm:@supabase/supabase-js@2";
import { errorMessage, jsonResponse } from "../_shared/http.ts";
import {
  getActiveBillingProvider,
  getBillingProviderById,
} from "../_shared/billing/registry.ts";
import type { BillingEvent, BillingProvider } from "../_shared/billing/types.ts";

async function processBillingEvent(
  service: ReturnType<typeof createClient>,
  provider: BillingProvider,
  event: BillingEvent,
) {
  // 1. Idempotency check in billing_webhook_events
  const insertRes = await service
    .from("billing_webhook_events")
    .insert({
      provider: provider.id,
      event_id: event.providerEventId,
      event_type: event.type,
      environment: provider.environment,
      external_ref: event.externalRef,
      payload: event.raw,
      status: "received",
    })
    .select("id")
    .single();

  if (insertRes.error) {
    // Unique constraint violation -> already received/processed
    if (insertRes.error.code === "23505") {
      return { eventId: event.providerEventId, status: "duplicate" };
    }
    throw new Error(insertRes.error.message);
  }

  const auditId = insertRes.data.id;

  try {
    let outcome = "ignored";

    if (event.type === "checkout.completed") {
      if (event.paymentId) {
        await service
          .from("subscription_payments")
          .update({
            external_subscription_id: event.externalSubscriptionId ?? null,
            external_customer_id: event.externalCustomerId ?? null,
          })
          .eq("id", event.paymentId);
        outcome = "linked";
      }
    } else if (event.type === "payment.succeeded") {
      let settledInitial = false;

      if (event.paymentId) {
        const payRes = await service
          .from("subscription_payments")
          .select("id, status, amount, currency, voucher_id")
          .eq("id", event.paymentId)
          .maybeSingle();

        const isInitialOrSameInvoice =
          payRes.data &&
          (payRes.data.status !== "paid" ||
            payRes.data.voucher_id === event.externalRef ||
            (typeof payRes.data.voucher_id === "string" &&
              payRes.data.voucher_id.startsWith("cs_") &&
              event.externalRef.startsWith("in_")));

        if (isInitialOrSameInvoice && payRes.data) {
          const settled = await service.rpc("settle_subscription_payment", {
            p_id: payRes.data.id,
            p_provider: provider.id,
            p_reference: event.externalRef,
            p_amount: event.amount ?? Number(payRes.data.amount),
            p_currency: event.currency ?? String(payRes.data.currency || "USD"),
            p_source_label: provider.displayName,
            p_paid_at: event.occurredAt,
            p_external_subscription_id: event.externalSubscriptionId ?? null,
            p_external_customer_id: event.externalCustomerId ?? null,
            p_period_start: event.periodStart ?? null,
            p_period_end: event.periodEnd ?? null,
            p_auto_renew: Boolean(event.autoRenew),
            p_billing_country: event.billingCountry ?? null,
            p_card_country: event.cardCountry ?? null,
            p_managed_payments_enabled:
              typeof event.managedPaymentsEnabled === "boolean"
                ? event.managedPaymentsEnabled
                : null,
            p_receipt_url: event.receiptUrl ?? null,
            p_invoice_pdf_url: event.invoicePdfUrl ?? null,
          });
          if (settled.error) throw new Error(settled.error.message);
          settledInitial = true;
          outcome = payRes.data.status === "paid" ? "enriched" : "settled";
          if (outcome === "settled" && settled.data) {
            const settledPay = settled.data as Record<string, unknown>;
            try {
              await service.rpc("enqueue_pro_lifecycle_email", {
                p_store_id: settledPay.store_id,
                p_user_id: settledPay.buyer_id,
                p_email_kind: "welcome",
                p_dedupe_key: `welcome:${String(payRes.data.id)}`,
                p_payload: {
                  plan_name: settledPay.plan_name || "Véndame Pro",
                  amount: settledPay.amount ?? event.amount,
                  currency: settledPay.currency ?? event.currency ?? "USD",
                  period_end: settledPay.period_end ?? event.periodEnd ?? null,
                  invoice_url:
                    settledPay.invoice_pdf_url ||
                    settledPay.receipt_url ||
                    event.invoicePdfUrl ||
                    event.receiptUrl ||
                    null,
                },
              });
              await service.rpc("dispatch_pro_lifecycle_emails");
            } catch {
              // best-effort email enqueue
            }
          }
        }
      }

      if (
        !settledInitial &&
        (event.externalSubscriptionId || event.externalCustomerId)
      ) {
        const renewed = await service.rpc("record_subscription_renewal", {
          p_provider: provider.id,
          p_environment: provider.environment,
          p_external_subscription_id: event.externalSubscriptionId ?? "",
          p_external_customer_id: event.externalCustomerId ?? null,
          p_reference: event.externalRef,
          p_amount: event.amount ?? 0,
          p_currency: event.currency ?? "USD",
          p_period_start: event.periodStart ?? event.occurredAt,
          p_period_end: event.periodEnd ?? null,
          p_paid_at: event.occurredAt,
          p_billing_country: event.billingCountry ?? null,
          p_card_country: event.cardCountry ?? null,
          p_managed_payments_enabled:
            typeof event.managedPaymentsEnabled === "boolean"
              ? event.managedPaymentsEnabled
              : null,
          p_receipt_url: event.receiptUrl ?? null,
          p_invoice_pdf_url: event.invoicePdfUrl ?? null,
        });
        if (renewed.error) throw new Error(renewed.error.message);
        if (event.externalSubscriptionId) {
          await service
            .from("seller_subscriptions")
            .update({ renewal_failed_at: null })
            .eq("billing_provider", provider.id)
            .eq("external_subscription_id", event.externalSubscriptionId);
        }
        outcome = "renewed";
      }
    } else if (event.type === "payment.failed") {
      if (event.externalSubscriptionId) {
        await service.rpc("sync_provider_subscription_state", {
          p_provider: provider.id,
          p_external_subscription_id: event.externalSubscriptionId,
          p_billing_status: "past_due",
          p_cancel_at_period_end: false,
          p_period_end: null,
          p_note: `Pago de renovación fallido (${event.externalRef})`,
        });
        await service
          .from("seller_subscriptions")
          .update({ renewal_failed_at: event.occurredAt })
          .eq("billing_provider", provider.id)
          .eq("external_subscription_id", event.externalSubscriptionId)
          .is("renewal_failed_at", null);
        outcome = "past_due";
      } else if (event.paymentId) {
        await service
          .from("subscription_payments")
          .update({
            status: "failed",
            last_error: "Pago rechazado por el proveedor",
          })
          .eq("id", event.paymentId)
          .in("status", ["initializing", "pending"]);
        outcome = "failed";
      }
    } else if (
      event.type === "subscription.updated" ||
      event.type === "subscription.canceled"
    ) {
      if (event.externalSubscriptionId) {
        await service.rpc("sync_provider_subscription_state", {
          p_provider: provider.id,
          p_external_subscription_id: event.externalSubscriptionId,
          p_billing_status:
            event.type === "subscription.canceled"
              ? "canceled"
              : (event.billingStatus ?? "active"),
          p_cancel_at_period_end: Boolean(event.cancelAtPeriodEnd),
          p_period_end: event.periodEnd ?? null,
          p_note: null,
        });
        outcome = event.type;
      }
    } else if (event.type === "refund" || event.type === "dispute") {
      await service.rpc("record_provider_billing_alert", {
        p_provider: provider.id,
        p_reference: event.externalRef,
        p_event_type: event.type,
        p_details: {
          provider_event_id: event.providerEventId,
          amount: event.amount ?? null,
          currency: event.currency ?? null,
          occurred_at: event.occurredAt,
        },
      });
      outcome = `${event.type}_logged`;
    }

    await service
      .from("billing_webhook_events")
      .update({
        status: outcome === "ignored" ? "ignored" : "processed",
        processed_at: new Date().toISOString(),
      })
      .eq("id", auditId);

    return { eventId: event.providerEventId, status: outcome };
  } catch (err) {
    await service
      .from("billing_webhook_events")
      .update({
        status: "failed",
        error_message: errorMessage(err),
        processed_at: new Date().toISOString(),
      })
      .eq("id", auditId);
    throw err;
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({});
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: "Service unavailable" }, 503);
  }

  const url = new URL(request.url);
  const requestedProvider = (url.searchParams.get("provider") ?? "").trim();
  const provider = requestedProvider
    ? getBillingProviderById(requestedProvider)
    : getActiveBillingProvider();

  if (!provider) {
    return jsonResponse({ error: "Billing provider not configured" }, 503);
  }

  let events: BillingEvent[];
  try {
    events = await provider.parseWebhook(request);
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 400);
  }

  if (events.length === 0) {
    return jsonResponse({ received: true, processed: 0 });
  }

  const service = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const results = [];
    for (const event of events) {
      results.push(await processBillingEvent(service, provider, event));
    }
    return jsonResponse({ received: true, results });
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 500);
  }
});
