"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  Crown,
  Eye,
  Headset,
  Lock,
  MapPin,
  Package,
  Palette,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { useShop } from "./providers";
import { proIsActive, type ProAccess } from "@/lib/pro-access";
import { ProWorkspaceHero } from "./pro-workspace-hero";

const shortcuts = [
  {
    href: "/mi-tienda/presentacion?tab=identity",
    section: "En Presentación",
    title: "Identidad visual",
    description:
      "Logo, banner, encuadres y colores propios integrados en la presentación de tu tienda.",
    Icon: Palette,
  },
  {
    href: "/mi-tienda/presentacion?tab=location#puntos-de-recojo",
    section: "En Ubicación",
    title: "Puntos de recojo",
    description:
      "Configura hasta 10 ubicaciones e instrucciones para coordinar entregas con tus clientes.",
    Icon: MapPin,
  },
  {
    href: "/mi-tienda/operaciones",
    section: "En Operaciones",
    title: "Analítica comercial",
    description:
      "Consulta el rendimiento de productos, clientes, logística y marketing por período.",
    Icon: ChartNoAxesCombined,
  },
  {
    href: "/mi-tienda/mensajes?soporte=1",
    section: "En Conversaciones",
    title: "Soporte prioritario",
    description:
      "Abre tu chat fijado con el equipo Vendame directamente desde tu bandeja de mensajes.",
    Icon: Headset,
  },
  {
    href: "/mi-tienda/productos",
    section: "En Productos",
    title: "Cupo ampliado",
    description:
      "Publica y gestiona más productos en tu catálogo con el límite extendido de tu plan Pro.",
    Icon: Package,
  },
  {
    href: "/mi-tienda/vista-previa",
    section: "En Vista previa",
    title: "Vista previa de marca",
    description:
      "Revisa cómo ven tus compradores tu logotipo, portada, colores y puntos de recojo.",
    Icon: Eye,
  },
] as const;

export function ProTools() {
  const workspace = usePathname().startsWith("/mi-tienda");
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
  // Expiration also clears active shortcuts even while the page remains open.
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
          description="Al activar Pro, las funciones avanzadas se desbloquean directamente en Presentación, Ubicación, Operaciones y Conversaciones."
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
            Cuando te suscribes a Vendame Pro, cada función se integra dentro de
            las secciones de tu tienda y puedes saltar a ellas desde aquí:
          </p>
          <div className="pro-shortcuts-grid is-locked">
            {shortcuts.slice(0, 4).map(({ title, section, description, Icon }) => (
              <article className="pro-shortcut-card" key={title}>
                <div className="pro-shortcut-top">
                  <span className="pro-shortcut-icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className="pro-shortcut-badge">
                    <Lock size={11} aria-hidden="true" />
                    {section}
                  </span>
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
          <div className="pro-locked-actions">
            <Link
              className="button primary"
              href={workspace ? "/mi-tienda/suscripcion" : "/pro"}
            >
              Ver mi suscripción o contratar Pro
            </Link>
            <Link className="text-link" href="/mi-tienda">
              Continuar con mi tienda
            </Link>
          </div>
        </section>
      ) : (
        <>
          <div className="pro-membership">
            <div className="pro-membership-info">
              <span className="pro-pill">
                <Crown size={12} aria-hidden="true" />
                Pro activo
              </span>
              <strong>{store.name}</strong>
              <span>
                Vigente hasta{" "}
                {new Date(access!.ends_at!).toLocaleDateString("es")}
                {access?.product_limit
                  ? ` · Hasta ${access.product_limit} productos`
                  : ""}
              </span>
            </div>
            <Link
              className="button outlined"
              href={workspace ? "/mi-tienda/suscripcion" : "/pro/suscripcion"}
            >
              Gestionar suscripción
            </Link>
          </div>

          <section className="pro-shortcuts-section">
            <header className="pro-shortcuts-header">
              <h1>Accesos directos Pro</h1>
              <p>
                Tus funciones Pro ya están desbloqueadas dentro de cada sección
                de tu tienda. Elige a dónde quieres ir:
              </p>
            </header>
            <div className="pro-shortcuts-grid">
              {shortcuts.map(({ href, section, title, description, Icon }) => (
                <Link className="pro-shortcut-card" href={href} key={href}>
                  <div className="pro-shortcut-top">
                    <span className="pro-shortcut-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <span className="pro-shortcut-badge">{section}</span>
                  </div>
                  <h2>{title}</h2>
                  <p>{description}</p>
                  <span className="pro-shortcut-cta">
                    Ir ahora <ArrowUpRight size={15} aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
