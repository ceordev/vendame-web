"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Crown,
  CalendarClock,
  Package,
  Receipt,
  CheckCircle2,
  TriangleAlert,
  ShieldCheck,
  RefreshCw,
  CreditCard,
  MessageCircle,
  ExternalLink,
  Loader2,
  FileText,
  RotateCcw,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import {
  checkSubscriptionPayment,
  openBillingPortal,
  previewSubscriptionRefund,
  requestSubscriptionRefund,
  setSubscriptionCancelAtPeriodEnd,
  startSubscriptionCheckout,
  type RefundPreview,
} from "@/lib/billing";
import { useShop } from "./providers";
import { money } from "@/lib/types";
import { usePublicOffer } from "./public-offer-provider";
import { ProPlanPrices } from "./pro-workspace-hero";
import { ProSalesContact } from "./pro-sales-contact";
import { Dialog } from "./dialog";
import type { PublicPlan } from "@/lib/public-offer";
import { legalVersion } from "@/lib/legal";
import { recordLegalConsent } from "@/lib/legal-consent";

type Payment = {
  id: string;
  status: string;
  environment: string;
  amount: number;
  interval_months?: number;
  expires_at: string;
  voucher_id?: string;
  period_start?: string;
  period_end?: string;
};

type PaymentHistoryItem = {
  id: string;
  plan_name: string;
  amount: number;
  currency: string;
  interval_months: number;
  status: string;
  provider: string;
  voucher_id?: string | null;
  receipt_url?: string | null;
  invoice_pdf_url?: string | null;
  refunded_amount?: number | null;
  refunded_at?: string | null;
  managed_payments_enabled?: boolean;
  can_refund?: boolean;
  period_start?: string | null;
  period_end?: string | null;
  paid_at?: string | null;
  created_at: string;
};

type SubscriptionOverview = {
  has_store: boolean;
  store_id?: string;
  store_name?: string;
  store_status?: string;
  state: "active" | "grace" | "expired" | "never";
  grace_days_total?: number;
  plan_name?: string;
  price?: number | null;
  interval_months?: number;
  starts_at?: string | null;
  ends_at?: string | null;
  grace_ends_at?: string | null;
  days_remaining?: number;
  grace_days_remaining?: number;
  billing_provider?: string | null;
  auto_renew?: boolean;
  cancel_at_period_end?: boolean;
  billing_status?: string | null;
  can_manage_portal?: boolean;
  quota?: {
    used: number;
    total_products: number;
    hidden_products: number;
    limit: number;
    variant_limit: number;
    free_limit: number;
  };
  payments: PaymentHistoryItem[];
};

type Offer = {
  can_subscribe: boolean;
  plan: {
    id: string;
    name: string;
    price: number;
    product_limit: number;
  } | null;
  subscription: { status: string; ends_at: string } | null;
};

const dateShort = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("es-419", {
        dateStyle: "medium",
        timeZone: "America/La_Paz",
      }).format(new Date(value))
    : "—";

const dateFull = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("es-419", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/La_Paz",
      }).format(new Date(value))
    : "—";

const paymentStatusMeta: Record<string, { label: string; tone: string }> = {
  paid: { label: "Pagado", tone: "success" },
  pending: { label: "Pendiente", tone: "pending" },
  initializing: { label: "En proceso", tone: "pending" },
  review: { label: "En revisión", tone: "pending" },
  refund_pending: { label: "Reembolso en revisión", tone: "pending" },
  refunded: { label: "Reembolsado", tone: "muted" },
  expired: { label: "Vencido", tone: "muted" },
  failed: { label: "No completado", tone: "muted" },
};

export function ProSubscription({
  planId,
  initialBilling = "monthly",
}: {
  planId?: string;
  initialBilling?: "monthly" | "annual";
} = {}) {
  const pathname = usePathname();
  const workspace = pathname.startsWith("/mi-tienda");
  const {
    offer: publicOffer,
    loading: plansLoading,
    error: plansError,
    refresh: refreshPlans,
  } = usePublicOffer();
  const { user, ready } = useShop();
  const [offer, setOffer] = useState<Offer | null>(null),
    [payment, setPayment] = useState<Payment | null>(null),
    [overview, setOverview] = useState<SubscriptionOverview | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [portalBusy, setPortalBusy] = useState(false),
    [checkingReturn, setCheckingReturn] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [billing, setBilling] = useState<"monthly" | "annual">(initialBilling),
    [salesPlan, setSalesPlan] = useState<PublicPlan | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentHistoryItem | null>(
      null,
    ),
    [refundPreview, setRefundPreview] = useState<RefundPreview | null>(null),
    [refundLoading, setRefundLoading] = useState(false),
    [refundSubmitting, setRefundSubmitting] = useState(false),
    [refundReason, setRefundReason] = useState(""),
    [refundError, setRefundError] = useState("");
  const [cancelModalOpen, setCancelModalOpen] = useState(false),
    [cancelBusy, setCancelBusy] = useState(false);
  const [pendingCheckoutPlanId, setPendingCheckoutPlanId] = useState<
    string | null
  >(null);
  const [proTermsAccepted, setProTermsAccepted] = useState(false);
  const generation = useRef(0);
  const returnHandled = useRef(false);

  const load = useCallback(async () => {
    const version = ++generation.current;
    setOffer(null);
    setPayment(null);
    setOverview(null);
    setError("");
    setLoading(true);
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const db = getSupabase()!;
      const [offerRes, paymentRes, overviewRes] = await Promise.all([
        db.rpc("get_my_pro_offer"),
        db.rpc("get_my_subscription_payment"),
        db.rpc("get_my_subscription_overview"),
      ]);
      if (offerRes.error || paymentRes.error)
        throw new Error("No se pudo cargar la membresía. Vuelve a intentar.");
      if (version === generation.current) {
        setOffer(offerRes.data);
        setPayment(paymentRes.data);
        setOverview(
          overviewRes.error
            ? null
            : (overviewRes.data as SubscriptionOverview | null),
        );
      }
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);

  // Verify checkout return (?checkout=return&payment_id=...&session_id=...)
  useEffect(() => {
    if (!user || returnHandled.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get("checkout");
    if (!checkoutState) return;

    const clearCheckoutParams = () => {
      const next = new URLSearchParams(window.location.search);
      next.delete("checkout");
      next.delete("payment_id");
      next.delete("session_id");
      const qs = next.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}`,
      );
    };

    if (checkoutState === "canceled") {
      returnHandled.current = true;
      clearCheckoutParams();
      setNotice(
        "El pago fue cancelado. Puedes intentarlo nuevamente o contactar con ventas si prefieres otro método de pago.",
      );
      return;
    }

    if (checkoutState === "return") {
      const paymentId = params.get("payment_id") || undefined;
      const sessionId = params.get("session_id") || undefined;
      if (!paymentId && !sessionId) {
        clearCheckoutParams();
        return;
      }

      let cancelled = false;
      setCheckingReturn(true);
      setNotice("Confirmando tu pago…");

      (async () => {
        try {
          for (let attempt = 0; attempt < 5; attempt++) {
            if (cancelled) return;
            const res = await checkSubscriptionPayment({
              paymentId,
              sessionId,
            });
            const status = String(res.payment?.status || "");
            if (status === "paid" || status === "review") {
              if (!cancelled) {
                returnHandled.current = true;
                clearCheckoutParams();
                setPayment(res.payment as Payment);
                setNotice(
                  status === "paid"
                    ? "¡Pago confirmado! Tu suscripción Véndame Pro ya está activa."
                    : "Pago recibido y registrado en revisión.",
                );
                await load();
              }
              return;
            }
            await new Promise((r) => setTimeout(r, 2000));
          }
          if (!cancelled) {
            returnHandled.current = true;
            clearCheckoutParams();
            setNotice(
              "Tu pago está siendo procesado. Si ya pagaste, actualiza en unos segundos para ver tu plan activo.",
            );
            await load();
          }
        } catch (e) {
          if (!cancelled) {
            returnHandled.current = true;
            clearCheckoutParams();
            setNotice("");
            setError((e as Error).message);
          }
        } finally {
          if (!cancelled) setCheckingReturn(false);
        }
      })();

      return () => {
        cancelled = true;
      };
    }
  }, [user, load]);

  const openCheckoutTermsModal = useCallback(
    (targetPlanId: string) => {
      if (busy || portalBusy || !user) return;
      setError("");
      setNotice("");
      setProTermsAccepted(false);
      setPendingCheckoutPlanId(targetPlanId);
    },
    [busy, portalBusy, user],
  );

  const handleCheckout = useCallback(
    async (targetPlanId: string) => {
      if (busy || !user) return;
      if (!proTermsAccepted) {
        setError(
          "Debes aceptar las condiciones de Véndame Pro y su política de reembolsos antes de continuar al pago.",
        );
        return;
      }
      setBusy(true);
      setError("");
      setNotice("");
      let redirecting = false;
      try {
        await recordLegalConsent({
          consentType: "pro_subscription",
          documents: ["pro", "vendedores", "privacidad"],
          legalVersion,
          storeId: overview?.store_id || undefined,
          channel: "web",
          metadata: { plan_id: targetPlanId, billing },
        });
        const countryCode =
          typeof user.user_metadata?.country_code === "string"
            ? user.user_metadata.country_code
            : null;
        const result = await startSubscriptionCheckout({
          planId: targetPlanId,
          billing,
          returnPath: pathname || "/mi-tienda/suscripcion",
          countryCode,
        });
        if (result.checkout.kind === "redirect" && result.checkout.url) {
          redirecting = true;
          window.location.assign(result.checkout.url);
          return;
        }
        setPayment(result.payment as Payment);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        if (!redirecting) {
          setBusy(false);
          setPendingCheckoutPlanId(null);
          setProTermsAccepted(false);
        }
      }
    },
    [busy, user, billing, pathname, proTermsAccepted, overview?.store_id],
  );

  const handleOpenPortal = useCallback(async () => {
    if (portalBusy || !user) return;
    setPortalBusy(true);
    setError("");
    try {
      const url = await openBillingPortal(
        pathname || "/mi-tienda/suscripcion",
      );
      window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
      setPortalBusy(false);
    }
  }, [portalBusy, user, pathname]);

  const handleToggleAutoRenew = useCallback(
    async (cancelAtPeriodEnd: boolean) => {
      if (cancelBusy || !user) return;
      setCancelBusy(true);
      setError("");
      try {
        const res = await setSubscriptionCancelAtPeriodEnd(cancelAtPeriodEnd);
        setCancelModalOpen(false);
        setNotice(
          cancelAtPeriodEnd
            ? `Renovación automática cancelada. Conservarás todos los beneficios de Véndame Pro hasta el ${dateShort(res.ends_at || overview?.ends_at)}.`
            : "Renovación automática reactivada. Tu suscripción se renovará automáticamente al vencer el periodo.",
        );
        await load();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setCancelBusy(false);
      }
    },
    [cancelBusy, user, overview?.ends_at, load],
  );

  const openRefundModal = useCallback(async (item: PaymentHistoryItem) => {
    setRefundTarget(item);
    setRefundPreview(null);
    setRefundReason("");
    setRefundError("");
    setRefundLoading(true);
    try {
      const preview = await previewSubscriptionRefund(item.id);
      setRefundPreview(preview);
    } catch (e) {
      setRefundError((e as Error).message);
    } finally {
      setRefundLoading(false);
    }
  }, []);

  const closeRefundModal = useCallback(() => {
    if (refundSubmitting) return;
    setRefundTarget(null);
    setRefundPreview(null);
    setRefundReason("");
    setRefundError("");
  }, [refundSubmitting]);

  const handleConfirmRefund = useCallback(async () => {
    if (!refundTarget || refundSubmitting) return;
    setRefundSubmitting(true);
    setRefundError("");
    try {
      const res = await requestSubscriptionRefund(
        refundTarget.id,
        refundReason.trim(),
      );
      setRefundTarget(null);
      setRefundPreview(null);
      setRefundReason("");
      if (res.mode === "manual_review") {
        setNotice(
          res.message ||
            "Tu solicitud de reembolso fue enviada a revisión administrativa.",
        );
      } else {
        const refundedAmt = Number(res.refund?.refund_amount ?? 0);
        const hiddenCount = Number(res.refund?.products_hidden ?? 0);
        setNotice(
          `Reembolso procesado por ${money(refundedAmt, refundTarget.currency)}. Tu suscripción Pro fue cancelada de inmediato${hiddenCount > 0 ? ` y ${hiddenCount} producto(s) excedente(s) pasaron a oculto.` : "."}`,
        );
      }
      await load();
    } catch (e) {
      setRefundError((e as Error).message);
    } finally {
      setRefundSubmitting(false);
    }
  }, [refundTarget, refundSubmitting, refundReason, load]);

  const selectedPlan = planId
    ? publicOffer?.plans.find((plan) => plan.id === planId && plan.can_checkout)
    : null;
  const effectivePlan = planId ? selectedPlan : offer?.plan;
  const regionalPlan = publicOffer?.plans.find(
    (plan) => plan.id === effectivePlan?.id,
  );

  const subState = overview?.state || "never";
  const hasProHistory =
    subState === "active" || subState === "grace" || subState === "expired";

  const availablePlans: PublicPlan[] = publicOffer?.plans?.length
    ? planId
      ? publicOffer.plans.filter((p) => p.id === planId)
      : publicOffer.plans
    : [];

  return (
    <div className="container page-shell">
      {!ready || loading || (user && plansLoading) ? (
        <p role="status">Cargando información de tu suscripción…</p>
      ) : !user ? (
        <section className="empty-state" data-empty-kind="generic">
          <h2>Ingresa para gestionar tu suscripción</h2>
          <Link
            className="button primary"
            href={`/cuenta?next=${encodeURIComponent(`/pro/suscripcion${planId ? `?plan=${planId}` : ""}`)}`}
          >
            Ingresar
          </Link>
        </section>
      ) : (
        <div className="sub-dashboard-stack">
          {notice && (
            <div className="form-status" role="status">
              {notice}
            </div>
          )}
          {error && (
            <div className="form-status form-error" role="alert">
              {error}
              <button
                className="text-link"
                disabled={loading}
                onClick={() => void load()}
              >
                Volver a cargar
              </button>
            </div>
          )}
          {plansError && (
            <p role="alert">
              No pudimos consultar los planes vigentes.{" "}
              <button className="text-link" onClick={refreshPlans}>
                Volver a consultar planes
              </button>
            </p>
          )}

          {hasProHistory && overview && (
            <>
              <section
                className={`content-card sub-status-hero is-${subState}`}
              >
                <div className="sub-status-hero-top">
                  <div>
                    <span className={`sub-status-badge is-${subState}`}>
                      {subState === "active" ? (
                        <>
                          <Crown size={14} aria-hidden="true" />
                          Suscripción Pro activa
                        </>
                      ) : subState === "grace" ? (
                        <>
                          <TriangleAlert size={14} aria-hidden="true" />
                          Periodo de gracia · {
                            overview.grace_days_remaining
                          }{" "}
                          {overview.grace_days_remaining === 1 ? "día" : "días"}{" "}
                          para renovar
                        </>
                      ) : (
                        <>
                          <CalendarClock size={14} aria-hidden="true" />
                          Suscripción Pro vencida
                        </>
                      )}
                    </span>
                    <h1>
                      {subState === "expired"
                        ? "Tu tienda volvió al Plan Gratis"
                        : overview.plan_name || "Véndame Pro"}
                    </h1>
                    <p className="sub-status-copy">
                      {subState === "active" && overview.cancel_at_period_end
                        ? `Cancelaste la renovación automática. Conservarás todos tus beneficios de Véndame Pro hasta el ${dateShort(overview.ends_at)}; después de esa fecha no se realizarán más cobros.`
                        : subState === "active"
                          ? `Tu plan está vigente hasta el ${dateShort(overview.ends_at)}. Al vencer, contarás con un margen de 10 días para renovar antes de perder tu personalización o productos extra.`
                          : subState === "grace"
                            ? `Tu periodo venció el ${dateShort(overview.ends_at)}, pero conservas todos tus beneficios Pro hasta el ${dateShort(overview.grace_ends_at)}. Si no renuevas antes de esa fecha, se ocultarán los productos más antiguos y quedarán visibles los ${overview.quota?.free_limit ?? 6} más recientes.`
                            : `Tu plan venció el ${dateShort(overview.ends_at)} y el margen de 10 días finalizó el ${dateShort(overview.grace_ends_at)}. Tus productos antiguos se ocultaron de forma segura y siguen visibles los ${overview.quota?.free_limit ?? 6} más recientes. Al reactivar Pro recuperas tu personalización y capacidad completa.`}
                    </p>
                  </div>
                  <div className="sub-status-actions">
                    {overview.can_manage_portal && (
                      <button
                        type="button"
                        className="button primary"
                        disabled={portalBusy || loading}
                        onClick={() => void handleOpenPortal()}
                      >
                        <CreditCard size={15} aria-hidden="true" />
                        {portalBusy
                          ? "Abriendo portal…"
                          : "Gestionar suscripción"}
                        <ExternalLink size={14} aria-hidden="true" />
                      </button>
                    )}
                    {subState === "active" &&
                      overview.auto_renew &&
                      !overview.cancel_at_period_end && (
                        <button
                          type="button"
                          className="button outlined"
                          disabled={cancelBusy || loading}
                          onClick={() => setCancelModalOpen(true)}
                        >
                          Cancelar suscripción
                        </button>
                      )}
                    {subState === "active" && overview.cancel_at_period_end && (
                      <button
                        type="button"
                        className="button outlined"
                        disabled={cancelBusy || loading}
                        onClick={() => void handleToggleAutoRenew(false)}
                      >
                        {cancelBusy
                          ? "Reactivando…"
                          : "Reactivar renovación"}
                      </button>
                    )}
                    <Link
                      href={workspace ? "/mi-tienda/pro" : "/pro/herramientas"}
                      className="button outlined"
                    >
                      <Crown size={16} aria-hidden="true" />
                      Herramientas Pro
                    </Link>
                    <button
                      type="button"
                      className="button outlined"
                      disabled={loading || checkingReturn}
                      onClick={() => void load()}
                      aria-label="Actualizar estado de suscripción"
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      Actualizar
                    </button>
                  </div>
                </div>

                <div className="sub-kpi-grid">
                  <div className="sub-kpi-card">
                    <span className="sub-kpi-label">
                      <Crown size={15} aria-hidden="true" />
                      Plan actual
                    </span>
                    <strong>
                      {subState === "expired"
                        ? "Plan Gratis"
                        : overview.plan_name || "Véndame Pro"}
                    </strong>
                    <small>
                      {overview.price
                        ? `${money(overview.price, overview.billing_provider === "mesadepagos" ? "BOB" : "USD")} / ${overview.interval_months === 1 ? "mes" : `${overview.interval_months} meses`}`
                        : "Sin costo mensual"}
                    </small>
                  </div>

                  <div className="sub-kpi-card">
                    <span className="sub-kpi-label">
                      <CalendarClock size={15} aria-hidden="true" />
                      {subState === "grace"
                        ? "Margen de renovación"
                        : "Tiempo restante"}
                    </span>
                    <strong>
                      {subState === "active"
                        ? `${overview.days_remaining ?? 0} ${overview.days_remaining === 1 ? "día" : "días"}`
                        : subState === "grace"
                          ? `${overview.grace_days_remaining ?? 0} ${overview.grace_days_remaining === 1 ? "día" : "días"}`
                          : "Finalizado"}
                    </strong>
                    <small>
                      {subState === "active"
                        ? `Vence: ${dateShort(overview.ends_at)}`
                        : subState === "grace"
                          ? `Límite gracia: ${dateShort(overview.grace_ends_at)}`
                          : `Venció: ${dateShort(overview.ends_at)}`}
                    </small>
                  </div>

                  <div className="sub-kpi-card">
                    <span className="sub-kpi-label">
                      <Package size={15} aria-hidden="true" />
                      Capacidad de catálogo
                    </span>
                    <strong>
                      {overview.quota?.used ?? 0} / {overview.quota?.limit ?? 6}{" "}
                      visibles
                    </strong>
                    <small>
                      Hasta {overview.quota?.variant_limit ?? 2} variantes por
                      producto
                      {(overview.quota?.hidden_products ?? 0) > 0
                        ? ` · ${overview.quota?.hidden_products} ocultos`
                        : ""}
                    </small>
                  </div>
                </div>
              </section>
            </>
          )}

          {effectivePlan ? (
            <>
              {!hasProHistory ? (
                <section className="sub-pro-upgrade">
                  <div className="sub-pro-upgrade-head">
                    <span className="sub-status-badge is-active">
                      <Crown size={14} aria-hidden="true" />
                      Planes Véndame Pro
                    </span>
                    <h1>Elige el plan ideal para tu tienda</h1>
                    <p className="sub-pro-upgrade-sub">
                      Activa <strong>Véndame Pro</strong> al instante con pago
                      en línea seguro en <strong>USD</strong> y renovación
                      automática. Si prefieres otro método de pago en tu país,
                      nuestro equipo de ventas puede ayudarte.
                    </p>
                    <div className="sub-controls-bar">
                      {regionalPlan?.annual_enabled &&
                        regionalPlan.interval_months === 1 && (
                          <div
                            className="billing-cycle-toggle"
                            role="group"
                            aria-label="Frecuencia de pago"
                          >
                            <button
                              type="button"
                              className={
                                billing === "monthly" ? "is-active" : ""
                              }
                              onClick={() => setBilling("monthly")}
                            >
                              Mensual
                            </button>
                            <button
                              type="button"
                              className={
                                billing === "annual" ? "is-active" : ""
                              }
                              onClick={() => setBilling("annual")}
                            >
                              Anual · Ahorra 1 mes
                            </button>
                          </div>
                        )}
                    </div>
                  </div>

                  {!offer?.can_subscribe && (
                    <p style={{ textAlign: "center", margin: 0 }}>
                      Necesitas una tienda habilitada para suscribirte.{" "}
                      <Link href="/mi-tienda" className="text-link">
                        Ir a mi tienda
                      </Link>
                    </p>
                  )}

                  {payment?.status === "review" && (
                    <p
                      role="status"
                      className="form-status"
                      style={{ textAlign: "center", margin: 0 }}
                    >
                      Pago de prueba recibido (sandbox). No activa membresía
                      real en producción.
                    </p>
                  )}

                  <div className="sub-plans-grid">
                    {(availablePlans.length > 0
                      ? availablePlans
                      : [
                          {
                            id: effectivePlan.id,
                            name: effectivePlan.name,
                            description: "",
                            price: effectivePlan.price,
                            base_price: null,
                            currency: "BOB",
                            discount_type: "none",
                            discount_value: 0,
                            interval_months: 1,
                            product_limit: effectivePlan.product_limit,
                            variant_limit: 4,
                            image_limit: 5,
                            promo_label: null,
                            promo_duration_months: null,
                            international_price: null,
                            international_base_price: null,
                            annual_enabled: false,
                            annual_price: null,
                            annual_base_price: null,
                            annual_international_price: null,
                            annual_international_base_price: null,
                            can_checkout: true,
                          } satisfies PublicPlan,
                        ]
                    ).map((planItem) => {
                      const planIsAnnual =
                        billing === "annual" &&
                        planItem.annual_enabled &&
                        planItem.annual_international_price !== null;
                      const itemPrice = planIsAnnual
                        ? planItem.annual_international_price
                        : planItem.international_price;
                      const itemBase = planIsAnnual
                        ? planItem.annual_international_base_price
                        : planItem.international_base_price;

                      return (
                        <article
                          key={planItem.id}
                          className="sub-plan-card is-featured"
                        >
                          <div className="sub-plan-card-head">
                            {(planItem.promo_label || planIsAnnual) && (
                              <div className="pro-promo-badges">
                                {planItem.promo_label && (
                                  <span className="pro-promo-badge">
                                    {planItem.promo_label}
                                    {!planIsAnnual &&
                                    planItem.promo_duration_months
                                      ? ` · por ${planItem.promo_duration_months} meses`
                                      : ""}
                                  </span>
                                )}
                                {planIsAnnual && (
                                  <span className="pro-annual-save-badge">
                                    Ahorras 1 mes
                                  </span>
                                )}
                              </div>
                            )}

                            <h2>{planItem.name}</h2>
                            {planItem.description && (
                              <p className="field-hint" style={{ margin: 0 }}>
                                {planItem.description}
                              </p>
                            )}

                            <div
                              className="sub-pro-price-value"
                              style={{ marginTop: 6 }}
                            >
                              {itemBase !== null &&
                                itemPrice !== null &&
                                itemBase > itemPrice && (
                                  <s className="pro-price-strike">
                                    {money(itemBase, "USD")}
                                  </s>
                                )}
                              <strong>
                                {itemPrice !== null
                                  ? money(itemPrice, "USD")
                                  : "Consultar"}
                              </strong>
                              <span>
                                {itemPrice !== null
                                  ? planIsAnnual
                                    ? "/ año (12 meses)"
                                    : planItem.interval_months === 1
                                      ? "/ mes"
                                      : `/ ${planItem.interval_months} meses`
                                  : "con ventas"}
                              </span>
                            </div>

                            <ul className="sub-pro-features">
                              <li>
                                <CheckCircle2 size={16} aria-hidden="true" />
                                <span>
                                  Hasta{" "}
                                  <strong>
                                    {planItem.product_limit} productos
                                  </strong>{" "}
                                  activos, {planItem.variant_limit} variantes y{" "}
                                  {planItem.image_limit} imágenes por producto
                                </span>
                              </li>
                              <li>
                                <CheckCircle2 size={16} aria-hidden="true" />
                                <span>
                                  Logo, banner, colores e identidad comercial
                                </span>
                              </li>
                              <li>
                                <CheckCircle2 size={16} aria-hidden="true" />
                                <span>Ubicaciones y puntos de recojo</span>
                              </li>
                              <li>
                                <CheckCircle2 size={16} aria-hidden="true" />
                                <span>
                                  Analítica de ventas y soporte prioritario
                                </span>
                              </li>
                            </ul>
                          </div>

                          <div style={{ display: "grid", gap: 10 }}>
                            {planItem.can_checkout && itemPrice !== null ? (
                              <button
                                type="button"
                                className="button primary"
                                style={{ width: "100%" }}
                                disabled={
                                  busy ||
                                  !offer?.can_subscribe ||
                                  plansLoading ||
                                  plansError
                                }
                                onClick={() =>
                                  openCheckoutTermsModal(planItem.id)
                                }
                              >
                                <CreditCard size={16} aria-hidden="true" />
                                {busy
                                  ? "Redirigiendo al pago…"
                                  : planIsAnnual
                                    ? "Suscribirse al plan anual (USD)"
                                    : "Suscribirse a Pro (USD)"}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="button outlined"
                              style={{ width: "100%" }}
                              onClick={() => setSalesPlan(planItem)}
                            >
                              <MessageCircle size={15} aria-hidden="true" />
                              ¿Tienes otro método de pago? Contacta con ventas
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  <div style={{ textAlign: "center" }}>
                    <Link
                      href={workspace ? "/mi-tienda/pro" : "/pro/herramientas"}
                      className="text-link"
                    >
                      Explorar herramientas Pro →
                    </Link>
                  </div>
                </section>
              ) : !(
                  subState === "active" &&
                  overview?.auto_renew &&
                  !overview.cancel_at_period_end
                ) ? (
                <section className="content-card form-stack sub-renewal-card">
                  <div className="sub-renewal-head">
                    <div>
                      <h2>
                        {subState === "active"
                          ? "Renovar o extender tu suscripción"
                          : subState === "grace"
                            ? "Renueva ahora para no perder tus beneficios"
                            : subState === "expired"
                              ? `Reactivar ${effectivePlan.name}`
                              : effectivePlan.name}
                      </h2>
                      <p className="field-hint">
                        {billing === "annual" && regionalPlan?.annual_enabled
                          ? "Plan anual: pagas 11 meses al precio vigente y recibes 12 meses completos con renovación automática."
                          : overview?.auto_renew && !overview.cancel_at_period_end
                            ? "Tu suscripción tiene renovación automática activa. Puedes cambiar tu tarjeta o cancelar desde el portal de gestión."
                            : "Pago seguro en línea en USD con activación automática al confirmarse."}
                      </p>
                    </div>
                    <div className="sub-renewal-pricing">
                      {regionalPlan?.annual_enabled &&
                        regionalPlan.interval_months === 1 && (
                          <div
                            className="billing-cycle-toggle"
                            role="group"
                            aria-label="Frecuencia de pago"
                          >
                            <button
                              type="button"
                              className={
                                billing === "monthly" ? "is-active" : ""
                              }
                              onClick={() => setBilling("monthly")}
                            >
                              Mensual
                            </button>
                            <button
                              type="button"
                              className={
                                billing === "annual" ? "is-active" : ""
                              }
                              onClick={() => setBilling("annual")}
                            >
                              Anual · Ahorra 1 mes
                            </button>
                          </div>
                        )}
                      {regionalPlan ? (
                        <ProPlanPrices
                          plan={{ ...regionalPlan, price: effectivePlan.price }}
                          billing={billing}
                        />
                      ) : (
                        <p className="sub-renewal-price">
                          {money(effectivePlan.price, "USD")}{" "}
                          <small>/ mes</small>
                        </p>
                      )}
                    </div>
                  </div>

                  {!offer?.can_subscribe && (
                    <p>
                      Necesitas una tienda habilitada.{" "}
                      <Link href="/mi-tienda" className="text-link">
                        Ir a mi tienda
                      </Link>
                    </p>
                  )}

                  {payment?.status === "paid" && !hasProHistory && (
                    <div className="sub-paid-notice" role="status">
                      <CheckCircle2 size={18} aria-hidden="true" />
                      <div>
                        <strong>Pago confirmado · Pro activo</strong>
                        <span>
                          Comprobante: {payment.voucher_id} · Periodo:{" "}
                          {dateShort(payment.period_start)} a{" "}
                          {dateShort(payment.period_end)}
                        </span>
                      </div>
                    </div>
                  )}

                  {payment?.status === "review" ? (
                    <p role="status" className="form-status">
                      Solicitud recibida. Consulta aquí el estado de tu
                      membresía.
                    </p>
                  ) : (
                    <div className="sub-renewal-footer">
                      {payment &&
                        ["expired", "failed"].includes(payment.status) && (
                          <p className="field-hint">
                            El intento de pago anterior venció o no pudo
                            completarse. Puedes iniciar uno nuevo cuando gustes.
                          </p>
                        )}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                        <button
                          type="button"
                          className={
                            subState === "active"
                              ? "button outlined"
                              : "button primary"
                          }
                          disabled={
                            busy ||
                            !offer?.can_subscribe ||
                            plansLoading ||
                            plansError
                          }
                          onClick={() =>
                            openCheckoutTermsModal(effectivePlan.id)
                          }
                        >
                          <CreditCard size={16} aria-hidden="true" />
                          {busy
                            ? "Redirigiendo al pago…"
                            : billing === "annual" &&
                                regionalPlan?.annual_enabled
                              ? "Suscribirse al plan anual (USD)"
                              : subState === "active"
                                ? "Contratar / renovar en línea (USD)"
                                : subState === "grace"
                                  ? "Renovar ahora (USD)"
                                  : subState === "expired"
                                    ? "Reactivar Pro (USD)"
                                    : "Suscribirse a Pro (USD)"}
                        </button>
                        {regionalPlan && (
                          <button
                            type="button"
                            className="button outlined"
                            onClick={() => setSalesPlan(regionalPlan)}
                          >
                            <MessageCircle size={15} aria-hidden="true" />
                            ¿Tienes otro método de pago? Contacta con ventas
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              ) : null}

              <Dialog
                open={Boolean(pendingCheckoutPlanId) || busy || portalBusy}
                onClose={() => {
                  if (!busy && !portalBusy) {
                    setPendingCheckoutPlanId(null);
                    setProTermsAccepted(false);
                  }
                }}
                dismissible={!busy && !portalBusy}
                busy={busy || portalBusy}
                title={
                  portalBusy
                    ? "Abriendo portal de suscripción"
                    : busy
                      ? "Preparando tu pago seguro"
                      : "Confirma las condiciones de Véndame Pro"
                }
                style={{ maxWidth: busy || portalBusy ? 420 : 520 }}
              >
                {busy || portalBusy ? (
                  <div
                    className="form-stack"
                    style={{
                      marginTop: 0,
                      textAlign: "center",
                      padding: "12px 8px",
                      alignItems: "center",
                    }}
                  >
                    <Loader2
                      size={36}
                      aria-hidden="true"
                      style={{
                        color: "var(--primary, #5E17EB)",
                        animation: "spin 1s linear infinite",
                      }}
                    />
                    <strong>
                      {portalBusy
                        ? "Conectando con el portal de gestión…"
                        : "Redirigiendo a la pasarela de pago…"}
                    </strong>
                    <p className="field-hint" style={{ margin: 0 }}>
                      Espera un momento, por favor no cierres ni recargues esta
                      ventana.
                    </p>
                  </div>
                ) : (
                  <form
                    className="form-stack"
                    style={{ marginTop: 0 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (pendingCheckoutPlanId && proTermsAccepted) {
                        void handleCheckout(pendingCheckoutPlanId);
                      }
                    }}
                  >
                    <p style={{ margin: 0, fontSize: "0.94rem", lineHeight: 1.5 }}>
                      Antes de continuar a <strong>Stripe</strong>, revisa los
                      puntos clave de tu suscripción{" "}
                      <strong>
                        {billing === "annual" ? "anual (12 meses)" : "mensual"}
                      </strong>
                      :
                    </p>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        display: "grid",
                        gap: 6,
                        fontSize: "0.88rem",
                        lineHeight: 1.45,
                      }}
                    >
                      <li>
                        <strong>Cobro en USD y renovación automática:</strong>{" "}
                        se renueva al final de cada periodo hasta que canceles
                        desde tu panel o el portal de gestión.
                      </li>
                      <li>
                        <strong>Procesamiento con Stripe:</strong> Vendame no
                        almacena tu tarjeta. En países cubiertos por Stripe
                        Managed Payments, Stripe actúa como Merchant of Record
                        (MoR) para impuestos y facturación.
                      </li>
                      <li>
                        <strong>Margen de 10 días:</strong> al vencer sin
                        renovación tienes 10 días de gracia; después tu tienda
                        vuelve al Plan Gratis ocultando de forma segura los
                        productos excedentes sin eliminarlos.
                      </li>
                      <li>
                        <strong>Política de reembolsos:</strong> 90% dentro de
                        los primeros 7 días (10% comisión operativa); tras 7
                        días, prorrateo por días usados más 10% de comisión.
                      </li>
                    </ul>
                    <label
                      className="check-label"
                      style={{ fontSize: "0.88rem", lineHeight: 1.45 }}
                    >
                      <input
                        type="checkbox"
                        checked={proTermsAccepted}
                        onChange={(e) => setProTermsAccepted(e.target.checked)}
                        required
                      />
                      <span>
                        He leído y acepto las{" "}
                        <Link
                          href="/legal/pro"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-link"
                        >
                          condiciones de Véndame Pro y reembolsos
                        </Link>
                        , los{" "}
                        <Link
                          href="/legal/vendedores"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-link"
                        >
                          términos para vendedores
                        </Link>{" "}
                        y la{" "}
                        <Link
                          href="/legal/privacidad"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-link"
                        >
                          política de privacidad
                        </Link>
                        .
                      </span>
                    </label>
                    <div
                      className="action-row"
                      style={{ justifyContent: "flex-end", gap: 10 }}
                    >
                      <button
                        type="button"
                        className="button outlined"
                        onClick={() => {
                          setPendingCheckoutPlanId(null);
                          setProTermsAccepted(false);
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="button primary"
                        disabled={!proTermsAccepted}
                      >
                        <CreditCard size={15} aria-hidden="true" />
                        Aceptar y continuar al pago
                      </button>
                    </div>
                  </form>
                )}
              </Dialog>

              {salesPlan && (
                <Dialog
                  open={!!salesPlan}
                  onClose={() => setSalesPlan(null)}
                  title="Contactar con ventas"
                  style={{ maxWidth: 520 }}
                >
                  <ProSalesContact
                    plan={salesPlan}
                    onClose={() => setSalesPlan(null)}
                  />
                </Dialog>
              )}
            </>
          ) : (
            !error && <p>El plan Pro mensual no está disponible.</p>
          )}

          {hasProHistory && overview && (
            <section className="content-card sub-history-card">
              <div className="sub-history-head">
                <div>
                  <h2>
                    <Receipt size={19} aria-hidden="true" />
                    Historial de pagos
                  </h2>
                  <p className="field-hint">
                    Registro de tus renovaciones y pagos de suscripción.
                  </p>
                </div>
                <span className="sub-grace-pill">
                  <ShieldCheck size={14} aria-hidden="true" />
                  10 días de margen al vencer
                </span>
              </div>

              {overview.payments?.length ? (
                <div className="sub-payments-list">
                  {overview.payments.map((item) => {
                    const meta = paymentStatusMeta[item.status] || {
                      label: item.status,
                      tone: "muted",
                    };
                    return (
                      <article className="sub-payment-row" key={item.id}>
                        <div className="sub-payment-main">
                          <strong>{item.plan_name}</strong>
                          <small>
                            {item.period_start && item.period_end
                              ? `Periodo: ${dateShort(item.period_start)} – ${dateShort(item.period_end)}`
                              : `Generado: ${dateFull(item.created_at)}`}
                            {item.voucher_id
                              ? ` · Comprobante: ${item.voucher_id}`
                              : ""}
                            {item.refunded_amount
                              ? ` · Reembolsado: ${money(item.refunded_amount, item.currency)}`
                              : ""}
                          </small>
                          {(item.invoice_pdf_url ||
                            item.receipt_url ||
                            item.can_refund) && (
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 12,
                                marginTop: 6,
                                fontSize: "0.85rem",
                              }}
                            >
                              {item.invoice_pdf_url && (
                                <a
                                  href={item.invoice_pdf_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-link"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                  }}
                                >
                                  <FileText size={14} aria-hidden="true" />
                                  Factura PDF
                                </a>
                              )}
                              {item.receipt_url && (
                                <a
                                  href={item.receipt_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-link"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                  }}
                                >
                                  <ExternalLink size={14} aria-hidden="true" />
                                  Ver recibo
                                </a>
                              )}
                              {item.can_refund && (
                                <button
                                  type="button"
                                  className="text-link"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                  }}
                                  onClick={() => void openRefundModal(item)}
                                >
                                  <RotateCcw size={14} aria-hidden="true" />
                                  Solicitar reembolso
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="sub-payment-right">
                          <strong>{money(item.amount, item.currency)}</strong>
                          <span className={`chat-status ${meta.tone}`}>
                            {meta.label}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="field-hint">
                  Todavía no hay pagos registrados (tu membresía actual fue
                  asignada directamente).
                </p>
              )}
            </section>
          )}

          {cancelModalOpen && overview && (
            <Dialog
              open={cancelModalOpen}
              onClose={() => {
                if (!cancelBusy) setCancelModalOpen(false);
              }}
              title="Cancelar suscripción"
              style={{ maxWidth: 460 }}
            >
              <div className="form-stack" style={{ marginTop: 0 }}>
                <p style={{ margin: 0 }}>
                  Si cancelas tu suscripción,{" "}
                  <strong>no se realizará ningún cobro en el siguiente periodo</strong>.
                </p>
                <div className="form-status" style={{ fontSize: "0.9rem" }}>
                  Conservarás todos tus beneficios de{" "}
                  <strong>Véndame Pro</strong> hasta el{" "}
                  <strong>{dateShort(overview.ends_at)}</strong>. Puedes
                  reactivar la renovación automática en cualquier momento antes
                  de esa fecha.
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: 10,
                  }}
                >
                  <button
                    type="button"
                    className="button outlined"
                    disabled={cancelBusy}
                    onClick={() => setCancelModalOpen(false)}
                  >
                    Mantener Pro
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={cancelBusy}
                    onClick={() => void handleToggleAutoRenew(true)}
                  >
                    {cancelBusy
                      ? "Cancelando…"
                      : "Sí, cancelar renovación"}
                  </button>
                </div>
              </div>
            </Dialog>
          )}

          {refundTarget && (
            <Dialog
              open={!!refundTarget}
              onClose={closeRefundModal}
              title="Solicitar reembolso"
              style={{ maxWidth: 480 }}
            >
              <div className="form-stack" style={{ marginTop: 0 }}>
                {refundLoading ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "12px 0",
                    }}
                  >
                    <Loader2
                      size={20}
                      aria-hidden="true"
                      style={{ animation: "spin 1s linear infinite" }}
                    />
                    <span>Calculando monto de reembolso…</span>
                  </div>
                ) : refundError ? (
                  <p className="form-status form-error" role="alert">
                    {refundError}
                  </p>
                ) : refundPreview && !refundPreview.eligible ? (
                  <p className="form-status form-error" role="alert">
                    {refundPreview.ineligible_reason ||
                      "Este pago no es elegible para reembolso."}
                  </p>
                ) : refundPreview ? (
                  <>
                    <div
                      style={{
                        display: "grid",
                        gap: 6,
                        padding: 12,
                        borderRadius: 10,
                        background: "var(--surface-subtle, #f6f4fb)",
                        fontSize: "0.92rem",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>Monto pagado</span>
                        <strong>
                          {money(
                            refundPreview.original_amount ?? 0,
                            refundPreview.currency || "USD",
                          )}
                        </strong>
                      </div>
                      {(refundPreview.usage_deduction ?? 0) > 0 && (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                          }}
                        >
                          <span>
                            Días utilizados ({refundPreview.days_elapsed} de{" "}
                            {refundPreview.total_period_days} días)
                          </span>
                          <span>
                            -
                            {money(
                              refundPreview.usage_deduction ?? 0,
                              refundPreview.currency || "USD",
                            )}
                          </span>
                        </div>
                      )}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>
                          Comisión de gestión ({refundPreview.fee_percent ?? 10}
                          %)
                        </span>
                        <span>
                          -
                          {money(
                            refundPreview.fee_amount ?? 0,
                            refundPreview.currency || "USD",
                          )}
                        </span>
                      </div>
                      <hr
                        style={{
                          border: 0,
                          borderTop: "1px solid var(--border, #e5e0f0)",
                          margin: "4px 0",
                        }}
                      />
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: "1rem",
                        }}
                      >
                        <strong>Total a reembolsar</strong>
                        <strong>
                          {money(
                            refundPreview.refund_amount ?? 0,
                            refundPreview.currency || "USD",
                          )}
                        </strong>
                      </div>
                    </div>

                    <div
                      className="form-status"
                      style={{
                        display: "grid",
                        gap: 6,
                        fontSize: "0.88rem",
                      }}
                    >
                      <strong>Consecuencias inmediatas del reembolso:</strong>
                      <span>
                        • Tu suscripción <strong>Véndame Pro</strong> se cancela
                        de inmediato y vuelves al Plan Gratis.
                      </span>
                      {(refundPreview.products_to_hide ?? 0) > 0 ? (
                        <span>
                          • Tienes{" "}
                          <strong>
                            {refundPreview.visible_products} productos visibles
                          </strong>
                          . Se conservarán visibles los{" "}
                          <strong>
                            {refundPreview.free_product_limit} más recientes
                          </strong>{" "}
                          y los{" "}
                          <strong>
                            {refundPreview.products_to_hide} restantes pasarán a
                            oculto
                          </strong>{" "}
                          automáticamente.
                        </span>
                      ) : (
                        <span>
                          • Tu catálogo actual está dentro del límite del Plan
                          Gratis ({refundPreview.free_product_limit ?? 6}{" "}
                          productos).
                        </span>
                      )}
                    </div>

                    {refundPreview.requires_admin_review && (
                      <p
                        className="field-hint"
                        style={{
                          margin: 0,
                          color: "var(--warning-text, #92400e)",
                        }}
                      >
                        <strong>Revisión administrativa:</strong>{" "}
                        {refundPreview.frequent_refund_reason ||
                          "Tu cuenta registra reembolsos recientes."}{" "}
                        Esta solicitud quedará pendiente de aprobación manual
                        por el equipo de Véndame.
                      </p>
                    )}

                    <label className="field">
                      <span>Motivo del reembolso (opcional)</span>
                      <textarea
                        rows={3}
                        maxLength={1000}
                        placeholder="Cuéntanos brevemente por qué solicitas el reembolso…"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        disabled={refundSubmitting}
                      />
                    </label>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "flex-end",
                        gap: 10,
                      }}
                    >
                      <button
                        type="button"
                        className="button outlined"
                        onClick={closeRefundModal}
                        disabled={refundSubmitting}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => void handleConfirmRefund()}
                        disabled={refundSubmitting}
                      >
                        {refundSubmitting
                          ? "Procesando…"
                          : refundPreview.requires_admin_review
                            ? "Enviar a revisión"
                            : "Confirmar reembolso"}
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            </Dialog>
          )}
        </div>
      )}
    </div>
  );
}
