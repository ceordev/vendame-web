import { createClient } from "npm:@supabase/supabase-js@2";
import { errorMessage, jsonResponse } from "../_shared/http.ts";
import {
  getMdpConfig,
  mdpLogin,
  normalizeMdpStatus,
  registerWebhook,
} from "../_shared/mesadepagos.ts";

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({});

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: "Not configured" }, 503);
  }

  const webhookSecret = (Deno.env.get("MDP_WEBHOOK_SECRET") ?? "").trim();

  if (request.method === "PUT") {
    if (!webhookSecret) {
      return jsonResponse({ error: "MDP_WEBHOOK_SECRET not configured" }, 503);
    }
    const headerSecret = (
      request.headers.get("x-webhook-secret") ??
      request.headers.get("x-api-key") ??
      ""
    ).trim();
    if (!sameSecret(headerSecret, webhookSecret)) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    const config = getMdpConfig();
    if (!config) {
      return jsonResponse({ error: "Mesa de Pagos not configured" }, 503);
    }
    try {
      const token = await mdpLogin(config);
      const webhookUrl = `${supabaseUrl}/functions/v1/mesadepagos-webhook`;
      const result = await registerWebhook(
        config,
        token,
        webhookUrl,
        webhookSecret,
      );
      return jsonResponse({ ok: true, webhookUrl, result });
    } catch (err) {
      return jsonResponse({ error: errorMessage(err) }, 502);
    }
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  if (webhookSecret) {
    const headerSecret = (
      request.headers.get("x-api-key") ??
      request.headers.get("x-webhook-secret") ??
      ""
    ).trim();
    if (!sameSecret(headerSecret, webhookSecret)) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
  }

  try {
    const payload = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const tx = (
      payload.details && typeof payload.details === "object"
        ? payload.details
        : payload.data && typeof payload.data === "object"
          ? payload.data
          : payload.transaction && typeof payload.transaction === "object"
            ? payload.transaction
            : payload
    ) as Record<string, unknown>;

    const referenceId = String(
      payload.externalReference ??
        tx.externalReference ??
        tx.referenceId ??
        tx.reference_id ??
        payload.referenceId ??
        "",
    ).trim();
    const transactionId = String(
      tx.transactionId ??
        tx.transaction_id ??
        tx.id ??
        payload.transactionId ??
        "",
    ).trim();

    if (!referenceId && !transactionId) {
      return jsonResponse({ received: true, ignored: "missing_identifiers" });
    }

    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let paymentQuery = service.from("subscription_payments").select("*");
    if (referenceId) {
      paymentQuery = paymentQuery.eq("id", referenceId);
    } else {
      paymentQuery = paymentQuery.eq("qr_id", transactionId);
    }
    const found = await paymentQuery.maybeSingle();
    if (found.error || !found.data) {
      return jsonResponse({ received: true, ignored: "payment_not_found" });
    }

    const payment = found.data as Record<string, unknown>;
    const eventOrStatus =
      payload.status ??
      tx.status ??
      payload.event ??
      payload.type ??
      tx.event ??
      "";
    const state = normalizeMdpStatus(eventOrStatus);

    if (state === "paid") {
      const amountRaw = tx.fiatAmount ?? tx.amount ?? payment.amount;
      const currencyRaw =
        tx.fiatCurrency ?? tx.currency ?? payment.currency ?? "BOB";
      const payer =
        tx.payer && typeof tx.payer === "object"
          ? (tx.payer as Record<string, unknown>)
          : null;
      const sourceBank =
        typeof payer?.bankName === "string" && payer.bankName.trim()
          ? payer.bankName.trim()
          : "Mesa de Pagos QR";
      const paidAt =
        typeof tx.paidAt === "string"
          ? tx.paidAt
          : typeof payload.timestamp === "string"
            ? payload.timestamp
            : new Date().toISOString();
      const settled = await service.rpc("settle_mesadepagos_subscription", {
        p_id: payment.id,
        p_reference: transactionId || String(payment.qr_id || payment.id),
        p_amount: Number(amountRaw),
        p_currency: String(currencyRaw),
        p_source_bank: sourceBank,
        p_paid_at: paidAt,
      });
      if (settled.error) {
        return jsonResponse({ error: settled.error.message }, 400);
      }
      return jsonResponse({ received: true, status: "settled" });
    }

    if (
      (state === "failed" || state === "expired") &&
      ["initializing", "pending"].includes(String(payment.status))
    ) {
      await service
        .from("subscription_payments")
        .update({
          status: state,
          last_error:
            typeof tx.message === "string" ? tx.message : `Webhook: ${state}`,
        })
        .eq("id", payment.id);
      return jsonResponse({ received: true, status: state });
    }

    return jsonResponse({ received: true, status: state });
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 500);
  }
});
