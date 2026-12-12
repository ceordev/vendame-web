"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { useShop } from "./providers";
import { money } from "@/lib/types";
import { usePublicOffer } from "./public-offer-provider";
import { AppDownload } from "./app-download";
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
const date = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("es-BO", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/La_Paz",
      }).format(new Date(value))
    : "—";
export function ProSubscription({ planId }: { planId?: string } = {}) {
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
    [payment, setPayment] = useState<Payment | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    generation = useRef(0);
  const load = useCallback(async () => {
    const version = ++generation.current;
    setOffer(null);
    setPayment(null);
    setError("");
    setLoading(true);
    setBusy(false);
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const db = getSupabase()!;
      const [offer, payment] = await Promise.all([
        db.rpc("get_my_pro_offer"),
        db.rpc("get_my_subscription_payment"),
      ]);
      if (offer.error || payment.error)
        throw new Error("No se pudo cargar la membresía. Vuelve a intentar.");
      if (version === generation.current) {
        setOffer(offer.data);
        setPayment(payment.data);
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
          const offer = await getSupabase()!.rpc("get_my_pro_offer");
          if (!offer.error && version === generation.current)
            setOffer(offer.data);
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
  return (
    <div className="container page-shell">
      <ProWorkspaceHero
        title="Más espacio para crecer"
        description="Amplía tu catálogo y gestiona tu negocio con herramientas profesionales. Una misma suscripción para tu tienda en la web y en la app."
        planId={effectivePlan?.id}
        currencyLocked={loading || busy || waiting}
      >
        <AppDownload app="pro" />
        <Link
          href={workspace ? "/mi-tienda/pro" : "/pro/herramientas"}
          className="button outlined"
        >
          Abrir herramientas Pro
        </Link>
      </ProWorkspaceHero>
      {!ready || loading || (user && plansLoading) ? (
        <p role="status">Cargando Pro…</p>
      ) : !user ? (
        <section className="empty-state" data-empty-kind="generic">
          <h2>Ingresa para contratar tu plan</h2>
          <Link
            className="button primary"
            href={`/cuenta?next=${encodeURIComponent(`/pro/suscripcion${planId ? `?plan=${planId}` : ""}`)}`}
          >
            Ingresar
          </Link>
        </section>
      ) : (
        <>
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
          {effectivePlan ? (
            <section
              className="content-card form-stack"
              style={{ maxWidth: 720, margin: "0 auto" }}
            >
              <h2>{effectivePlan.name}</h2>
              {regionalPlan ? (
                <ProPlanPrices
                  plan={{ ...regionalPlan, price: effectivePlan.price }}
                  international={international}
                />
              ) : (
                <p style={{ fontSize: 32, fontWeight: 700 }}>
                  {international
                    ? "Consulta con ventas"
                    : money(effectivePlan.price)}{" "}
                  <small>/ mes</small>
                </p>
              )}
              {!waiting &&
                payment?.status !== "paid" &&
                payment?.status !== "review" && (
                  <>
                    <ul>
                      <li>
                        Hasta {effectivePlan.product_limit} productos activos
                      </li>
                      <li>Logo, banner, colores e identidad comercial</li>
                      <li>Ubicaciones y puntos de recojo</li>
                      <li>Analítica de ventas y productos</li>
                      <li>Herramientas profesionales y soporte prioritario</li>
                    </ul>
                    <p>
                      {international
                        ? "Contacta con ventas para coordinar tu contratación internacional."
                        : "Pago único en bolivianos por QR."}{" "}
                      Cada pago confirmado suma un mes, conservando los días
                      restantes de tu plan Pro vigente.
                    </p>
                  </>
                )}
              {offer?.subscription && (
                <p>
                  Suscripción:{" "}
                  {offer?.subscription.status === "active" &&
                  new Date(offer.subscription.ends_at) > new Date()
                    ? "activa"
                    : "no vigente"}{" "}
                  · hasta {date(offer.subscription.ends_at)} (Bolivia)
                </p>
              )}
              {!offer?.can_subscribe && (
                <p>
                  Necesitas una tienda habilitada.{" "}
                  <Link href="/mi-tienda">Ir a mi tienda</Link>
                </p>
              )}
              {payment?.status === "paid" && (
                <div role="status">
                  <h2>Pago confirmado · Pro activo</h2>
                  <p>Comprobante BNB: {payment.voucher_id}</p>
                  <p>
                    Mes abonado: {date(payment.period_start)} a{" "}
                    {date(payment.period_end)} (Bolivia)
                  </p>
                  <Link href="/mi-tienda" className="text-link">
                    Volver a mi tienda
                  </Link>
                </div>
              )}
              {payment?.status === "review" ? (
                <p role="status">
                  Solicitud recibida. Consulta aquí el estado de tu membresía.
                </p>
              ) : waiting && payment ? (
                <section aria-label="Pago por QR">
                  <h2>Escanea para pagar {money(payment.amount)}</h2>
                  {payment.qr_image ? (
                    <>
                      <img
                        alt="QR BNB para pagar la suscripción Pro"
                        src={`data:image/png;base64,${payment.qr_image}`}
                        width={280}
                        height={280}
                        style={{
                          maxWidth: "100%",
                          height: "auto",
                          display: "block",
                          margin: "16px auto",
                        }}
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
                    Vence: {date(payment.expires_at)} (Bolivia). Paga el importe
                    exacto desde tu aplicación bancaria.
                  </p>
                  <p className="field-hint">
                    Este QR está emitido en bolivianos. Podrás elegir otra
                    moneda cuando se resuelva o venza este pago.
                  </p>
                  <p role="status">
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
                <>
                  {payment &&
                    ["expired", "failed"].includes(payment.status) && (
                      <p>
                        El QR anterior venció o no pudo completarse. Puedes
                        generar uno nuevo.
                      </p>
                    )}
                  {international ? (
                    <Link
                      className="button primary"
                      href={`/pro?contact=${effectivePlan.id}`}
                    >
                      Contactar con ventas
                    </Link>
                  ) : (
                    <button
                      className="button primary"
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
                        : payment?.status === "paid"
                          ? "Renovar otro mes"
                          : "Suscribirse · pagar por QR"}
                    </button>
                  )}
                </>
              )}
            </section>
          ) : (
            !error && <p>El plan Pro mensual no está disponible.</p>
          )}
        </>
      )}
    </div>
  );
}
