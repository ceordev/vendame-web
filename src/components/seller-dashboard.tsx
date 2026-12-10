"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Store, Plus, Package } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { mapProduct, productSelect } from "@/lib/product-mapper";
import { money, type Product } from "@/lib/types";
import { useShop } from "./providers";
import { ProductImage } from "./product-card";
import { ProductEditor } from "./product-editor";
import { SellerOnboarding } from "./seller-onboarding";
type OwnStore = {
  id: string;
  name: string;
  description: string;
  public_status?: string;
  city: string;
  currency_code: string;
  status: string;
  business_mode?: string;
  physical_address?: string;
  instagram_url?: string;
  facebook_url?: string;
  tiktok_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  latitude?: number;
  longitude?: number;
  payment_recipient_verified?: boolean;
};
export function SellerDashboard() {
  const { user, ready, notice } = useShop();
  const [store, setStore] = useState<OwnStore | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);
  const [quota, setQuota] = useState<{
    limit: number;
    used: number;
    remaining: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const db = getSupabase()!;
      const { data, error } = await db
        .from("stores")
        .select(
          "id,name,description,city,currency_code,status,business_mode,physical_address,public_status,instagram_url,facebook_url,tiktok_url,whatsapp_url,website_url,latitude,longitude,payment_recipient_verified",
        )
        .eq("owner_id", user.id)
        .maybeSingle();
      if (error) throw error;
      setStore(data);
      if (data) {
        const [inventory, cup] = await Promise.all([
          db
            .from("products")
            .select(productSelect)
            .eq("store_id", data.id)
            .order("created_at", { ascending: false })
            .limit(1000),
          db.rpc("get_my_product_quota"),
        ]);
        if (inventory.error) throw inventory.error;
        if (cup.error) throw cup.error;
        setProducts(
          (inventory.data || []).map((row) =>
            mapProduct(row as unknown as Record<string, unknown>),
          ),
        );
        setQuota(cup.data);
      }
    } catch {
      setError("No se pudo cargar tu tienda. Intenta nuevamente.");
    } finally {
      setLoading(false);
    }
  }, [user]);
  useEffect(() => {
    if (user) void load();
    else if (ready) setLoading(false);
  }, [user, ready, load]);
  async function saveStore(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!store) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const value = (name: string) =>
        String(form.get(name) || "").trim() || null;
      const { error } = await getSupabase()!.rpc("update_my_store_profile", {
        p_description: value("description"),
        p_public_status: value("public_status"),
        p_instagram_url: value("instagram"),
        p_facebook_url: value("facebook"),
        p_tiktok_url: value("tiktok"),
        p_whatsapp_url: value("whatsapp"),
        p_website_url: value("website"),
        p_business_mode: value("address") ? "hybrid" : "virtual",
        p_physical_address: value("address"),
        p_latitude: store.latitude || null,
        p_longitude: store.longitude || null,
      });
      if (error) throw error;
      notice("Presentación de tu tienda actualizada");
      setProfileOpen(false);
      await load();
    } catch {
      notice(
        "No se pudo guardar la presentación de tu tienda. Revisa los enlaces.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container page-shell">
      {!ready || loading ? (
        <p className="loading">Cargando tu tienda…</p>
      ) : !user ? (
        <div className="empty-state" data-empty-kind="catalog">
          <Store size={42} />
          <h1>Tu negocio también tiene un lugar aquí</h1>
          <p>
            Ingresa para crear tu tienda, publicar productos y atender ventas
            desde la web.
          </p>
          <Link href="/cuenta?next=/mi-tienda" className="button primary">
            Ingresar para vender
          </Link>
        </div>
      ) : error ? (
        <div className="empty-state" data-empty-kind="catalog">
          <p role="alert">{error}</p>
          <button className="button outlined" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      ) : !store ? (
        <SellerOnboarding onCreated={() => void load()} />
      ) : (
        <>
          <header className="page-heading">
            <span className="eyebrow muted">TU ESPACIO DE VENTA</span>
            <h1>{store.name}</h1>
            <p>
              {store.city} ·{" "}
              {store.payment_recipient_verified
                ? "Identidad verificada"
                : "Verificación en revisión"}{" "}
              · {store.status === "active" ? "Tienda activa" : store.status}
            </p>
          </header>
          <nav className="seller-nav" aria-label="Administrar tienda">
            <button
              className="button outlined"
              onClick={() => setProfileOpen(!profileOpen)}
            >
              Editar presentación
            </button>
            <Link href={`/tienda/${store.id}`} className="button outlined">
              Ver mi tienda pública
            </Link>
            <Link href="/ventas" className="button outlined">
              Mis ventas
            </Link>
            <Link href="/movimientos" className="button outlined">
              Movimientos
            </Link>
            <Link href="/mensajes" className="button outlined">
              Mensajes
            </Link>
          </nav>
          {profileOpen && (
            <form className="content-card form-stack" onSubmit={saveStore}>
              <h2>Presentación de tu tienda</h2>
              <label>
                Descripción
                <textarea
                  name="description"
                  defaultValue={store.description}
                  rows={4}
                  maxLength={2000}
                  required
                />
              </label>
              <label>
                Novedad pública
                <input
                  name="public_status"
                  defaultValue={store.public_status}
                  maxLength={300}
                />
              </label>
              <label>
                Dirección física (opcional)
                <input
                  name="address"
                  defaultValue={store.physical_address}
                  maxLength={250}
                />
              </label>
              {[
                ["instagram", "Instagram", store.instagram_url],
                ["facebook", "Facebook", store.facebook_url],
                ["tiktok", "TikTok", store.tiktok_url],
                ["whatsapp", "WhatsApp", store.whatsapp_url],
                ["website", "Sitio web", store.website_url],
              ].map(([name, label, value]) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    defaultValue={value}
                    type="url"
                    placeholder="https://"
                    maxLength={500}
                  />
                </label>
              ))}
              <button className="button primary" disabled={busy}>
                {busy ? "Guardando…" : "Guardar presentación"}
              </button>
            </form>
          )}
          {editing !== undefined ? (
            <ProductEditor
              key={editing?.id || "new"}
              storeId={store.id}
              product={editing || undefined}
              onCancel={() => setEditing(undefined)}
              onSaved={() => {
                setEditing(undefined);
                void load();
              }}
            />
          ) : (
            <>
              <div className="section-title">
                <div>
                  <h2>Mis productos</h2>
                  <p className="section-description">
                    {quota
                      ? `${quota.used} de ${quota.limit} publicaciones utilizadas`
                      : "Consulta tu inventario"}
                  </p>
                </div>
                <button
                  className="button primary"
                  disabled={!quota || quota.remaining <= 0}
                  onClick={() => setEditing(null)}
                >
                  <Plus size={17} />
                  Nuevo producto
                </button>
              </div>
              {quota?.remaining === 0 && (
                <p className="form-status">
                  Alcanzaste tu cupo de publicaciones. Puedes administrar tu
                  plan desde Vendame Pro.
                </p>
              )}
              {!products.length ? (
                <div className="empty-state" data-empty-kind="catalog">
                  <Package size={40} />
                  <h2>Empieza con tu primer producto</h2>
                  <p>
                    Añade fotografías, precio, variantes e inventario. Los
                    productos pasan por revisión antes de aparecer en el
                    catálogo.
                  </p>
                </div>
              ) : (
                <div className="inventory-list">
                  {products.map((p) => (
                    <article className="inventory-row" key={p.id}>
                      <ProductImage src={p.images[0]} alt={p.title} />
                      <div>
                        <h3>{p.title}</h3>
                        <p>
                          {money(p.price, store.currency_code)} · {p.stock}{" "}
                          disponibles
                        </p>
                        <span
                          className={`publication-status status-${p.moderation}`}
                        >
                          {!p.visible
                            ? "Oculto"
                            : p.moderation === "approved"
                              ? "Aprobado"
                              : p.moderation === "rejected"
                                ? "Rechazado"
                                : "En revisión"}
                        </span>
                      </div>
                      <button
                        className="button outlined"
                        onClick={() => setEditing(p)}
                      >
                        Editar
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
