"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { useShop } from "./providers";
import { proIsActive, type ProAccess } from "@/lib/pro-access";
import { ProStoreEditor } from "./pro-store-editor";
import { ProAnalytics } from "./pro-analytics";
import { ProPickupPoints } from "./pro-pickup-points";
import { ProSupport } from "./pro-support";
import { ProWorkspaceHero } from "./pro-workspace-hero";

export function ProTools() {
  const workspace = usePathname().startsWith("/mi-tienda");
  const searchParams = useSearchParams();
  const { user, ready } = useShop();
  const [access, setAccess] = useState<ProAccess | null>(null);
  const [store, setStore] = useState<{
    id: string;
    currency_code: string;
    name: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState(searchParams.get("tab") || "analytics");
  useEffect(() => {
    let cancelled = false;
    setAccess(null);
    setStore(null);
    setError("");
    setLoading(true);
    if (!user) {
      setLoading(false);
      return;
    }
    async function load(initial = false) {
      try {
        const db = getSupabase()!;
        const result = await db.rpc("get_my_seller_pro_access");
        if (result.error) throw result.error;
        if (cancelled) return;
        setAccess(result.data);
        if (!proIsActive(result.data)) {
          setStore(null);
          return;
        }
        const own = await db
          .from("stores")
          .select("id,name,currency_code")
          .eq("owner_id", user!.id)
          .maybeSingle();
        if (own.error || !own.data) throw new Error();
        if (!cancelled) {
          setStore(own.data);
          setError("");
        }
      } catch {
        if (!cancelled) {
          setAccess(null);
          setStore(null);
          setError("No se pudo verificar la suscripción. Vuelve a intentarlo.");
        }
      } finally {
        if (!cancelled && initial) setLoading(false);
      }
    }
    void load(true);
    const check = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [user, retry]);
  // Expiration also unmounts the tools even while the page remains open.
  useEffect(() => {
    if (!access?.ends_at) return;
    const delay = Math.min(
      Math.max(0, Date.parse(access.ends_at) - Date.now()),
      2147483647,
    );
    const timer = setTimeout(() => setAccess(null), delay);
    return () => clearTimeout(timer);
  }, [access]);
  return (
    <div className="container page-shell">
      {!proIsActive(access) && (
        <ProWorkspaceHero
          title="Tu negocio, con más herramientas"
          description="Conoce mejor tus ventas, dale identidad a tu tienda y organiza tus puntos de recojo. Tu cuenta conecta la web y Vendame Pro."
        >
          <Link
            className="button primary"
            href={workspace ? "/mi-tienda/suscripcion" : "/pro/suscripcion"}
          >
            Ver mi suscripción
          </Link>
          <Link className="button outlined" href="/pro">
            Conocer todos los beneficios
          </Link>
        </ProWorkspaceHero>
      )}
      {!ready || loading ? (
        <p role="status">Verificando tu suscripción…</p>
      ) : !user ? (
        <section className="content-card">
          <Link
            className="button primary"
            href="/cuenta?next=/pro/herramientas"
          >
            Ingresar a Vendame Pro
          </Link>
        </section>
      ) : error ? (
        <div role="alert" className="form-status form-error">
          {error}
          <button className="text-link" onClick={() => setRetry((n) => n + 1)}>
            Volver a comprobar
          </button>
        </div>
      ) : !proIsActive(access) || !store ? (
        <section className="content-card form-stack">
          <h2>Estas herramientas requieren Pro activo</h2>
          <p>
            Personaliza tu identidad comercial, consulta analítica, administra
            puntos de recojo y conversa con soporte prioritario con una
            suscripción vigente.
          </p>
          <Link
            className="button primary"
            href={workspace ? "/mi-tienda/suscripcion" : "/pro"}
          >
            Ver mi suscripción o contratar Pro
          </Link>
          <Link className="text-link" href="/mi-tienda">
            Continuar con mi tienda
          </Link>
        </section>
      ) : (
        <>
          <div className="pro-membership">
            <strong>{store.name} · Pro activo</strong>
            <span>
              Vigente hasta{" "}
              {new Date(access!.ends_at!).toLocaleDateString("es")}
            </span>
            <Link
              href={workspace ? "/mi-tienda/suscripcion" : "/pro/suscripcion"}
            >
              Gestionar suscripción
            </Link>
          </div>
          <nav className="seller-nav" aria-label="Herramientas Pro">
            {[
              ["analytics", "Analítica"],
              ["branding", "Identidad de tienda"],
              ["pickup", "Puntos de recojo"],
              ["support", "Soporte prioritario"],
            ].map(([value, label]) => (
              <button
                key={value}
                className={`button ${tab === value ? "primary" : "outlined"}`}
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div key={`${user.id}-${store.id}`}>
            {tab === "analytics" ? (
              <ProAnalytics currency={store.currency_code} />
            ) : tab === "branding" ? (
              <ProStoreEditor storeId={store.id} />
            ) : tab === "pickup" ? (
              <ProPickupPoints storeId={store.id} />
            ) : (
              <ProSupport storeId={store.id} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
