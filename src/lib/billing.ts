import { getSupabase } from "@/lib/supabase";

export type BillingCycle = "monthly" | "annual";

export type BillingCheckoutResponse = {
  payment: Record<string, unknown>;
  checkout:
    | { kind: "redirect"; url: string; external_ref: string }
    | { kind: "qr"; external_ref: string; qr_image: string };
};

export type BillingCheckResponse = {
  payment: Record<string, unknown>;
};

export type RefundPreview = {
  eligible: boolean;
  ineligible_reason?: string;
  payment_id?: string;
  provider?: string;
  original_amount?: number;
  currency?: string;
  fee_percent?: number;
  fee_amount?: number;
  days_elapsed?: number;
  total_period_days?: number;
  usage_deduction?: number;
  refund_amount?: number;
  requires_admin_review?: boolean;
  frequent_refund_reason?: string | null;
  recent_refunds_60d?: number;
  recent_refunds_180d?: number;
  free_product_limit?: number;
  visible_products?: number;
  products_to_hide?: number;
};

export type RefundRequestResponse = {
  mode: "automatic" | "manual_review";
  refund: Record<string, unknown>;
  message?: string;
};

async function detectIpCountry(): Promise<string | null> {
  try {
    const res = await fetch("/api/geo", { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { country?: unknown };
    if (typeof json.country === "string" && /^[A-Z]{2}$/.test(json.country)) {
      return json.country;
    }
    return null;
  } catch {
    return null;
  }
}

async function extractFunctionError(
  error: unknown,
  fallback: string,
): Promise<string> {
  if (error && typeof error === "object" && "context" in error) {
    const ctx = (error as { context?: { json?: () => Promise<unknown> } })
      .context;
    try {
      const detail = (await ctx?.json?.()) as { error?: unknown } | undefined;
      if (typeof detail?.error === "string" && detail.error.trim()) {
        return detail.error;
      }
    } catch {
      // ignore JSON parse failure on non-JSON error responses
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export async function startSubscriptionCheckout(params: {
  planId: string;
  billing: BillingCycle;
  returnPath?: string;
  countryCode?: string | null;
}): Promise<BillingCheckoutResponse> {
  const db = getSupabase();
  if (!db) throw new Error("Servicio no disponible.");

  const ipCountry = await detectIpCountry();

  const { data, error } = await db.functions.invoke("billing-checkout", {
    body: {
      action: "create",
      plan_id: params.planId,
      billing: params.billing,
      return_path: params.returnPath,
      country_code: params.countryCode ?? undefined,
      ip_country: ipCountry ?? undefined,
    },
  });

  if (error) {
    throw new Error(
      await extractFunctionError(
        error,
        "No se pudo iniciar el proceso de pago. Vuelve a intentar.",
      ),
    );
  }
  if (!data?.checkout || !data?.payment) {
    throw new Error("El servicio de pagos no devolvió una sesión válida.");
  }
  return data as BillingCheckoutResponse;
}

export async function checkSubscriptionPayment(params: {
  paymentId?: string;
  sessionId?: string;
}): Promise<BillingCheckResponse> {
  const db = getSupabase();
  if (!db) throw new Error("Servicio no disponible.");

  const { data, error } = await db.functions.invoke("billing-checkout", {
    body: {
      action: "check",
      payment_id: params.paymentId,
      session_id: params.sessionId,
    },
  });

  if (error) {
    throw new Error(
      await extractFunctionError(
        error,
        "No se pudo verificar el estado de tu pago.",
      ),
    );
  }
  if (!data?.payment) {
    throw new Error("No se pudo leer el estado del pago.");
  }
  return data as BillingCheckResponse;
}

export async function openBillingPortal(returnPath?: string): Promise<string> {
  const db = getSupabase();
  if (!db) throw new Error("Servicio no disponible.");

  const { data, error } = await db.functions.invoke("billing-checkout", {
    body: {
      action: "portal",
      return_path: returnPath,
    },
  });

  if (error) {
    throw new Error(
      await extractFunctionError(
        error,
        "No se pudo abrir el portal de gestión de suscripción.",
      ),
    );
  }
  if (typeof data?.url !== "string" || !data.url) {
    throw new Error("El portal de suscripción no devolvió un enlace válido.");
  }
  return data.url;
}

export async function setSubscriptionCancelAtPeriodEnd(
  cancel: boolean,
): Promise<{ cancel_at_period_end: boolean; auto_renew: boolean; ends_at?: string }> {
  const db = getSupabase();
  if (!db) throw new Error("Servicio no disponible.");

  const { data, error } = await db.functions.invoke("billing-checkout", {
    body: {
      action: "cancel_renewal",
      cancel,
    },
  });

  if (error) {
    throw new Error(
      await extractFunctionError(
        error,
        cancel
          ? "No se pudo cancelar la renovación automática."
          : "No se pudo reactivar la renovación automática.",
      ),
    );
  }
  return data as {
    cancel_at_period_end: boolean;
    auto_renew: boolean;
    ends_at?: string;
  };
}

export async function previewSubscriptionRefund(
  paymentId: string,
): Promise<RefundPreview> {
  const db = getSupabase();
  if (!db) throw new Error("Servicio no disponible.");

  const { data, error } = await db.functions.invoke("billing-checkout", {
    body: {
      action: "refund_preview",
      payment_id: paymentId,
    },
  });

  if (error) {
    throw new Error(
      await extractFunctionError(
        error,
        "No se pudo calcular el reembolso para este pago.",
      ),
    );
  }
  if (!data?.preview) {
    throw new Error("No se pudo obtener el cálculo de reembolso.");
  }
  return data.preview as RefundPreview;
}

export async function requestSubscriptionRefund(
  paymentId: string,
  reason: string,
): Promise<RefundRequestResponse> {
  const db = getSupabase();
  if (!db) throw new Error("Servicio no disponible.");

  const { data, error } = await db.functions.invoke("billing-checkout", {
    body: {
      action: "refund_request",
      payment_id: paymentId,
      reason,
    },
  });

  if (error) {
    throw new Error(
      await extractFunctionError(
        error,
        "No se pudo procesar tu solicitud de reembolso.",
      ),
    );
  }
  if (!data?.mode || !data?.refund) {
    throw new Error("Respuesta inválida del servicio de reembolsos.");
  }
  return data as RefundRequestResponse;
}
