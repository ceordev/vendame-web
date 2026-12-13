"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Store,
  Plus,
  Package,
  ArrowUpRight,
  Eye,
  Share2,
  MessageCircle,
  ShoppingBag,
  CheckCircle2,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { money, currencyName } from "@/lib/types";
import { useShop } from "./providers";
import { useSellerWorkspace } from "./seller-workspace";
import { ProductImage } from "./product-card";
import { ProductEditor } from "./product-editor";
import { SellerOnboarding } from "./seller-onboarding";
import { StoreShare } from "./store-share";
import { SellerOperationSummary } from "./seller-operation-summary";
import {
  StoreLocationPicker,
  type StoreLocation,
} from "./store-location-picker";
export function SellerDashboard({
  section = "overview",
  startNew = false,
}: {
  section?: "overview" | "products" | "share" | "profile";
  startNew?: boolean;
}) {
  const { user, ready, notice } = useShop();
  const router = useRouter();
  const {
    store,
    products,
    quota,
    loading,
    error,
    inventoryError,
    refresh: load,
  } = useSellerWorkspace();
  const [editing, setEditing] = useState<
    (typeof products)[number] | null | undefined
  >(startNew ? null : undefined);
  const [busy, setBusy] = useState(false);
  const [presentationTab, setPresentationTab] = useState<
    "general" | "identity" | "location" | "contact"
  >("general");
  const [address, setAddress] = useState(store?.physical_address || "");
  const [location, setLocation] = useState<StoreLocation | null>(
    typeof store?.latitude === "number" && typeof store?.longitude === "number"
      ? { latitude: store.latitude, longitude: store.longitude }
      : null,
  );
  async function saveStore(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!store) return;
    const form = new FormData(event.currentTarget);
    if (address.trim() && !location) {
      notice("Marca la ubicación de tu local antes de guardar la dirección.");
      return;
    }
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
        p_latitude: value("address") ? location!.latitude : null,
        p_longitude: value("address") ? location!.longitude : null,
      });
      if (error) throw error;
      notice("Presentación de tu tienda actualizada");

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
    <div className="seller-dashboard-page">
      {!ready || loading ? (
        <p role="status" className="loading">
          Cargando tu tienda…
        </p>
      ) : !user ? (
        <div className="empty-state">
          <Store size={40} />
          <h1>Tu negocio también tiene un lugar aquí</h1>
          <p>Ingresa para crear y administrar tu tienda.</p>
          <Link className="button primary" href="/cuenta?next=/mi-tienda">
            Ingresar para vender
          </Link>
        </div>
      ) : error && !store ? (
        <div className="empty-state">
          <p role="alert">{error}</p>
          <button className="button outlined" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      ) : !store ? (
        <SellerOnboarding onCreated={() => void load()} />
      ) : (
        <>
          {section === "overview" && (
            <>
              <header className="seller-section-heading">
                <div>
                  <span className="eyebrow muted">
                    EL DÍA A DÍA DE TU NEGOCIO
                  </span>
                  <h1>Todo listo para gestionar tu tienda.</h1>
                  <p>
                    Hola,{" "}
                    {user.user_metadata?.full_name?.split(" ")[0] ||
                      "bienvenido"}
                    . Desde aquí organizas tu catálogo y atiendes a tus
                    compradores.
                  </p>
                </div>
                <Link
                  className="button outlined"
                  href="/mi-tienda/vista-previa"
                >
                  <Eye size={17} />
                  Vista previa de mi tienda
                </Link>
              </header>
              <div className="seller-overview-stats">
                {[
                  ["Productos en tu catálogo", products.length],
                  [
                    "En revisión",
                    products.filter(
                      (product) => product.moderation === "pending",
                    ).length,
                  ],
                  [
                    "Sin existencias",
                    products.filter((product) => product.stock === 0).length,
                  ],
                  [
                    "Cupo disponible",
                    quota
                      ? `${quota.remaining} de ${quota.limit}`
                      : "Por consultar",
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{inventoryError ? "—" : value}</strong>
                  </div>
                ))}
              </div>
              <SellerOperationSummary currency={store.currency_code} />
              <section className="seller-start-card">
                <span className="seller-start-symbol">
                  <Package size={36} />
                </span>
                <div>
                  <span className="eyebrow muted">
                    TU CATÁLOGO EMPIEZA AQUÍ
                  </span>
                  <h2>
                    {products.length
                      ? "Dale movimiento a tus productos"
                      : "Publica tu primer producto"}
                  </h2>
                  <p>
                    Añade fotos, precio y existencias. Revisa el estado de cada
                    publicación desde Productos.
                  </p>
                  <Link
                    className="button primary"
                    href="/mi-tienda/productos/nuevo"
                  >
                    <Plus size={17} />
                    Crear producto
                  </Link>
                  <Link className="text-link" href="/mi-tienda/productos">
                    Ver mis productos <ArrowUpRight size={16} />
                  </Link>
                </div>
              </section>
              <div className="seller-action-grid">
                {[
                  [
                    "/mi-tienda/ventas",
                    "Gestionar ventas",
                    "Consulta tus pedidos y avanza con cada entrega.",
                    ShoppingBag,
                  ],
                  [
                    "/mi-tienda/mensajes",
                    "Atender conversaciones",
                    "Responde consultas y coordina las compras.",
                    MessageCircle,
                  ],
                  [
                    "/mi-tienda/compartir",
                    "Compartir mi tienda",
                    "Tu enlace y QR, listos para compartir.",
                    Share2,
                  ],
                ].map(([href, title, description, Icon]) => (
                  <Link href={String(href)} key={String(href)}>
                    <Icon size={23} />
                    <h3>{String(title)}</h3>
                    <p>{String(description)}</p>
                    <ArrowUpRight size={17} />
                  </Link>
                ))}
              </div>
              <section className="seller-store-checklist content-card">
                <h2>El estado de tu tienda</h2>
                <p>
                  <CheckCircle2 size={17} />
                  Datos de tu negocio registrados
                </p>
                <p>
                  <Store size={17} />
                  {store.status === "active"
                    ? "Tu tienda está habilitada para compradores."
                    : store.status === "pending"
                      ? "Estamos revisando la habilitación de tu tienda."
                      : "Revisa la habilitación de tu tienda."}
                </p>
                <p>
                  <Package size={17} />
                  {products.length
                    ? "Ya puedes organizar y actualizar tu catálogo."
                    : "Te falta añadir tu primer producto."}
                </p>
                <Link href="/mi-tienda/presentacion" className="text-link">
                  Revisar presentación de mi tienda
                </Link>
              </section>
            </>
          )}
          {inventoryError && (
            <p role="alert" className="form-status form-error">
              {inventoryError}
              <button className="text-link" onClick={() => void load()}>
                Actualizar inventario
              </button>
            </p>
          )}
          {section === "share" && (
            <>
              <header className="seller-section-heading">
                <div>
                  <span className="eyebrow muted">HAZ QUE TE ENCUENTREN</span>
                  <h1>Comparte tu tienda</h1>
                  <p>
                    Un acceso directo a tu negocio, siempre en el mismo enlace.
                  </p>
                </div>
                <Link
                  className="button outlined"
                  href={`/tienda/${store.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Abrir enlace público <ArrowUpRight size={17} />
                </Link>
              </header>
              <StoreShare storeId={store.id} name={store.name} />
            </>
          )}
          {section === "profile" && (
            <>
              <header className="seller-section-heading">
                <div>
                  <h1>Presentación de mi tienda</h1>
                  <p>
                    Administra la información de tu negocio. Puedes consultar el
                    resultado desde Vista previa.
                  </p>
                </div>
                <Link href="/mi-tienda/pro" className="button outlined">
                  Personalización Pro <ArrowUpRight size={17} />
                </Link>
              </header>
              <form className="content-card form-stack" onSubmit={saveStore}>
                <h2>Presentación de tu tienda</h2>
                <nav
                  className="presentation-tabs"
                  aria-label="Secciones de presentación"
                >
                  {[
                    ["general", "General"],
                    ["identity", "Identidad Pro"],
                    ["location", "Ubicación"],
                    ["contact", "Contacto"],
                  ].map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      className={`button ${presentationTab === value ? "primary" : "outlined"}`}
                      aria-pressed={presentationTab === value}
                      onClick={() =>
                        setPresentationTab(value as typeof presentationTab)
                      }
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                <div
                  hidden={presentationTab !== "general"}
                  className="presentation-tab-panel form-stack"
                >
                  <label>
                    Moneda del catálogo
                    <input
                      readOnly
                      value={`${store.currency_code} · ${currencyName(store.currency_code)}`}
                    />
                  </label>
                  <p className="field-hint">
                    Esta es la divisa de los precios de tus productos. La moneda
                    de tu suscripción Pro se elige por separado.
                  </p>
                  <label>
                    Descripción
                    <textarea
                      name="description"
                      defaultValue={store.description}
                      rows={4}
                      minLength={20}
                      maxLength={600}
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
                </div>
                <div
                  hidden={presentationTab !== "identity"}
                  className="presentation-tab-panel content-card form-stack"
                >
                  <h3>Identidad comercial</h3>
                  <p>
                    Personaliza logo, banner, colores y encuadres desde las
                    herramientas Pro.
                  </p>
                  <Link
                    href="/mi-tienda/pro?tab=branding"
                    className="button primary"
                  >
                    Abrir identidad Pro <ArrowUpRight size={17} />
                  </Link>
                </div>
                <div
                  hidden={presentationTab !== "location"}
                  className="presentation-tab-panel form-stack"
                >
                  <label>
                    Dirección física (opcional)
                    <input
                      name="address"
                      value={address}
                      onChange={(event) => {
                        setAddress(event.target.value);
                        if (!event.target.value.trim()) setLocation(null);
                      }}
                      maxLength={250}
                    />
                  </label>
                  {address.trim() && (
                    <StoreLocationPicker
                      country={String(user.user_metadata?.country_code || "BO")}
                      value={location}
                      onChange={setLocation}
                    />
                  )}
                </div>
                <div
                  hidden={presentationTab !== "contact"}
                  className="presentation-tab-panel form-stack"
                >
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
                </div>
                <button className="button primary" disabled={busy}>
                  {busy ? "Guardando…" : "Guardar presentación"}
                </button>
              </form>
            </>
          )}
          {section === "products" && (
            <>
              <header className="seller-section-heading">
                <div>
                  <span className="eyebrow muted">CATÁLOGO E INVENTARIO</span>
                  <h1>Productos</h1>
                  <p>Publica, edita y consulta el estado de tus artículos.</p>
                </div>
              </header>
              {editing === null && (!quota || quota.remaining <= 0) ? (
                <section className="content-card form-stack">
                  <h2>
                    {quota
                      ? "Alcanzaste el cupo de tu plan"
                      : "Estamos consultando tu cupo"}
                  </h2>
                  <p>
                    {quota
                      ? "Administra tus publicaciones existentes o revisa las opciones de tu suscripción."
                      : "Actualiza el inventario antes de crear un producto."}
                  </p>
                  <Link className="button outlined" href="/mi-tienda/productos">
                    Volver a productos
                  </Link>
                  <Link className="text-link" href="/mi-tienda/suscripcion">
                    Consultar mi suscripción
                  </Link>
                </section>
              ) : editing !== undefined ? (
                <ProductEditor
                  key={editing?.id || "new"}
                  storeId={store.id}
                  product={editing || undefined}
                  onCancel={() => {
                    setEditing(undefined);
                    if (startNew) router.push("/mi-tienda/productos");
                  }}
                  onSaved={() => {
                    setEditing(undefined);
                    void load();
                    if (startNew) router.push("/mi-tienda/productos");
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
                        productos activos se publican automáticamente cuando tu
                        tienda está habilitada.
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
        </>
      )}
    </div>
  );
}
