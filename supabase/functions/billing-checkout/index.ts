import { createClient } from "npm:@supabase/supabase-js@2";
import { errorMessage, jsonResponse } from "../_shared/http.ts";
import {
  getActiveBillingProvider,
  getBillingProviderById,
} from "../_shared/billing/registry.ts";

function sanitizePayment(row: Record<string, unknown>) {
  const { buyer_id: _b, check_lease_until: _l, ...rest } = row;
  return rest;
}

async function enqueueAndDispatchProEmail(
  service: ReturnType<typeof createClient>,
  params: {
    storeId: string;
    userId: string;
    kind: string;
    dedupeKey: string;
    payload: Record<string, unknown>;
  },
) {
  try {
    await service.rpc("enqueue_pro_lifecycle_email", {
      p_store_id: params.storeId,
      p_user_id: params.userId,
      p_email_kind: params.kind,
      p_dedupe_key: params.dedupeKey,
      p_payload: params.payload,
    });
    await service.rpc("dispatch_pro_lifecycle_emails");
  } catch {
    // Email delivery is best-effort and never blocks billing actions
  }
}

function resolveOrigin(request: Request): string {
  const configured = (Deno.env.get("APP_PUBLIC_URL") ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const headerOrigin = (request.headers.get("origin") ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (
    headerOrigin &&
    (/^https:\/\//i.test(headerOrigin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(headerOrigin))
  ) {
    return headerOrigin;
  }
  return "https://vendame.app";
}

function safeReturnPath(raw: unknown): string {
  if (typeof raw !== "string") return "/mi-tienda/suscripcion";
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("://") &&
    trimmed.length <= 200
  ) {
    return trimmed;
  }
  return "/mi-tienda/suscripcion";
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({});

  const provider = getActiveBillingProvider();
  if (request.method === "GET") {
    return jsonResponse({
      configured: Boolean(provider),
      provider: provider?.id ?? null,
      environment: provider?.environment ?? null,
      capabilities: provider?.capabilities ?? null,
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey || !provider) {
    return jsonResponse(
      { error: "El servicio de pagos aún no está configurado." },
      503,
    );
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: { Authorization: request.headers.get("authorization") ?? "" },
      },
      auth: { persistSession: false },
    });
    const { data: userData, error: authError } =
      await authClient.auth.getUser();
    if (authError || !userData.user) {
      return jsonResponse({ error: "Inicia sesión nuevamente." }, 401);
    }

    const user = userData.user;
    const userId = user.id;
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const action = typeof body.action === "string" ? body.action : "";

    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const origin = resolveOrigin(request);
    const returnPath = safeReturnPath(body.return_path);

    if (action === "create") {
      const planId = typeof body.plan_id === "string" ? body.plan_id : "";
      if (!planId) {
        return jsonResponse({ error: "Falta el identificador del plan." }, 400);
      }
      const intervalMonths: 1 | 12 = body.billing === "annual" ? 12 : 1;
      const currency = "USD";

      const beginRes = await service.rpc("begin_subscription_payment", {
        p_plan_id: planId,
        p_environment: provider.environment,
        p_buyer_id: userId,
        p_provider: provider.id,
        p_interval_months: intervalMonths,
        p_currency: currency,
      });

      if (beginRes.error || !beginRes.data) {
        return jsonResponse(
          { error: beginRes.error?.message || "No se pudo iniciar el cobro." },
          400,
        );
      }

      const payment = beginRes.data as Record<string, unknown>;
      if (
        typeof payment.checkout_url === "string" &&
        payment.checkout_url.length > 0 &&
        typeof payment.external_ref === "string" &&
        payment.external_ref.length > 0
      ) {
        return jsonResponse({
          payment: sanitizePayment(payment),
          checkout: {
            kind: "redirect",
            url: payment.checkout_url,
            external_ref: payment.external_ref,
          },
        });
      }

      try {
        const [catalogRes, customerRes, storeRes] = await Promise.all([
          service
            .from("billing_provider_products")
            .select("external_price_id, external_product_id")
            .eq("provider", provider.id)
            .eq("environment", provider.environment)
            .eq("plan_id", planId)
            .eq("interval_months", intervalMonths)
            .eq("currency", currency)
            .eq("active", true)
            .maybeSingle(),
          service
            .from("billing_customers")
            .select("external_customer_id")
            .eq("store_id", payment.store_id)
            .eq("provider", provider.id)
            .eq("environment", provider.environment)
            .maybeSingle(),
          service
            .from("stores")
            .select("country_code")
            .eq("id", payment.store_id)
            .maybeSingle(),
        ]);

        const externalPriceId = catalogRes.data?.external_price_id ?? null;
        const externalCustomerId =
          customerRes.data?.external_customer_id ?? null;

        const countryFromStore =
          typeof storeRes.data?.country_code === "string"
            ? storeRes.data.country_code
            : null;
        const countryFromBody =
          typeof body.country_code === "string" ? body.country_code : null;
        const countryFromMeta =
          typeof user.user_metadata?.country_code === "string"
            ? user.user_metadata.country_code
            : null;
        const customerCountry = (
          countryFromStore ||
          countryFromBody ||
          countryFromMeta ||
          ""
        )
          .trim()
          .toUpperCase();

        const rawIpCountry = (
          request.headers.get("cf-ipcountry") ??
          request.headers.get("x-vercel-ip-country") ??
          (typeof body.ip_country === "string" ? body.ip_country : "")
        )
          .trim()
          .toUpperCase();
        const ipCountry =
          /^[A-Z]{2}$/.test(rawIpCountry) &&
          rawIpCountry !== "XX" &&
          rawIpCountry !== "T1"
            ? rawIpCountry
            : null;

        const sep = returnPath.includes("?") ? "&" : "?";
        const successUrl = `${origin}${returnPath}${sep}checkout=return&payment_id=${encodeURIComponent(String(payment.id))}&session_id={CHECKOUT_SESSION_ID}`;
        const cancelUrl = `${origin}${returnPath}${sep}checkout=canceled`;

        const checkout = await provider.createCheckout({
          paymentId: String(payment.id),
          storeId: String(payment.store_id),
          buyerEmail: user.email ?? "",
          planName: String(payment.plan_name || "Véndame Pro"),
          amount: Number(payment.amount),
          currency,
          intervalMonths,
          externalPriceId,
          externalCustomerId,
          customerCountry: customerCountry || null,
          ipCountry,
          successUrl,
          cancelUrl,
        });

        const updatePayload: Record<string, unknown> = {
          provider: provider.id,
          external_ref: checkout.externalRef,
          status: "pending",
          ip_country: ipCountry,
          last_error: null,
        };

        if (checkout.kind === "redirect") {
          updatePayload.checkout_url = checkout.url;
          updatePayload.managed_payments_enabled = Boolean(
            checkout.managedPaymentsEnabled,
          );
          if (checkout.expiresAt && !Number.isNaN(Date.parse(checkout.expiresAt))) {
            updatePayload.expires_at = new Date(
              checkout.expiresAt,
            ).toISOString();
          }
        } else {
          updatePayload.qr_id = checkout.externalRef;
          updatePayload.qr_image = checkout.qrImageBase64;
          updatePayload.expires_at = new Date(checkout.expiresAt).toISOString();
        }

        const updated = await service
          .from("subscription_payments")
          .update(updatePayload)
          .eq("id", payment.id)
          .select("*")
          .single();

        if (updated.error || !updated.data) {
          throw new Error("No se pudo guardar la sesión de pago.");
        }

        return jsonResponse({
          payment: sanitizePayment(updated.data),
          checkout:
            checkout.kind === "redirect"
              ? {
                  kind: "redirect",
                  url: checkout.url,
                  external_ref: checkout.externalRef,
                }
              : {
                  kind: "qr",
                  external_ref: checkout.externalRef,
                  qr_image: checkout.qrImageBase64,
                },
        });
      } catch (err) {
        await service
          .from("subscription_payments")
          .update({
            status: "failed",
            last_error: errorMessage(err),
          })
          .eq("id", payment.id);
        return jsonResponse({ error: errorMessage(err) }, 502);
      }
    }

    if (action === "check") {
      const paymentId =
        typeof body.payment_id === "string" ? body.payment_id.trim() : "";
      const sessionId =
        typeof body.session_id === "string" ? body.session_id.trim() : "";
      if (!paymentId && !sessionId) {
        return jsonResponse(
          { error: "Falta el identificador del pago." },
          400,
        );
      }

      let query = service
        .from("subscription_payments")
        .select("*, stores!inner(owner_id)")
        .eq("stores.owner_id", userId);

      if (paymentId) {
        query = query.eq("id", paymentId);
      } else {
        query = query.eq("external_ref", sessionId);
      }

      const found = await query.maybeSingle();
      if (found.error || !found.data) {
        return jsonResponse({ error: "No se encontró el pago." }, 404);
      }

      const { stores: _s, ...payment } = found.data as Record<string, unknown>;
      if (payment.status === "paid" || payment.status === "review") {
        return jsonResponse({ payment: sanitizePayment(payment) });
      }

      const paymentProvider =
        getBillingProviderById(String(payment.provider || provider.id)) ??
        provider;

      const extRef = String(payment.external_ref || payment.qr_id || "").trim();
      if (
        ["initializing", "pending"].includes(String(payment.status)) &&
        extRef.length > 0
      ) {
        const event = await paymentProvider.getCheckoutStatus(
          extRef,
          String(payment.id),
        );

        if (event?.type === "payment.succeeded") {
          const settled = await service.rpc("settle_subscription_payment", {
            p_id: payment.id,
            p_provider: paymentProvider.id,
            p_reference: event.externalRef || extRef,
            p_amount: event.amount ?? Number(payment.amount),
            p_currency: event.currency ?? String(payment.currency || "USD"),
            p_source_label: paymentProvider.displayName,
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
          if (settled.error) {
            return jsonResponse({ error: settled.error.message }, 400);
          }
          const settledPay = settled.data as Record<string, unknown>;
          await enqueueAndDispatchProEmail(service, {
            storeId: String(settledPay.store_id || payment.store_id),
            userId,
            kind: "welcome",
            dedupeKey: `welcome:${String(payment.id)}`,
            payload: {
              plan_name: settledPay.plan_name || payment.plan_name || "Véndame Pro",
              amount: settledPay.amount ?? payment.amount,
              currency: settledPay.currency ?? payment.currency ?? "USD",
              period_end: settledPay.period_end ?? event.periodEnd ?? null,
              invoice_url:
                settledPay.invoice_pdf_url ||
                settledPay.receipt_url ||
                event.invoicePdfUrl ||
                event.receiptUrl ||
                null,
            },
          });
          return jsonResponse({
            payment: sanitizePayment(settledPay),
          });
        }

        if (event?.type === "payment.failed") {
          const updated = await service
            .from("subscription_payments")
            .update({ status: "expired", last_error: "Sesión de pago expirada" })
            .eq("id", payment.id)
            .select("*")
            .single();
          if (!updated.error && updated.data) {
            return jsonResponse({ payment: sanitizePayment(updated.data) });
          }
        }
      }

      return jsonResponse({ payment: sanitizePayment(payment) });
    }

    if (action === "portal") {
      const storeRes = await service
        .from("stores")
        .select("id")
        .eq("owner_id", userId)
        .limit(1)
        .maybeSingle();

      if (storeRes.error || !storeRes.data) {
        return jsonResponse({ error: "No se encontró tu tienda." }, 404);
      }

      const subRes = await service
        .from("seller_subscriptions")
        .select("billing_provider, external_customer_id")
        .eq("store_id", storeRes.data.id)
        .maybeSingle();

      const providerId = String(
        subRes.data?.billing_provider || provider.id,
      ).trim();
      let customerId = String(subRes.data?.external_customer_id || "").trim();

      if (!customerId) {
        const custRes = await service
          .from("billing_customers")
          .select("external_customer_id")
          .eq("store_id", storeRes.data.id)
          .eq("provider", providerId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        customerId = String(custRes.data?.external_customer_id || "").trim();
      }

      const portalProvider = getBillingProviderById(providerId);
      if (!customerId || !portalProvider?.createPortalLink) {
        return jsonResponse(
          {
            error:
              "Esta suscripción no tiene un portal de autogestión disponible.",
          },
          400,
        );
      }

      const url = await portalProvider.createPortalLink(
        customerId,
        `${origin}${returnPath}`,
      );
      return jsonResponse({ url });
    }

    if (action === "cancel_renewal") {
      const cancelAtPeriodEnd = body.cancel !== false;
      const storeRes = await service
        .from("stores")
        .select("id")
        .eq("owner_id", userId)
        .limit(1)
        .maybeSingle();

      if (storeRes.error || !storeRes.data) {
        return jsonResponse({ error: "No se encontró tu tienda." }, 404);
      }

      const subRes = await service
        .from("seller_subscriptions")
        .select(
          "id, status, ends_at, billing_provider, external_subscription_id, auto_renew, cancel_at_period_end",
        )
        .eq("store_id", storeRes.data.id)
        .maybeSingle();

      if (
        subRes.error ||
        !subRes.data ||
        subRes.data.status !== "active"
      ) {
        return jsonResponse(
          { error: "No tienes una suscripción Pro activa para modificar." },
          400,
        );
      }

      const subRow = subRes.data;
      const providerId = String(
        subRow.billing_provider || provider.id,
      ).trim();
      const extSubId = String(subRow.external_subscription_id || "").trim();

      let periodEnd: string | null = null;
      let billingStatus = "active";

      if (extSubId) {
        const subProvider = getBillingProviderById(providerId);
        if (subProvider?.setCancelAtPeriodEnd) {
          const updated = await subProvider.setCancelAtPeriodEnd(
            extSubId,
            cancelAtPeriodEnd,
          );
          periodEnd = updated.periodEnd ?? null;
          billingStatus = updated.billingStatus ?? "active";
        }

        const synced = await service.rpc("sync_provider_subscription_state", {
          p_provider: providerId,
          p_external_subscription_id: extSubId,
          p_billing_status: billingStatus,
          p_cancel_at_period_end: cancelAtPeriodEnd,
          p_period_end: periodEnd,
          p_note: cancelAtPeriodEnd
            ? "Renovación automática cancelada por el usuario (beneficios vigentes hasta fin de periodo)"
            : "Renovación automática reactivada por el usuario",
        });
        if (synced.error) {
          return jsonResponse({ error: synced.error.message }, 400);
        }
      } else {
        await service
          .from("seller_subscriptions")
          .update({
            auto_renew: !cancelAtPeriodEnd,
            cancel_at_period_end: cancelAtPeriodEnd,
            updated_at: new Date().toISOString(),
          })
          .eq("id", subRow.id);
      }

      if (cancelAtPeriodEnd) {
        const effectiveEndsAt = periodEnd ?? subRow.ends_at;
        const cycleKey =
          typeof effectiveEndsAt === "string"
            ? effectiveEndsAt.slice(0, 10)
            : new Date().toISOString().slice(0, 10);
        await enqueueAndDispatchProEmail(service, {
          storeId: String(storeRes.data.id),
          userId,
          kind: "canceled_by_user",
          dedupeKey: `canceled_by_user:${String(subRow.id)}:${cycleKey}`,
          payload: {
            plan_name: "Véndame Pro",
            ends_at: effectiveEndsAt,
          },
        });
      }

      return jsonResponse({
        cancel_at_period_end: cancelAtPeriodEnd,
        auto_renew: !cancelAtPeriodEnd,
        ends_at: periodEnd ?? subRow.ends_at,
      });
    }

    if (action === "refund_preview") {
      const paymentId =
        typeof body.payment_id === "string" ? body.payment_id.trim() : "";
      if (!paymentId) {
        return jsonResponse({ error: "Falta el identificador del pago." }, 400);
      }
      const evalRes = await service.rpc("evaluate_subscription_refund", {
        p_payment_id: paymentId,
        p_buyer_id: userId,
      });
      if (evalRes.error || !evalRes.data) {
        return jsonResponse(
          { error: evalRes.error?.message || "No se pudo evaluar el reembolso." },
          400,
        );
      }
      return jsonResponse({ preview: evalRes.data });
    }

    if (action === "refund_request") {
      const paymentId =
        typeof body.payment_id === "string" ? body.payment_id.trim() : "";
      const reason =
        typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
      if (!paymentId) {
        return jsonResponse({ error: "Falta el identificador del pago." }, 400);
      }

      const evalRes = await service.rpc("evaluate_subscription_refund", {
        p_payment_id: paymentId,
        p_buyer_id: userId,
      });
      if (evalRes.error || !evalRes.data) {
        return jsonResponse(
          { error: evalRes.error?.message || "No se pudo evaluar el reembolso." },
          400,
        );
      }

      const preview = evalRes.data as Record<string, unknown>;
      if (!preview.eligible) {
        return jsonResponse(
          {
            error:
              String(preview.ineligible_reason || "") ||
              "Este pago no es elegible para reembolso.",
          },
          400,
        );
      }

      if (preview.requires_admin_review) {
        const pendingRes = await service.rpc(
          "create_pending_subscription_refund",
          {
            p_payment_id: paymentId,
            p_buyer_id: userId,
            p_reason: reason,
          },
        );
        if (pendingRes.error) {
          return jsonResponse({ error: pendingRes.error.message }, 400);
        }
        const pendingRefund = pendingRes.data as Record<string, unknown>;
        await enqueueAndDispatchProEmail(service, {
          storeId: String(pendingRefund.store_id || ""),
          userId,
          kind: "refund_pending",
          dedupeKey: `refund_pending:${String(pendingRefund.id || paymentId)}`,
          payload: {
            plan_name: "Véndame Pro",
            refund_amount: pendingRefund.refund_amount ?? preview.refund_amount,
            currency: pendingRefund.currency ?? preview.currency ?? "USD",
          },
        });
        return jsonResponse({
          mode: "manual_review",
          refund: pendingRefund,
          message:
            "Tu solicitud de reembolso fue enviada a revisión administrativa debido al historial reciente de reembolsos.",
        });
      }

      const payRes = await service
        .from("subscription_payments")
        .select(
          "id, store_id, provider, voucher_id, external_ref, external_subscription_id, currency",
        )
        .eq("id", paymentId)
        .maybeSingle();

      if (payRes.error || !payRes.data) {
        return jsonResponse({ error: "No se encontró el pago." }, 404);
      }

      const payRow = payRes.data;
      const refundProvider =
        getBillingProviderById(String(payRow.provider || provider.id)) ??
        provider;

      if (!refundProvider.refundPayment) {
        return jsonResponse(
          {
            error:
              "Este método de pago no soporta reembolsos automáticos. Contacta a soporte.",
          },
          400,
        );
      }

      // Cancel active recurring subscription first so no future renewals occur
      let extSubId = String(payRow.external_subscription_id || "").trim();
      if (!extSubId) {
        const subRes = await service
          .from("seller_subscriptions")
          .select("external_subscription_id")
          .eq("store_id", payRow.store_id)
          .maybeSingle();
        extSubId = String(subRes.data?.external_subscription_id || "").trim();
      }

      if (extSubId && refundProvider.cancelSubscription) {
        await refundProvider.cancelSubscription(extSubId);
      }

      const externalRef = String(
        payRow.voucher_id || payRow.external_ref || "",
      ).trim();
      const refundAmount = Number(preview.refund_amount);

      const providerRefund = await refundProvider.refundPayment({
        paymentId,
        externalRef,
        amount: refundAmount,
        currency: String(payRow.currency || "USD"),
        reason,
      });

      const completedRes = await service.rpc("complete_subscription_refund", {
        p_payment_id: paymentId,
        p_buyer_id: userId,
        p_external_refund_id: providerRefund.externalRefundId,
        p_refund_amount: refundAmount,
        p_fee_amount: Number(preview.fee_amount || 0),
        p_usage_deduction: Number(preview.usage_deduction || 0),
        p_days_elapsed: Number(preview.days_elapsed || 0),
        p_total_period_days: Number(preview.total_period_days || 30),
        p_mode: "automatic",
        p_reason: reason,
      });

      if (completedRes.error) {
        return jsonResponse({ error: completedRes.error.message }, 500);
      }

      const completedRefund = completedRes.data as Record<string, unknown>;
      await enqueueAndDispatchProEmail(service, {
        storeId: String(payRow.store_id),
        userId,
        kind: "refund_completed",
        dedupeKey: `refund_completed:${String(completedRefund.id || paymentId)}`,
        payload: {
          plan_name: "Véndame Pro",
          refund_amount: refundAmount,
          currency: String(payRow.currency || "USD"),
          products_hidden: Number(completedRefund.products_hidden ?? 0),
        },
      });

      return jsonResponse({
        mode: "automatic",
        refund: completedRefund,
      });
    }

    if (action === "admin_approve_refund") {
      const adminCheck = await authClient.rpc("admin_require");
      if (adminCheck.error) {
        return jsonResponse({ error: "Acceso restringido a administradores." }, 403);
      }

      const refundId =
        typeof body.refund_id === "string" ? body.refund_id.trim() : "";
      const adminNote =
        typeof body.admin_note === "string"
          ? body.admin_note.trim().slice(0, 1000)
          : "";
      if (!refundId) {
        return jsonResponse(
          { error: "Falta el identificador de la solicitud de reembolso." },
          400,
        );
      }

      const refRes = await service
        .from("subscription_refunds")
        .select("*")
        .eq("id", refundId)
        .eq("status", "pending_review")
        .maybeSingle();

      if (refRes.error || !refRes.data) {
        return jsonResponse(
          { error: "No se encontró una solicitud pendiente con ese ID." },
          404,
        );
      }

      const refRow = refRes.data;
      const payRes = await service
        .from("subscription_payments")
        .select(
          "id, store_id, provider, voucher_id, external_ref, external_subscription_id, currency",
        )
        .eq("id", refRow.payment_id)
        .maybeSingle();

      if (payRes.error || !payRes.data) {
        return jsonResponse({ error: "No se encontró el pago asociado." }, 404);
      }

      const payRow = payRes.data;
      const refundProvider =
        getBillingProviderById(String(payRow.provider || provider.id)) ??
        provider;

      if (!refundProvider.refundPayment) {
        return jsonResponse(
          { error: "El proveedor de este pago no soporta reembolsos por API." },
          400,
        );
      }

      let extSubId = String(payRow.external_subscription_id || "").trim();
      if (!extSubId) {
        const subRes = await service
          .from("seller_subscriptions")
          .select("external_subscription_id")
          .eq("store_id", payRow.store_id)
          .maybeSingle();
        extSubId = String(subRes.data?.external_subscription_id || "").trim();
      }
      if (extSubId && refundProvider.cancelSubscription) {
        await refundProvider.cancelSubscription(extSubId);
      }

      const externalRef = String(
        payRow.voucher_id || payRow.external_ref || "",
      ).trim();

      const providerRefund = await refundProvider.refundPayment({
        paymentId: String(payRow.id),
        externalRef,
        amount: Number(refRow.refund_amount),
        currency: String(refRow.currency || "USD"),
        reason: String(refRow.reason || ""),
      });

      const completedRes = await service.rpc("complete_subscription_refund", {
        p_payment_id: refRow.payment_id,
        p_buyer_id: refRow.user_id,
        p_external_refund_id: providerRefund.externalRefundId,
        p_refund_amount: Number(refRow.refund_amount),
        p_fee_amount: Number(refRow.fee_amount || 0),
        p_usage_deduction: Number(refRow.usage_deduction || 0),
        p_days_elapsed: Number(refRow.days_elapsed || 0),
        p_total_period_days: Number(refRow.total_period_days || 30),
        p_mode: "manual_review",
        p_reason: String(refRow.reason || ""),
        p_refund_id: refRow.id,
        p_admin_id: userId,
        p_admin_note: adminNote,
      });

      if (completedRes.error) {
        return jsonResponse({ error: completedRes.error.message }, 500);
      }

      const approvedRefund = completedRes.data as Record<string, unknown>;
      await enqueueAndDispatchProEmail(service, {
        storeId: String(payRow.store_id),
        userId: String(refRow.user_id),
        kind: "refund_completed",
        dedupeKey: `refund_completed:${String(refRow.id)}`,
        payload: {
          plan_name: "Véndame Pro",
          refund_amount: Number(refRow.refund_amount),
          currency: String(refRow.currency || "USD"),
          products_hidden: Number(approvedRefund.products_hidden ?? 0),
        },
      });

      return jsonResponse({ refund: approvedRefund });
    }

    return jsonResponse({ error: "Acción no soportada." }, 400);
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 500);
  }
});
