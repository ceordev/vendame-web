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
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { useShop } from "./providers";
import { money } from "@/lib/types";
import { usePublicOffer } from "./public-offer-provider";
import { ProPlanPrices, ProWorkspaceHero } from "./pro-workspace-hero";

type Payment = {
  id: string;
  status: string;
  environment: string;
  amount: number;
  qr_image?: string;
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
    ? new Intl.DateTimeFormat("es-BO", {
        dateStyle: "medium",
        timeZone: "America/La_Paz",
      }).format(new Date(value))
    : "—";

const dateFull = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("es-BO", {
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
  const workspace = usePathname().startsWith("/mi-tienda");
  const {
    offer: publicOffer,
    loading: plansLoading,
    error: plansError,
    refresh: refreshPlans,
    market,
    setMarket,
  } = usePublicOffer();
  const { user, ready } = useShop();
  const international = market === "international";
  const [offer, setOffer] = useState<Offer | null>(null),
    [payment, setPayment] = useState<Payment | null>(null),
    [overview, setOverview] = useState<SubscriptionOverview | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [billing, setBilling] = useState<"monthly" | "annual">(initialBilling);
  const lock = useRef(false),
    generation = useRef(0);

  const load = useCallback(async () => {
    const version = ++generation.current;
    setOffer(null);
    setPayment(null);
    setOverview(null);
    setError("");
    setLoading(true);
    setBusy(false);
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

  const call = useCallback(
    async (action: string, body: Record<string, string>) => {
      if (lock.current || !user || (action === "create" && international))
        return;
      lock.current = true;
      setBusy(true);
      setError("");
      const version = generation.current;
      try {
        const { data, error } = await getSupabase()!.functions.invoke(
          "bnb-subscription",
          { body: { action, ...body } },
        );
        if (error) {
          let message =
            "No se pudo consultar BNB. Vuelve a verificar el estado antes de generar otro QR.";
          try {
            const detail = await error.context?.json();
            if (detail?.error) message = detail.error;
          } catch {}
          throw new Error(message);
        }
        if (!data?.payment) throw new Error("El servicio no devolvió el pago.");
        if (version !== generation.current) return;
        setPayment(data.payment);
        if (data.payment.status === "paid") {
          const [offerRes, overviewRes] = await Promise.all([
            getSupabase()!.rpc("get_my_pro_offer"),
            getSupabase()!.rpc("get_my_subscription_overview"),
          ]);
          if (version === generation.current) {
            if (!offerRes.error) setOffer(offerRes.data);
            if (!overviewRes.error)
              setOverview(overviewRes.data as SubscriptionOverview | null);
          }
        }
      } catch (e) {
        if (version === generation.current) {
          setError((e as Error).message);
          if (action === "create") {
            const latest = await getSupabase()!.rpc(
              "get_my_subscription_payment",
            );
            if (!latest.error && version === generation.current)
              setPayment(latest.data);
          }
        }
      } finally {
        lock.current = false;
        if (version === generation.current) setBusy(false);
      }
    },
    [user, international],
  );

  const selectedPlan = planId
    ? publicOffer?.plans.find((plan) => plan.id === planId && plan.can_checkout)
    : null;
  const effectivePlan = planId ? selectedPlan : offer?.plan;
  const regionalPlan = publicOffer?.plans.find(
    (plan) => plan.id === effectivePlan?.id,
  );
  const waiting =
    !!payment && ["initializing", "pending"].includes(payment.status);

  useEffect(() => {
    if (waiting) setMarket("BO");
  }, [waiting, setMarket]);

  useEffect(() => {
    if (!waiting || !payment) return;
    const check = () => {
      if (document.visibilityState === "visible")
        void call("check", { payment_id: payment.id });
    };
    const timer = setInterval(check, 12000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waiting, payment?.id, call]);

  const subState = overview?.state || "never";
  const hasProHistory =
    subState === "active" || subState === "grace" || subState === "expired";

  return (
    <div className="container page-shell">
      {!hasProHistory && (
        <ProWorkspaceHero
          title="Más espacio para crecer"
          description="Amplía tu catálogo y gestiona tu negocio con herramientas profesionales. Una misma suscripción para tu tienda en la web y en la app."
          planId={effectivePlan?.id}
          currencyLocked={loading || busy || waiting}
        >
          <Link
            href={workspace ? "/mi-tienda/pro" : "/pro/herramientas"}
            className="button outlined"
          >
            Abrir herramientas Pro
          </Link>
        </ProWorkspaceHero>
      )}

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
          {error && (
            <div className="form-status form-error" role="alert">
              {error}
              <button
                className="text-link"
                disabled={busy}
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
                          Periodo de gracia · {overview.grace_days_remaining}{" "}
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
                      {subState === "active"
                        ? `Tu plan está vigente hasta el ${dateShort(overview.ends_at)}. Al vencer, contarás con un margen de 10 días para renovar antes de perder tu personalización o productos extra.`
                        : subState === "grace"
                          ? `Tu periodo venció el ${dateShort(overview.ends_at)}, pero conservas todos tus beneficios Pro hasta el ${dateShort(overview.grace_ends_at)}. Si no renuevas antes de esa fecha, se ocultarán los productos más antiguos y quedarán visibles los ${overview.quota?.free_limit ?? 6} más recientes.`
                          : `Tu plan venció el ${dateShort(overview.ends_at)} y el margen de 10 días finalizó el ${dateShort(overview.grace_ends_at)}. Tus productos antiguos se ocultaron de forma segura y siguen visibles los ${overview.quota?.free_limit ?? 6} más recientes. Al reactivar Pro recuperas tu personalización y capacidad completa.`}
                    </p>
                  </div>
                  <div className="sub-status-actions">
                    <Link
                      href={workspace ? "/mi-tienda/pro" : "/pro/herramientas"}
                      className="button outlined"
                    >
                      <Sparkles size={16} aria-hidden="true" />
                      Herramientas Pro
                    </Link>
                    <button
                      type="button"
                      className="button outlined"
                      disabled={busy}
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
                        ? `${money(overview.price)} / ${overview.interval_months === 1 ? "mes" : `${overview.interval_months} meses`}`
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
            <section
              className="content-card form-stack sub-renewal-card"
              style={
                hasProHistory ? undefined : { maxWidth: 720, margin: "0 auto" }
              }
            >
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
                      ? "Plan anual: pagas 11 meses al precio vigente (incluyendo promos activas) y recibes 12 meses completos."
                      : subState === "active"
                        ? "Cada pago confirmado suma 1 mes completo conservando todos los días que ya tienes vigentes."
                        : "Pago único en bolivianos por QR BNB. Se activa automáticamente al confirmarse."}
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
                          className={billing === "monthly" ? "is-active" : ""}
                          onClick={() => setBilling("monthly")}
                        >
                          Mensual
                        </button>
                        <button
                          type="button"
                          className={billing === "annual" ? "is-active" : ""}
                          onClick={() => setBilling("annual")}
                        >
                          Anual · Ahorra 1 mes
                        </button>
                      </div>
                    )}
                  {regionalPlan ? (
                    <ProPlanPrices
                      plan={{ ...regionalPlan, price: effectivePlan.price }}
                      international={international}
                      billing={billing}
                    />
                  ) : (
                    <p className="sub-renewal-price">
                      {international
                        ? "Consulta con ventas"
                        : money(effectivePlan.price)}{" "}
                      <small>/ mes</small>
                    </p>
                  )}
                </div>
              </div>

              {!hasProHistory &&
                !waiting &&
                payment?.status !== "paid" &&
                payment?.status !== "review" && (
                  <>
                    <ul>
                      <li>
                        Hasta {effectivePlan.product_limit} productos activos,{" "}
                        {regionalPlan?.variant_limit ?? 4} variantes y{" "}
                        {regionalPlan?.image_limit ?? 5} imágenes por producto
                      </li>
                      <li>Logo, banner, colores e identidad comercial</li>
                      <li>Ubicaciones y puntos de recojo</li>
                      <li>Analítica de ventas y productos</li>
                      <li>Soporte prioritario y margen de 10 días al renovar</li>
                    </ul>
                  </>
                )}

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
                      Comprobante BNB: {payment.voucher_id} · Periodo:{" "}
                      {dateShort(payment.period_start)} a{" "}
                      {dateShort(payment.period_end)}
                    </span>
                  </div>
                </div>
              )}

              {payment?.status === "review" ? (
                <p role="status" className="form-status">
                  Solicitud recibida. Consulta aquí el estado de tu membresía.
                </p>
              ) : waiting && payment ? (
                <section
                  aria-label="Pago por QR"
                  className="sub-qr-checkout-box"
                >
                  <h3>Escanea para pagar {money(payment.amount)}</h3>
                  {payment.qr_image ? (
                    <>
                      <img
                        alt="QR BNB para pagar la suscripción Pro"
                        src={`data:image/png;base64,${payment.qr_image}`}
                        width={260}
                        height={260}
                        className="sub-qr-image"
                      />
                      <a
                        className="button outlined"
                        download={`vendame-pro-${payment.id}.png`}
                        href={`data:image/png;base64,${payment.qr_image}`}
                      >
                        Descargar QR
                      </a>
                    </>
                  ) : (
                    <p role="status">
                      Estamos recuperando tu QR con BNB. No generes otro pago.
                    </p>
                  )}
                  <p>
                    Vence: {dateFull(payment.expires_at)} (Bolivia). Paga el
                    importe exacto desde tu aplicación bancaria.
                  </p>
                  <p className="field-hint">
                    Esperando confirmación de BNB… Puedes salir y volver a
                    consultar tu pago aquí.
                  </p>
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      void call("check", { payment_id: payment.id })
                    }
                  >
                    {busy ? "Consultando…" : "Ya pagué · verificar"}
                  </button>
                </section>
              ) : (
                <div className="sub-renewal-footer">
                  {payment &&
                    ["expired", "failed"].includes(payment.status) && (
                      <p className="field-hint">
                        El QR anterior venció o no pudo completarse. Puedes
                        generar uno nuevo cuando gustes.
                      </p>
                    )}
                  {international ||
                  (billing === "annual" && regionalPlan?.annual_enabled) ? (
                    <Link
                      className="button primary"
                      href={`/pro?contact=${effectivePlan.id}&billing=${billing}`}
                    >
                      {billing === "annual"
                        ? "Solicitar plan anual (ahorra 1 mes)"
                        : "Contactar con ventas"}
                    </Link>
                  ) : (
                    <button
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
                        void call("create", { plan_id: effectivePlan.id })
                      }
                    >
                      {busy
                        ? "Generando QR…"
                        : subState === "active"
                          ? "Extender un mes por QR"
                          : subState === "grace"
                            ? "Renovar ahora por QR"
                            : subState === "expired"
                              ? "Reactivar Pro por QR"
                              : "Suscribirse · pagar por QR"}
                    </button>
                  )}
                </div>
              )}
            </section>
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
                          </small>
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
                  Todavía no hay pagos por QR registrados (tu membresía actual
                  fue asignada directamente).
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
