"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Check,
  Crown,
  Filter,
  LayoutDashboard,
  Package,
  Truck,
  Users,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { proIsActive, type ProAccess } from "@/lib/pro-access";
import { useShop } from "./providers";
import { ProAnalytics, type AnalyticsSection } from "./pro-analytics";

const tabs = [
  ["summary", "Resumen", LayoutDashboard],
  ["products", "Productos", Package],
  ["customers", "Clientes", Users],
  ["logistics", "Logística", Truck],
  ["conversion", "Conversión y cobros", Filter],
] as const;

export function SellerOperations() {
  const { user, ready } = useShop();
  const workspace = usePathname().startsWith("/mi-tienda");
  const [access, setAccess] = useState<ProAccess | null>(null);
  const [currency, setCurrency] = useState("BOB");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<AnalyticsSection>("summary");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const db = getSupabase()!;
        const [pro, store] = await Promise.all([
          db.rpc("get_my_seller_pro_access"),
          db
            .from("stores")
            .select("currency_code")
            .eq("owner_id", user.id)
            .maybeSingle(),
        ]);
        if (pro.error || !pro.data || store.error || !store.data)
          throw new Error();
        if (!cancelled) {
          setAccess(pro.data);
          setCurrency(store.data.currency_code || "BOB");
        }
      } catch {
        if (!cancelled)
          setError("No se pudo verificar tu acceso a Operaciones.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <div className="container page-shell seller-operations-page">
      <div className="orders-page-head">
        <div>
          <span className="eyebrow muted">ANALÍTICA ESTRATÉGICA · PRO</span>
          <h1>Operaciones</h1>
          <p>
            Compara períodos, detecta fugas y entiende qué impulsa tus ventas.
          </p>
        </div>
      </div>

      {!ready || loading ? (
        <p role="status" className="loading">
          Verificando tu suscripción…
        </p>
      ) : !user ? (
        <section className="content-card">
          <p>Ingresa para consultar las operaciones de tu tienda.</p>
        </section>
      ) : error ? (
        <p role="alert" className="form-status form-error">
          {error}
        </p>
      ) : !proIsActive(access) ? (
        <section
          className="ops-paywall-showcase"
          aria-label="Vista previa de Operaciones Pro"
        >
          <img
            src="/previews/pro-analitica.webp"
            alt=""
            aria-hidden="true"
            className="ops-paywall-bg"
          />
          <div className="ops-paywall-scrim" aria-hidden="true" />
          <div className="ops-paywall-card">
            <span className="movements-pro-pill">
              <Crown size={13} aria-hidden="true" />
              EXCLUSIVO VÉNDAME PRO
            </span>
            <h2>Toma decisiones con datos reales, no con corazonadas</h2>
            <p>
              Operaciones convierte cada venta, chat y reclamo en alertas claras
              para ayudarte a vender más y reducir pérdidas.
            </p>
            <ul className="ops-paywall-list">
              <li>
                <Check size={16} aria-hidden="true" />
                <span>
                  Comparativa automática <strong>% vs. período anterior</strong>{" "}
                  y gráfico interactivo
                </span>
              </li>
              <li>
                <Check size={16} aria-hidden="true" />
                <span>
                  <strong>Radar de productos:</strong> stock crítico, artículos
                  con más reclamos y capital sin ventas
                </span>
              </li>
              <li>
                <Check size={16} aria-hidden="true" />
                <span>
                  <strong>Embudo de conversión</strong> y motivos exactos por
                  los que se cerraron órdenes
                </span>
              </li>
              <li>
                <Check size={16} aria-hidden="true" />
                <span>
                  Clientes recurrentes, ciudades de envío y{" "}
                  <strong>mejor día de la semana</strong> para lanzar ofertas
                </span>
              </li>
            </ul>
            <div className="ops-paywall-actions">
              <Link
                className="button promo-gold"
                href={workspace ? "/mi-tienda/suscripcion" : "/pro"}
              >
                <Crown size={16} aria-hidden="true" />
                Activar Véndame Pro
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href="/pro" className="ops-paywall-link">
                Ver todos los beneficios
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <>
          <nav
            className="ops-tabs-bar"
            role="tablist"
            aria-label="Áreas de análisis de operaciones"
          >
            {tabs.map(([value, label, Icon]) => {
              const active = tab === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`ops-tab-btn${active ? " is-active" : ""}`}
                  onClick={() => setTab(value)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
          <ProAnalytics currency={currency} section={tab} />
        </>
      )}
    </div>
  );
}
