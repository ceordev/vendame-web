"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Megaphone,
  Package,
  Truck,
  Users,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { proIsActive, type ProAccess } from "@/lib/pro-access";
import { useShop } from "./providers";
import { ProAnalytics } from "./pro-analytics";

const tabs = [
  ["summary", "Resumen", LayoutDashboard],
  ["products", "Productos", Package],
  ["customers", "Clientes", Users],
  ["logistics", "Logística", Truck],
  ["marketing", "Marketing", Megaphone],
] as const;

export function SellerOperations() {
  const { user, ready } = useShop();
  const workspace = usePathname().startsWith("/mi-tienda");
  const [access, setAccess] = useState<ProAccess | null>(null);
  const [currency, setCurrency] = useState("BOB");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("summary");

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
      <div className="page-heading">
        <span className="eyebrow muted">PANEL DE TIENDA</span>
        <h1>Operaciones</h1>
        <p>
          Analiza el rendimiento de tu negocio por área, con filtros de período.
        </p>
      </div>
      {!ready || loading ? (
        <p role="status">Verificando tu suscripción…</p>
      ) : !user ? (
        <section className="content-card">
          <p>Ingresa para consultar las operaciones de tu tienda.</p>
        </section>
      ) : error ? (
        <p role="alert" className="form-status form-error">
          {error}
        </p>
      ) : !proIsActive(access) ? (
        <section className="content-card form-stack">
          <h2>Operaciones requiere Pro activo</h2>
          <p>
            Las analíticas detalladas de productos, clientes, logística y
            marketing forman parte de Vendame Pro.
          </p>
          <Link
            className="button primary"
            href={workspace ? "/mi-tienda/suscripcion" : "/pro"}
          >
            Ver mi suscripción
          </Link>
        </section>
      ) : (
        <>
          <nav className="operations-tabs" aria-label="Análisis de operaciones">
            {tabs.map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                className={`button ${tab === value ? "primary" : "outlined"}`}
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          <ProAnalytics currency={currency} section={tab} />
        </>
      )}
    </div>
  );
}
