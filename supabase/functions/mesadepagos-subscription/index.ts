import { createClient } from "npm:@supabase/supabase-js@2";
import { errorMessage, jsonResponse } from "../_shared/http.ts";
import {
  createQrDeposit,
  ensurePartnerBobAccount,
  getMdpConfig,
  getTransactionStatus,
  mdpLogin,
} from "../_shared/mesadepagos.ts";

function sanitizePayment(row: Record<string, unknown>) {
  const { buyer_id: _b, check_lease_until: _l, ...rest } = row;
  return rest;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({});

  const config = getMdpConfig();
  if (request.method === "GET") {
    return jsonResponse({
      configured: Boolean(config),
      environment: config?.environment ?? null,
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey || !config) {
    return jsonResponse(
      { error: "El servicio de pagos QR aún no está configurado." },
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
    const userId = userData.user.id;

    const body = await request.json().catch(() => ({}));
    const action = typeof body?.action === "string" ? body.action : "";

    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === "create") {
      const planId = typeof body?.plan_id === "string" ? body.plan_id : "";
      if (!planId) {
        return jsonResponse({ error: "Falta el identificador del plan." }, 400);
      }
      const intervalMonths = body?.billing === "annual" ? 12 : 1;

      const beginRes = await service.rpc("begin_subscription_payment", {
        p_plan_id: planId,
        p_environment: config.environment,
        p_buyer_id: userId,
        p_provider: "mesadepagos",
        p_interval_months: intervalMonths,
      });
      if (beginRes.error || !beginRes.data) {
        return jsonResponse(
          { error: beginRes.error?.message || "No se pudo iniciar el cobro." },
          400,
        );
      }

      const payment = beginRes.data as Record<string, unknown>;
      if (payment.qr_id && payment.qr_image) {
        return jsonResponse({ payment: sanitizePayment(payment) });
      }

      try {
        const token = await mdpLogin(config);
        await ensurePartnerBobAccount(config, token);
        const qr = await createQrDeposit(config, token, {
          amount: Number(payment.amount),
          referenceId: String(payment.id),
          description: `Suscripción ${String(payment.plan_name || "Véndame Pro")}`,
        });

        const updatePayload: Record<string, unknown> = {
          qr_id: qr.transactionId,
          qr_image: qr.qrCodeBase64,
          status: "pending",
          provider: "mesadepagos",
          last_error: null,
        };
        if (qr.expiresAt && !Number.isNaN(Date.parse(qr.expiresAt))) {
          updatePayload.expires_at = new Date(qr.expiresAt).toISOString();
        }

        const updated = await service
          .from("subscription_payments")
          .update(updatePayload)
          .eq("id", payment.id)
          .select("*")
          .single();

        if (updated.error || !updated.data) {
          throw new Error("No se pudo guardar el QR generado.");
        }
        return jsonResponse({ payment: sanitizePayment(updated.data) });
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
        typeof body?.payment_id === "string" ? body.payment_id : "";
      if (!paymentId) {
        return jsonResponse({ error: "Falta el identificador del pago." }, 400);
      }

      const found = await service
        .from("subscription_payments")
        .select("*, stores!inner(owner_id)")
        .eq("id", paymentId)
        .eq("stores.owner_id", userId)
        .maybeSingle();

      if (found.error || !found.data) {
        return jsonResponse({ error: "No se encontró el pago." }, 404);
      }

      const { stores: _s, ...payment } = found.data as Record<string, unknown>;
      if (payment.status === "paid" || payment.status === "review") {
        return jsonResponse({ payment: sanitizePayment(payment) });
      }

      if (
        ["initializing", "pending"].includes(String(payment.status)) &&
        typeof payment.qr_id === "string" &&
        payment.qr_id.length > 0
      ) {
        const token = await mdpLogin(config);
        const check = await getTransactionStatus(
          config,
          token,
          payment.qr_id,
          String(payment.id),
        );

        await service
          .from("subscription_payments")
          .update({ checked_at: new Date().toISOString() })
          .eq("id", payment.id);

        if (check.state === "paid") {
          const settled = await service.rpc("settle_mesadepagos_subscription", {
            p_id: payment.id,
            p_reference: check.reference || payment.qr_id,
            p_amount: check.amount ?? Number(payment.amount),
            p_currency: check.currency ?? String(payment.currency || "BOB"),
            p_source_bank: "Mesa de Pagos QR",
            p_paid_at: check.paidAt ?? new Date().toISOString(),
          });
          if (settled.error || !settled.data) {
            return jsonResponse(
              {
                error:
                  settled.error?.message ||
                  "Pago detectado pero no se pudo activar la suscripción.",
              },
              500,
            );
          }
          return jsonResponse({
            payment: sanitizePayment(settled.data as Record<string, unknown>),
          });
        }

        if (check.state === "expired" || check.state === "failed") {
          const updated = await service
            .from("subscription_payments")
            .update({ status: check.state })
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

    return jsonResponse({ error: "Acción no soportada." }, 400);
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 500);
  }
});
