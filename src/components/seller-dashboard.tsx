"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Store,
  Plus,
  Package,
  ArrowUpRight,
  Eye,
  EyeOff,
  MoreVertical,
  Pencil,
  Trash2,
  X,
  Share2,
  MessageCircle,
  ShoppingBag,
  Check,
  CheckCircle2,
  Crown,
  Building2,
  Globe,
  Handshake,
  Lock,
  MapPin,
  Palette,
  QrCode,
  Search,
  Truck,
  TriangleAlert,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { andeanCountries, money, currencyName } from "@/lib/types";
import {
  getCountryCarrierCopy,
  normalizeStoreDeliveryOptions,
} from "@/lib/delivery-modes";
import { requirePro } from "@/lib/pro-access";
import {
  uploadImage,
  deleteImage,
  deleteImageByUrl,
  type UploadedImage,
} from "@/lib/media";
import { useShop } from "./providers";
import { useSellerWorkspace } from "./seller-workspace";
import { ProductImage } from "./product-card";
import { ProductEditor } from "./product-editor";
import { Dialog } from "./dialog";
import { StoreDiscountCard } from "./store-discount-card";
import { SellerOnboarding } from "./seller-onboarding";
import { StoreShare } from "./store-share";
import { SellerOperationSummary } from "./seller-operation-summary";
import { ProIdentityPanel } from "./pro-store-editor";
import { ProPickupPoints } from "./pro-pickup-points";
import { SellerPaymentSettings } from "./seller-payment-settings";
import { SellerTypeManager } from "./seller-type-manager";
import {
  StoreLocationPicker,
  type StoreLocation,
} from "./store-location-picker";
export function SellerDashboard({
  section = "overview",
  startNew = false,
  initialTab = "general",
}: {
  section?: "overview" | "products" | "share" | "profile";
  startNew?: boolean;
  initialTab?: "general" | "identity" | "location" | "contact" | "payments";
}) {
  const { user, ready, notice } = useShop();
  const router = useRouter();
  const {
    store,
    products,
    quota,
    alerts,
    isPro,
    proLoading,
    loading,
    error,
    inventoryError,
    refresh: load,
  } = useSellerWorkspace();
  const [editing, setEditing] = useState<
    (typeof products)[number] | null | undefined
  >(startNew ? null : undefined);
  const [stockFilter, setStockFilter] = useState<"all" | "ok" | "low" | "out">("all");
  const [productQuery, setProductQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<string[] | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".inventory-row-menu")) return;
      setOpenMenuId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);
  useEffect(() => {
    if (section !== "products" || typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("stock");
    if (param === "low" || param === "out" || param === "ok") {
      setStockFilter(param);
    }
  }, [section]);
  const inventoryStats = useMemo(() => {
    const acc = { all: products.length, ok: 0, low: 0, out: 0 };
    for (const p of products) {
      const qty = p.variants?.length
        ? p.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0)
        : Number(p.stock || 0);
      if (qty <= 0) acc.out += 1;
      else if (qty <= 3) acc.low += 1;
      else acc.ok += 1;
    }
    return acc;
  }, [products]);
  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products.filter((p) => {
      const qty = p.variants?.length
        ? p.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0)
        : Number(p.stock || 0);
      if (stockFilter === "out" && qty > 0) return false;
      if (stockFilter === "low" && (qty <= 0 || qty > 3)) return false;
      if (stockFilter === "ok" && qty <= 3) return false;
      if (q && !(p.title || "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, stockFilter, productQuery]);
  useEffect(() => {
    setSelectedIds(new Set());
  }, [stockFilter, productQuery]);
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(products.map((p) => p.id));
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [products]);
  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedIds.has(p.id));
  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleSelectAll() {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
    }
  }
  async function toggleVisibility(ids: string[], visible: boolean) {
    const sb = getSupabase();
    if (!sb || !ids.length || actionBusy) return;
    setActionBusy(true);
    try {
      const { error: err } = await sb
        .from("products")
        .update({ is_visible: visible })
        .in("id", ids);
      if (err) {
        const msg = (err.message || "").toLowerCase();
        if (
          msg.includes("limit") ||
          msg.includes("quota") ||
          msg.includes("cupo") ||
          msg.includes("plan") ||
          msg.includes("máximo")
        ) {
          notice(
            "Superas el cupo de publicaciones activas de tu plan. Pausa otro producto o revisa Vendame Pro.",
            "error",
          );
        } else {
          notice(
            err.message || "No se pudo actualizar el estado del producto.",
            "error",
          );
        }
        return;
      }
      notice(
        ids.length === 1
          ? visible
            ? "Producto publicado."
            : "Producto pausado."
          : visible
            ? `${ids.length} productos publicados.`
            : `${ids.length} productos pausados.`,
        "success",
      );
      setSelectedIds(new Set());
      await load();
    } catch {
      notice("No se pudo actualizar el estado del producto.", "error");
    } finally {
      setActionBusy(false);
    }
  }
  async function confirmDeleteProducts(ids: string[]) {
    const sb = getSupabase();
    if (!sb || !ids.length || actionBusy) return;
    setActionBusy(true);
    let deleted = 0;
    let blocked = 0;
    let failed = 0;
    try {
      for (const id of ids) {
        const { error: err } = await sb.from("products").delete().eq("id", id);
        if (!err) {
          deleted += 1;
        } else if (err.code === "23503") {
          blocked += 1;
        } else {
          failed += 1;
        }
      }
      if (deleted > 0 && blocked === 0 && failed === 0) {
        notice(
          deleted === 1
            ? "Producto eliminado."
            : `${deleted} productos eliminados.`,
          "success",
        );
      } else if (deleted === 0 && blocked > 0) {
        notice(
          blocked === 1
            ? "No se puede eliminar porque tiene pedidos, órdenes u ofertas asociadas. Te recomendamos pausarlo."
            : "No se pudieron eliminar porque tienen pedidos, órdenes u ofertas asociadas. Te recomendamos pausarlos.",
          "error",
        );
      } else if (deleted > 0) {
        notice(
          `Se eliminaron ${deleted}. ${blocked + failed} no se pudieron eliminar (pueden tener pedidos u ofertas asociadas; puedes pausarlos).`,
          "error",
        );
      } else {
        notice("No se pudo eliminar el producto. Intenta nuevamente.", "error");
      }
      setDeleteTarget(null);
      setSelectedIds(new Set());
      await load();
    } catch {
      notice("No se pudo eliminar el producto. Intenta nuevamente.", "error");
    } finally {
      setActionBusy(false);
    }
  }
  const [busy, setBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [presentationTab, setPresentationTab] = useState<
    "general" | "identity" | "location" | "contact" | "payments"
  >(initialTab);
  useEffect(() => {
    setPresentationTab(initialTab);
  }, [initialTab]);
  const [address, setAddress] = useState(store?.physical_address || "");
  const [location, setLocation] = useState<StoreLocation | null>(
    typeof store?.latitude === "number" && typeof store?.longitude === "number"
      ? { latitude: store.latitude, longitude: store.longitude }
      : null,
  );
  const storeCountryCode = String(
    store?.country_code || user?.user_metadata?.country_code || "BO",
  ).toUpperCase();
  const [shippingScope, setShippingScope] = useState<
    "local" | "national" | "international"
  >(
    store?.shipping_scope === "local" ||
      store?.shipping_scope === "international"
      ? store.shipping_scope
      : "national",
  );
  const [shippingCountries, setShippingCountries] = useState<string[]>(() => {
    const raw = Array.isArray(store?.shipping_countries)
      ? (store.shipping_countries as string[]).map((c) =>
          String(c).toUpperCase(),
        )
      : [storeCountryCode];
    return [...new Set([storeCountryCode, ...raw])];
  });
  const [otherCountriesOpen, setOtherCountriesOpen] = useState(false);
  const [otherCountryPick, setOtherCountryPick] = useState("");
  const extraShippingCountriesCatalog = useMemo(
    () => [
      ["US", "Estados Unidos"],
      ["ES", "España"],
      ["PA", "Panamá"],
      ["CR", "Costa Rica"],
      ["GT", "Guatemala"],
      ["DO", "República Dominicana"],
      ["SV", "El Salvador"],
      ["HN", "Honduras"],
      ["NI", "Nicaragua"],
      ["CA", "Canadá"],
      ["GB", "Reino Unido"],
      ["FR", "Francia"],
      ["DE", "Alemania"],
      ["IT", "Italia"],
      ["PT", "Portugal"],
      ["CH", "Suiza"],
      ["NL", "Países Bajos"],
      ["JP", "Japón"],
      ["CN", "China"],
      ["AU", "Australia"],
    ] as const,
    [],
  );
  const mainCountryCodes = useMemo(
    () => new Set(andeanCountries.map((c) => c.code)),
    [],
  );
  const selectedExtraCountries = useMemo(
    () => shippingCountries.filter((code) => !mainCountryCodes.has(code)),
    [shippingCountries, mainCountryCodes],
  );
  const extraCountryName = (code: string) =>
    extraShippingCountriesCatalog.find(([c]) => c === code)?.[1] || code;
  const [deliveryOptions, setDeliveryOptions] = useState<string[]>(() =>
    normalizeStoreDeliveryOptions(store?.delivery_options as string[] | null),
  );
  const [deliveryWarning, setDeliveryWarning] = useState("");
  const [pickupPointsCount, setPickupPointsCount] = useState(0);
  useEffect(() => {
    if (!store?.id) {
      setPickupPointsCount(0);
      return;
    }
    let cancelled = false;
    void getSupabase()
      ?.from("store_pickup_points")
      .select("id", { count: "exact", head: true })
      .eq("store_id", store.id)
      .eq("is_active", true)
      .then(({ count }) => {
        if (!cancelled) setPickupPointsCount(Number(count || 0));
      });
    return () => {
      cancelled = true;
    };
  }, [store?.id, presentationTab]);
  const hasPhysicalOrPickup =
    Boolean(address.trim() && location) || pickupPointsCount > 0;
  useEffect(() => {
    if (hasPhysicalOrPickup) setDeliveryWarning("");
  }, [hasPhysicalOrPickup]);
  function toggleDeliveryOption(code: string) {
    setDeliveryWarning("");
    const requiresLocation = code === "store_pickup" || code === "pickup";
    if (
      requiresLocation &&
      !deliveryOptions.includes(code) &&
      !hasPhysicalOrPickup
    ) {
      setDeliveryWarning(
        "Necesitas agregar por lo menos un punto de recojo o una tienda física.",
      );
      return;
    }
    setDeliveryOptions((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((item) => item !== code)
          : prev
        : [...prev, code],
    );
  }
  useEffect(() => {
    if (!store) return;
    if (
      Array.isArray(store.delivery_options) &&
      store.delivery_options.length > 0
    ) {
      setDeliveryOptions(
        normalizeStoreDeliveryOptions(store.delivery_options as string[]),
      );
    }
  }, [store]);
  useEffect(() => {
    if (!store) return;
    const code = String(store.country_code || "BO").toUpperCase();
    setShippingScope(
      store.shipping_scope === "local" ||
        store.shipping_scope === "international"
        ? store.shipping_scope
        : "national",
    );
    const raw = Array.isArray(store.shipping_countries)
      ? (store.shipping_countries as string[]).map((c) =>
          String(c).toUpperCase(),
        )
      : [code];
    setShippingCountries([...new Set([code, ...raw])]);
  }, [store?.id, store?.shipping_scope, store?.shipping_countries, store?.country_code]);
  async function saveStore(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!store || busy) return;
    const form = new FormData(event.currentTarget);
    if (address.trim() && !location) {
      const msg =
        "Marca la ubicación de tu local antes de guardar la dirección.";
      setSaveError(msg);
      notice(msg);
      return;
    }
    setBusy(true);
    setSaveError("");
    setSaveMessage("");
    const uploads: { image: UploadedImage; kind: "profiles" | "products" }[] =
      [];
    let saved = false;
    try {
      const value = (name: string) =>
        String(form.get(name) || "").trim() || null;
      if (isPro) {
        await requirePro();
        const previousLogoUrl = store.logo_url || null;
        const previousBannerUrl = store.banner_url || null;
        let logoUrl = previousLogoUrl;
        let bannerUrl = previousBannerUrl;
        for (const kind of ["logo", "banner"] as const) {
          const file = form.get(kind) as File | null;
          if (file?.size) {
            const mediaKind = kind === "logo" ? "profiles" : "products";
            const image = await uploadImage(file, mediaKind);
            uploads.push({ image, kind: mediaKind });
            if (kind === "logo") logoUrl = image.url;
            else bannerUrl = image.url;
          }
        }
        const { error: rpcError } = await getSupabase()!.rpc(
          "update_my_store_pro_profile",
          {
            p_name: value("name") || store.name,
            p_description: value("description") || store.description,
            p_city: value("city") || store.city,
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
            p_primary_color:
              value("primary_color") || store.brand_primary_color || "#6D4AFF",
            p_accent_color:
              value("accent_color") || store.brand_accent_color || "#EEE9FF",
            p_emphasis_color:
              value("emphasis_color") ||
              store.brand_emphasis_color ||
              "#6D4AFF",
            p_banner_position_y: Number(
              form.get("banner_position_y") ?? store.banner_position_y ?? 0,
            ),
            p_logo_position_x: Number(
              form.get("logo_position_x") ?? store.logo_position_x ?? 0,
            ),
            p_logo_position_y: Number(
              form.get("logo_position_y") ?? store.logo_position_y ?? 0,
            ),
            p_logo_url: logoUrl,
            p_banner_url: bannerUrl,
          },
        );
        if (rpcError) throw rpcError;
        if (previousLogoUrl && logoUrl && previousLogoUrl !== logoUrl) {
          void deleteImageByUrl(previousLogoUrl, "profiles");
        }
        if (previousBannerUrl && bannerUrl && previousBannerUrl !== bannerUrl) {
          void deleteImageByUrl(previousBannerUrl, "products");
        }
      } else {
        const { error: rpcError } = await getSupabase()!.rpc(
          "update_my_store_profile",
          {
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
          },
        );
        if (rpcError) throw rpcError;
      }
      const needsLocationOption =
        deliveryOptions.includes("store_pickup") ||
        deliveryOptions.includes("pickup");
      const willHavePhysical = Boolean(value("address") && location);
      if (needsLocationOption && !willHavePhysical && pickupPointsCount === 0) {
        const msg =
          "Necesitas agregar por lo menos un punto de recojo o una tienda física.";
        setDeliveryWarning(msg);
        setSaveError(msg);
        notice(msg, "error");
        setBusy(false);
        return;
      }
      const nextShippingCountries =
        shippingScope === "international"
          ? [...new Set([storeCountryCode, ...shippingCountries])]
          : [storeCountryCode];
      const { error: shippingError } = await getSupabase()!
        .from("stores")
        .update({
          shipping_scope: shippingScope,
          shipping_countries: nextShippingCountries,
          delivery_options: deliveryOptions,
        })
        .eq("id", store.id);
      if (shippingError) throw shippingError;
      saved = true;
      const okMsg = "Configuración de tu tienda actualizada.";
      setSaveMessage(okMsg);
      notice(okMsg);
      await load();
    } catch {
      if (!saved && uploads.length) {
        await Promise.all(
          uploads.map(({ image, kind }) =>
            deleteImage(image, kind).catch(() => {}),
          ),
        );
      }
      const errMsg = isPro
        ? "No se pudo guardar. Revisa los datos, enlaces y tu suscripción vigente."
        : "No se pudo guardar la configuración de tu tienda. Revisa los enlaces.";
      setSaveError(errMsg);
      notice(errMsg);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="seller-dashboard-page">
      {!ready || (loading && !store) ? (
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
                <div className="seller-heading-actions">
                  <Link
                    className="button primary"
                    href="/mi-tienda/productos/nuevo"
                  >
                    Crear producto
                  </Link>
                  <Link
                    className="button outlined"
                    href="/mi-tienda/vista-previa"
                  >
                    <Eye size={17} />
                    Vista previa de mi tienda
                  </Link>
                </div>
              </header>
              <SellerOperationSummary currency={store.currency_code} />
              <section
                className="seller-quick-actions-section"
                aria-label="Acciones rápidas"
              >
                <div className="seller-quick-actions-head">
                  <h2>Acciones rápidas</h2>
                  <p>Atiende primero lo que requiere tu confirmación o envío.</p>
                </div>
                <div className="seller-pending-strip">
                  <Link
                    href="/mi-tienda/ventas?tab=requests"
                    className={`seller-pending-card${alerts.paidWaitingConfirm > 0 ? " is-paid" : alerts.pendingRequests > 0 ? " is-alert" : ""}`}
                  >
                    <span className="seller-pending-icon">
                      <CheckCircle2 size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <small>Pagos y órdenes por confirmar</small>
                      <strong>{alerts.pendingRequests}</strong>
                      <span>
                        {alerts.paidWaitingConfirm > 0
                          ? `${alerts.paidWaitingConfirm} pago(s) enviado(s) por verificar`
                          : alerts.pendingRequests > 0
                            ? "Órdenes pendientes de confirmación"
                            : "Sin pagos ni órdenes pendientes"}
                      </span>
                    </div>
                  </Link>
                  <Link
                    href="/mi-tienda/ventas?tab=orders&filtro=pending_ship"
                    className={`seller-pending-card${alerts.pendingShipment > 0 ? " is-alert" : ""}`}
                  >
                    <span className="seller-pending-icon">
                      <Truck size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <small>Pedidos por enviar</small>
                      <strong>{alerts.pendingShipment}</strong>
                      <span>
                        {alerts.pendingShipment > 0
                          ? "Requieren registrar envío o entrega"
                          : "Todos los envíos al día"}
                      </span>
                    </div>
                  </Link>
                  <Link
                    href={
                      alerts.openDisputes === 1 && alerts.firstDisputeOrderId
                        ? `/mi-tienda/ventas/${alerts.firstDisputeOrderId}`
                        : "/mi-tienda/ventas?tab=orders&filtro=disputed"
                    }
                    className={`seller-pending-card${alerts.openDisputes > 0 ? " is-danger" : ""}`}
                  >
                    <span className="seller-pending-icon">
                      <TriangleAlert size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <small>Reclamos abiertos</small>
                      <strong>{alerts.openDisputes}</strong>
                      <span>
                        {alerts.openDisputes > 0
                          ? "Requieren atención o acuerdo"
                          : "Sin reclamos activos"}
                      </span>
                    </div>
                  </Link>
                </div>
              </section>
              {(() => {
                const used = quota?.used ?? 0;
                const limit = quota?.limit ?? 0;
                const remaining = quota?.remaining ?? 0;
                const pct =
                  limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                const donutTone =
                  pct >= 100 ? "is-full" : pct >= 80 ? "is-warn" : "";
                return (
                  <div className="seller-overview-stats seller-overview-stats-3">
                    <div>
                      <small>Productos en tu catálogo</small>
                      <strong>{inventoryError ? "—" : products.length}</strong>
                    </div>
                    <div>
                      <small>Sin existencias</small>
                      <strong>
                        {inventoryError
                          ? "—"
                          : products.filter((product) => product.stock === 0)
                              .length}
                      </strong>
                    </div>
                    <div className="seller-quota-donut-card">
                      <div
                        className={`seller-quota-donut ${donutTone}`}
                        style={
                          {
                            "--quota-pct": `${pct}%`,
                          } as React.CSSProperties
                        }
                        aria-hidden="true"
                      >
                        <span>{quota ? `${pct}%` : "—"}</span>
                      </div>
                      <div className="seller-quota-donut-copy">
                        <small>Cupo disponible</small>
                        <strong>
                          {inventoryError
                            ? "—"
                            : quota
                              ? `${remaining} de ${limit}`
                              : "Por consultar"}
                        </strong>
                        {quota && (
                          <span className="seller-quota-sub">
                            {used} publicados · {limit} máximo
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
              {!products.length && (
                <section className="seller-start-card">
                  <span className="seller-start-symbol">
                    <Package size={36} />
                  </span>
                  <div>
                    <span className="eyebrow muted">
                      TU CATÁLOGO EMPIEZA AQUÍ
                    </span>
                    <h2>Publica tu primer producto</h2>
                    <p>
                      Añade fotos, precio y existencias. Revisa el estado de
                      cada publicación desde Productos.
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
              )}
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
                  Revisar configuración de mi tienda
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
              <StoreShare
                storeId={store.id}
                name={store.name}
                isPro={isPro}
                logoUrl={store.logo_url}
              />
            </>
          )}
          {section === "profile" && (
            <div className="settings-shell">
              <header className="seller-section-heading settings-page-heading">
                <div>
                  <span className="eyebrow muted">PANEL DE NEGOCIO</span>
                  <h1>Configuración de mi tienda</h1>
                  <p>
                    Administra la información, marca, ubicaciones, cobros y
                    canales de tu negocio.
                  </p>
                </div>
                <Link
                  href="/mi-tienda/vista-previa"
                  className="button outlined"
                >
                  <Eye size={17} />
                  Vista previa
                </Link>
              </header>
              <nav
                className="presentation-tabs is-settings-tabs"
                aria-label="Secciones de configuración"
              >
                {(
                  [
                    ["general", "General", Store, false],
                    ["identity", "Marca", Palette, true],
                    ["location", "Ubicación y recojo", MapPin, false],
                    ["payments", "Métodos de pago", QrCode, false],
                    ["contact", "Contacto", MessageCircle, false],
                  ] as const
                ).map(([value, label, Icon, proOnly]) => {
                  const active = presentationTab === value;
                  return (
                    <button
                      type="button"
                      key={value}
                      className={`presentation-tab-pill${active ? " is-active" : ""}`}
                      aria-label={label}
                      title={label}
                      aria-pressed={active}
                      onClick={() => setPresentationTab(value)}
                    >
                      <Icon size={17} aria-hidden="true" />
                      {active && (
                        <span className="presentation-tab-label">{label}</span>
                      )}
                      {proOnly &&
                        (isPro ? (
                          <Crown
                            size={13}
                            className="presentation-tab-badge"
                            aria-hidden="true"
                          />
                        ) : (
                          <Lock
                            size={13}
                            className="presentation-tab-badge"
                            aria-hidden="true"
                          />
                        ))}
                    </button>
                  );
                })}
              </nav>

              <form
                className={`content-card form-stack settings-main-card${
                  presentationTab === "identity" && isPro
                    ? " is-brand-studio"
                    : ""
                }${presentationTab === "payments" ? " is-transparent-host" : ""}`}
                onSubmit={saveStore}
              >
                {saveError && (
                  <p className="field-error" role="alert">
                    {saveError}
                  </p>
                )}
                {saveMessage && (
                  <p className="form-status form-success" role="status">
                    {saveMessage}
                  </p>
                )}
                <div
                  hidden={presentationTab !== "general"}
                  className="presentation-tab-panel form-stack"
                >
                  <div className="settings-section-head">
                    <span className="settings-section-icon" aria-hidden="true">
                      <Store size={19} />
                    </span>
                    <div>
                      <h2>Información general</h2>
                      <p>
                        Define la descripción y novedad que verán tus
                        compradores al entrar a tu tienda.
                      </p>
                    </div>
                  </div>
                  <div className="settings-readonly-banner">
                    <div>
                      <small>Moneda del catálogo</small>
                      <strong>
                        {store.currency_code} ·{" "}
                        {currencyName(store.currency_code)}
                      </strong>
                    </div>
                    <span className="settings-readonly-hint">
                      Divisa de tus precios. La suscripción Pro se elige aparte.
                    </span>
                  </div>
                  <div className="settings-fields-grid">
                    <label className="settings-field-full">
                      Descripción de tu tienda
                      <textarea
                        name="description"
                        defaultValue={store.description}
                        rows={4}
                        minLength={20}
                        maxLength={600}
                        placeholder="Cuenta qué vendes, horarios de atención y qué hace especial a tu negocio."
                        required
                      />
                    </label>
                    <label className="settings-field-full">
                      Novedad pública (opcional)
                      <input
                        name="public_status"
                        defaultValue={store.public_status}
                        placeholder="Ej. Envíos gratis esta semana en compras mayores a Bs 200"
                        maxLength={300}
                      />
                    </label>
                  </div>
                </div>

                <div
                  hidden={presentationTab !== "identity"}
                  className="presentation-tab-panel form-stack"
                >
                  {proLoading && !isPro ? (
                    <p role="status">Verificando tu suscripción…</p>
                  ) : isPro ? (
                    <ProIdentityPanel
                      store={store}
                      products={products}
                      busy={busy}
                    />
                  ) : (
                    <div className="pro-locked-panel pro-locked-inline">
                      <div className="pro-locked-head">
                        <span className="pro-locked-icon">
                          <Palette size={22} aria-hidden="true" />
                        </span>
                        <div>
                          <span className="pro-pill">
                            <Lock size={11} aria-hidden="true" />
                            Disponible en Pro
                          </span>
                          <h2>Personaliza la marca de tu tienda</h2>
                        </div>
                      </div>
                      <p>
                        Con Vendame Pro desbloqueas las subsecciones de imagen
                        de marca directamente aquí, igual que en la app móvil:
                      </p>
                      <ul className="pro-locked-list">
                        <li>Logo y banner de portada con ajuste de encuadre</li>
                        <li>
                          Colores propios para encabezado, fondo y acentos de tu
                          tienda
                        </li>
                        <li>Edición de nombre y ciudad visibles al público</li>
                      </ul>
                      <div className="pro-locked-actions">
                        <Link
                          href="/mi-tienda/suscripcion"
                          className="button primary"
                        >
                          Activar Vendame Pro
                        </Link>
                        <Link href="/pro" className="button outlined">
                          Conocer beneficios
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

                <div
                  hidden={presentationTab !== "location"}
                  className="presentation-tab-panel form-stack"
                >
                  <div className="settings-section-head">
                    <span className="settings-section-icon" aria-hidden="true">
                      <MapPin size={19} />
                    </span>
                    <div>
                      <h2>Ubicación principal</h2>
                      <p>
                        Si tienes tienda física o punto de entrega fijo, escribe
                        tu dirección y marca el punto exacto en el mapa.
                      </p>
                    </div>
                  </div>
                  <label>
                    Dirección física (opcional)
                    <input
                      name="address"
                      value={address}
                      placeholder="Ej. Av. Ballivián 1234, Calacoto"
                      onChange={(event) => {
                        setAddress(event.target.value);
                        if (!event.target.value.trim()) setLocation(null);
                      }}
                      maxLength={250}
                    />
                  </label>
                  {presentationTab === "location" && (
                    <StoreLocationPicker
                      country={String(user.user_metadata?.country_code || "BO")}
                      value={location}
                      onChange={setLocation}
                    />
                  )}
                  <div className="shipping-coverage-box settings-subpanel">
                    <div className="settings-subpanel-head">
                      <Truck size={17} aria-hidden="true" />
                      <div>
                        <h3>Alcance de envíos de tu tienda</h3>
                        <p className="field-hint" style={{ margin: 0 }}>
                          Define a qué zonas realizas envíos para mostrarte a
                          compradores de tu cobertura.
                        </p>
                      </div>
                    </div>
                    <label>
                      Cobertura de envíos
                      <select
                        name="shipping_scope"
                        value={shippingScope}
                        onChange={(e) =>
                          setShippingScope(
                            e.target.value as
                              | "local"
                              | "national"
                              | "international",
                          )
                        }
                      >
                        <option value="local">
                          Solo local ({store.city || "mi ciudad"})
                        </option>
                        <option value="national">
                          Nacional (todo{" "}
                          {andeanCountries.find((c) => c.code === storeCountryCode)
                            ?.name || storeCountryCode}
                          )
                        </option>
                        <option value="international">
                          Internacional (países seleccionados)
                        </option>
                      </select>
                    </label>
                    {shippingScope === "international" && (
                      <div className="shipping-countries-pills-wrap">
                        <span className="shipping-countries-label">
                          Países donde realizas envíos
                        </span>
                        <div className="payment-method-chips">
                          {andeanCountries.map((c) => {
                            const isOrigin = c.code === storeCountryCode;
                            const active =
                              isOrigin || shippingCountries.includes(c.code);
                            return (
                              <button
                                key={c.code}
                                type="button"
                                disabled={isOrigin}
                                aria-pressed={active}
                                className={`payment-method-chip${active ? " is-active" : ""}`}
                                onClick={() => {
                                  if (isOrigin) return;
                                  setShippingCountries((current) =>
                                    current.includes(c.code)
                                      ? current.filter((x) => x !== c.code)
                                      : [...new Set([...current, c.code])],
                                  );
                                }}
                              >
                                <span>
                                  {c.name}
                                  {isOrigin ? " (origen)" : ""}
                                </span>
                                {active && <Check size={14} aria-hidden="true" />}
                              </button>
                            );
                          })}
                          {selectedExtraCountries.map((code) => (
                            <button
                              key={code}
                              type="button"
                              aria-pressed={true}
                              className="payment-method-chip is-active"
                              onClick={() =>
                                setShippingCountries((current) =>
                                  current.filter((x) => x !== code),
                                )
                              }
                              title="Quitar país"
                            >
                              <Globe size={14} aria-hidden="true" />
                              <span>{extraCountryName(code)}</span>
                              <X size={13} aria-hidden="true" />
                            </button>
                          ))}
                          <button
                            type="button"
                            className={`payment-method-chip${otherCountriesOpen ? " is-active" : ""}`}
                            aria-expanded={otherCountriesOpen}
                            onClick={() =>
                              setOtherCountriesOpen((cur) => !cur)
                            }
                          >
                            <Globe size={14} aria-hidden="true" />
                            <span>Otros</span>
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </div>

                        {otherCountriesOpen && (
                          <div className="other-countries-picker">
                            <select
                              aria-label="Seleccionar otro país"
                              value={otherCountryPick}
                              onChange={(e) =>
                                setOtherCountryPick(e.target.value)
                              }
                            >
                              <option value="">
                                Elige un país para agregar…
                              </option>
                              {extraShippingCountriesCatalog
                                .filter(
                                  ([code]) =>
                                    !shippingCountries.includes(code),
                                )
                                .map(([code, label]) => (
                                  <option key={code} value={code}>
                                    {label}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              className="button outlined small"
                              disabled={!otherCountryPick}
                              onClick={() => {
                                if (!otherCountryPick) return;
                                setShippingCountries((current) => [
                                  ...new Set([...current, otherCountryPick]),
                                ]);
                                setOtherCountryPick("");
                              }}
                            >
                              <Plus size={14} aria-hidden="true" />
                              Agregar
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="settings-subpanel">
                    <div className="settings-subpanel-head">
                      <Handshake size={17} aria-hidden="true" />
                      <div>
                        <h3>Modalidades de entrega que ofreces</h3>
                        <p className="field-hint" style={{ margin: 0 }}>
                          El cliente elegirá entre estas opciones en el
                          checkout. El pago en efectivo o contra entrega solo se
                          habilita para recojo, encuentro o delivery local.
                        </p>
                      </div>
                    </div>
                    <div className="payment-method-chips">
                      {(() => {
                        const carrierCopy =
                          getCountryCarrierCopy(storeCountryCode);
                        return (
                          [
                            ["local_delivery", "Delivery local", MapPin],
                            [
                              "store_pickup",
                              "Recojo en tienda / punto",
                              Store,
                            ],
                            ["pickup", "Encuentro en persona", Handshake],
                            ["carrier_home", carrierCopy.homeLabel, Truck],
                            [
                              "carrier_agency",
                              carrierCopy.agencyLabel,
                              Building2,
                            ],
                          ] as const
                        ).map(([code, label, Icon]) => {
                          const active = deliveryOptions.includes(code);
                          return (
                            <button
                              key={code}
                              type="button"
                              className={`payment-method-chip${active ? " is-active" : ""}`}
                              aria-pressed={active}
                              onClick={() => toggleDeliveryOption(code)}
                            >
                              <Icon size={16} aria-hidden="true" />
                              <span>{label}</span>
                              {active && <Check size={14} aria-hidden="true" />}
                            </button>
                          );
                        });
                      })()}
                    </div>
                    {(() => {
                      const carrierCopy =
                        getCountryCarrierCopy(storeCountryCode);
                      const feedbackItems: Array<{
                        code: string;
                        title: string;
                        detail: string;
                      }> = [
                        {
                          code: "local_delivery",
                          title: "Delivery local",
                          detail:
                            "Entrega en tu misma ciudad; el comprador ingresa su dirección y puede pagar en efectivo o anticipado.",
                        },
                        {
                          code: "store_pickup",
                          title: "Recojo en tienda / punto",
                          detail:
                            "El comprador verá tu local físico o puntos de recojo registrados en el checkout y seguimiento.",
                        },
                        {
                          code: "pickup",
                          title: "Encuentro en persona",
                          detail:
                            "Acuerdan punto y horario en el chat; permite pago en efectivo contra entrega.",
                        },
                        {
                          code: "carrier_home",
                          title: carrierCopy.homeLabel,
                          detail:
                            "Envío puerta a puerta a otra ciudad; el comprador ingresa su dirección exacta (solo pago anticipado).",
                        },
                        {
                          code: "carrier_agency",
                          title: carrierCopy.agencyLabel,
                          detail:
                            "El comprador verá un aviso claro de que retira en terminal/agencia (no llega a domicilio) y solo admite pago anticipado.",
                        },
                      ].filter((item) => deliveryOptions.includes(item.code));
                      if (!feedbackItems.length) return null;
                      return (
                        <ul
                          className="delivery-mode-feedback-list"
                          aria-live="polite"
                        >
                          {feedbackItems.map((item) => (
                            <li key={item.code}>
                              <strong>{item.title}:</strong> {item.detail}
                            </li>
                          ))}
                        </ul>
                      );
                    })()}
                    {deliveryWarning && (
                      <div
                        className="editor-image-alert is-dismissible"
                        role="alert"
                      >
                        <span>{deliveryWarning}</span>
                        <button
                          type="button"
                          className="editor-image-alert-close"
                          aria-label="Cerrar aviso"
                          onClick={() => setDeliveryWarning("")}
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  hidden={presentationTab !== "contact"}
                  className="presentation-tab-panel form-stack"
                >
                  <div className="settings-section-head">
                    <span className="settings-section-icon" aria-hidden="true">
                      <MessageCircle size={19} />
                    </span>
                    <div>
                      <h2>Canales de contacto y redes</h2>
                      <p>
                        Los enlaces que completes aparecerán como accesos
                        directos en tu tienda pública.
                      </p>
                    </div>
                  </div>
                  <div className="settings-social-grid">
                    {(
                      [
                        [
                          "instagram",
                          "Instagram",
                          store.instagram_url,
                          "https://instagram.com/tu_tienda",
                        ],
                        [
                          "facebook",
                          "Facebook",
                          store.facebook_url,
                          "https://facebook.com/tu_tienda",
                        ],
                        [
                          "tiktok",
                          "TikTok",
                          store.tiktok_url,
                          "https://tiktok.com/@tu_tienda",
                        ],
                        [
                          "whatsapp",
                          "WhatsApp",
                          store.whatsapp_url,
                          "https://wa.me/591...",
                        ],
                        [
                          "website",
                          "Sitio web",
                          store.website_url,
                          "https://tutienda.com",
                        ],
                      ] as const
                    ).map(([name, label, value, placeholder]) => (
                      <label key={name}>
                        {label}
                        <input
                          name={name}
                          defaultValue={value}
                          type="url"
                          placeholder={placeholder}
                          maxLength={500}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div
                  hidden={presentationTab !== "payments"}
                  className="presentation-tab-panel"
                >
                  {presentationTab === "payments" && (
                    <SellerPaymentSettings
                      store={store}
                      onSaved={load}
                      onOpenSellerType={() => {
                        setPresentationTab("general");
                        requestAnimationFrame(() => {
                          document
                            .getElementById("tipo-de-vendedor")
                            ?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            });
                        });
                      }}
                    />
                  )}
                </div>

                {!(presentationTab === "identity" && !isPro) &&
                  presentationTab !== "payments" && (
                  <div className="presentation-save-bar">
                    <span className="settings-save-hint">
                      Los cambios se aplican al instante en tu tienda pública.
                    </span>
                    <button className="button primary" disabled={busy}>
                      {busy ? "Guardando…" : "Guardar cambios"}
                    </button>
                  </div>
                )}
              </form>

              {presentationTab === "general" && (
                <div id="tipo-de-vendedor" className="pro-subsection-block">
                  <SellerTypeManager
                    store={store}
                    isPro={isPro}
                    onUpdated={load}
                  />
                </div>
              )}

              {presentationTab === "location" && (
                <div id="puntos-de-recojo" className="pro-subsection-block">
                  {proLoading && !isPro ? (
                    <section className="content-card">
                      <p role="status">Verificando puntos de recojo…</p>
                    </section>
                  ) : isPro ? (
                    <ProPickupPoints storeId={store.id} />
                  ) : (
                    <section className="content-card pro-locked-panel">
                      <div className="pro-locked-head">
                        <span className="pro-locked-icon">
                          <MapPin size={22} aria-hidden="true" />
                        </span>
                        <div>
                          <span className="pro-pill">
                            <Lock size={11} aria-hidden="true" />
                            Disponible en Pro
                          </span>
                          <h2>Puntos de recojo</h2>
                        </div>
                      </div>
                      <p>
                        Agrega hasta 10 ubicaciones con instrucciones para que
                        tus compradores coordinen la entrega en tu ciudad.
                      </p>
                      <div className="pro-locked-actions">
                        <Link
                          href="/mi-tienda/suscripcion"
                          className="button primary"
                        >
                          Activar Vendame Pro
                        </Link>
                        <Link href="/pro" className="button outlined">
                          Conocer beneficios
                        </Link>
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
          {section === "products" && (
            <>
              <header className="seller-section-heading">
                <div>
                  <span className="eyebrow muted">CATÁLOGO E INVENTARIO</span>
                  <h1>Productos</h1>
                  <p>Publica, edita y consulta el estado de tus artículos.</p>
                </div>
                {editing === undefined && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={!quota || quota.remaining <= 0}
                    onClick={() => setEditing(null)}
                  >
                    <Plus size={17} aria-hidden="true" />
                    Crear producto
                  </button>
                )}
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
                  variantLimit={quota?.variant_limit ?? (isPro ? 4 : 2)}
                  imageLimit={quota?.image_limit ?? (isPro ? 5 : 3)}
                  variantImageLimit={quota?.variant_image_limit ?? (isPro ? 2 : 1)}
                  isPro={isPro}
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
                  <StoreDiscountCard
                    storeId={store.id}
                    initialPercent={Number(store.store_discount_percent || 0)}
                    initialKind={
                      store.store_discount_kind === "offer" ? "offer" : "discount"
                    }
                    onSaved={() => void load()}
                  />
                  <div className="section-title">
                    <div>
                      <h2>Mis productos</h2>
                      <p className="section-description">
                        {quota
                          ? `${quota.used} de ${quota.limit} publicaciones utilizadas`
                          : "Consulta tu inventario"}
                      </p>
                    </div>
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
                        productos activos se publican automáticamente en tu
                        tienda.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="orders-toolbar inventory-toolbar">
                        <div
                          className="orders-filter-tabs"
                          role="tablist"
                          aria-label="Filtrar productos por stock"
                        >
                          {(
                            [
                              ["all", "Todos", inventoryStats.all, false],
                              ["ok", "En stock", inventoryStats.ok, false],
                              [
                                "low",
                                "Stock bajo (≤ 3)",
                                inventoryStats.low,
                                inventoryStats.low > 0,
                              ],
                              [
                                "out",
                                "Agotados",
                                inventoryStats.out,
                                inventoryStats.out > 0,
                              ],
                            ] as const
                          ).map(([key, label, count, alert]) => (
                            <button
                              key={key}
                              type="button"
                              role="tab"
                              aria-selected={stockFilter === key}
                              className={`orders-filter-tab${stockFilter === key ? " is-active" : ""}${alert ? " has-alert" : ""}`}
                              onClick={() => setStockFilter(key)}
                            >
                              <span>{label}</span>
                              <b>{count}</b>
                            </button>
                          ))}
                        </div>
                        <label className="orders-search-box">
                          <Search size={15} aria-hidden="true" />
                          <input
                            type="search"
                            value={productQuery}
                            onChange={(e) => setProductQuery(e.target.value)}
                            placeholder="Buscar producto…"
                            aria-label="Buscar producto"
                          />
                        </label>
                      </div>

                      {!filteredProducts.length ? (
                        <div className="empty-state" data-empty-kind="catalog">
                          <h3>Sin productos en este filtro</h3>
                          <p>Prueba otra opción de stock o limpia la búsqueda.</p>
                          <button
                            type="button"
                            className="button outlined small"
                            onClick={() => {
                              setStockFilter("all");
                              setProductQuery("");
                            }}
                          >
                            Mostrar todos
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="inventory-select-bar">
                            <label className="inventory-select-all">
                              <input
                                type="checkbox"
                                checked={allFilteredSelected}
                                onChange={toggleSelectAll}
                                disabled={actionBusy}
                              />
                              <span>
                                {selectedIds.size > 0
                                  ? `${selectedIds.size} ${selectedIds.size === 1 ? "seleccionado" : "seleccionados"}`
                                  : `Seleccionar todos (${filteredProducts.length})`}
                              </span>
                            </label>
                            {selectedIds.size > 0 && (
                              <div
                                className="inventory-bulk-bar"
                                role="region"
                                aria-label="Acciones en lote"
                              >
                                <div className="inventory-bulk-actions">
                                  <button
                                    type="button"
                                    className="button outlined small"
                                    disabled={actionBusy}
                                    onClick={() =>
                                      void toggleVisibility(
                                        [...selectedIds],
                                        true,
                                      )
                                    }
                                  >
                                    <Eye size={14} aria-hidden="true" />
                                    Publicar
                                  </button>
                                  <button
                                    type="button"
                                    className="button outlined small"
                                    disabled={actionBusy}
                                    onClick={() =>
                                      void toggleVisibility(
                                        [...selectedIds],
                                        false,
                                      )
                                    }
                                  >
                                    <EyeOff size={14} aria-hidden="true" />
                                    Pausar
                                  </button>
                                  <button
                                    type="button"
                                    className="button outlined small is-danger"
                                    disabled={actionBusy}
                                    onClick={() =>
                                      setDeleteTarget([...selectedIds])
                                    }
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                    Eliminar
                                  </button>
                                  <button
                                    type="button"
                                    className="text-link inventory-bulk-clear"
                                    disabled={actionBusy}
                                    onClick={() => setSelectedIds(new Set())}
                                  >
                                    <X size={14} aria-hidden="true" />
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="inventory-list">
                            {filteredProducts.map((p) => {
                              const hasVariants = Boolean(p.variants?.length);
                              const qty = hasVariants
                                ? p.variants!.reduce(
                                    (sum, v) => sum + Number(v.stock || 0),
                                    0,
                                  )
                                : Number(p.stock || 0);
                              const stockTone =
                                qty <= 0 ? "out" : qty <= 3 ? "low" : "ok";
                              const stockLabel =
                                qty <= 0
                                  ? "Agotado"
                                  : qty <= 3
                                    ? `Stock bajo · ${qty} ${qty === 1 ? "ud." : "uds."}`
                                    : `En stock · ${qty} uds.`;
                              const isSelected = selectedIds.has(p.id);
                              return (
                                <article
                                  className={`inventory-row is-stock-${stockTone}${!p.visible ? " is-paused" : ""}${isSelected ? " is-selected" : ""}`}
                                  key={p.id}
                                >
                                  <label className="inventory-row-check">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      disabled={actionBusy}
                                      onChange={() => toggleSelect(p.id)}
                                      aria-label={`Seleccionar ${p.title}`}
                                    />
                                  </label>
                                  <ProductImage
                                    src={p.images[0]}
                                    alt={p.title}
                                  />
                                  <div className="inventory-row-body">
                                    <h3>{p.title}</h3>
                                    <div className="inventory-row-meta">
                                      <strong className="inventory-row-price">
                                        {money(p.price, store.currency_code)}
                                      </strong>
                                      {hasVariants && (
                                        <span className="inventory-row-variants">
                                          · {p.variants!.length}{" "}
                                          {p.variants!.length === 1
                                            ? "variante"
                                            : "variantes"}
                                        </span>
                                      )}
                                    </div>
                                    <div className="inventory-row-badges">
                                      <span
                                        className={`stock-semaphore is-${stockTone}`}
                                        aria-label={stockLabel}
                                      >
                                        <i aria-hidden="true" />
                                        {stockLabel}
                                      </span>
                                      <span
                                        className={`publication-status ${!p.visible ? "status-paused" : `status-${p.moderation}`}`}
                                      >
                                        {!p.visible
                                          ? "Pausado"
                                          : p.moderation === "approved"
                                            ? "Publicado"
                                            : p.moderation === "rejected"
                                              ? "Rechazado"
                                              : "En revisión"}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="inventory-row-actions">
                                    <button
                                      type="button"
                                      className="button outlined small"
                                      disabled={actionBusy}
                                      onClick={() =>
                                        void toggleVisibility(
                                          [p.id],
                                          !p.visible,
                                        )
                                      }
                                      title={
                                        p.visible
                                          ? "Pausar publicación"
                                          : "Publicar producto"
                                      }
                                    >
                                      {p.visible ? (
                                        <EyeOff size={14} aria-hidden="true" />
                                      ) : (
                                        <Eye size={14} aria-hidden="true" />
                                      )}
                                      {p.visible ? "Pausar" : "Publicar"}
                                    </button>
                                    <button
                                      type="button"
                                      className="button outlined small"
                                      disabled={actionBusy}
                                      onClick={() => setEditing(p)}
                                    >
                                      <Pencil size={14} aria-hidden="true" />
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      className="button outlined small is-danger is-icon-only"
                                      disabled={actionBusy}
                                      onClick={() => setDeleteTarget([p.id])}
                                      aria-label={`Eliminar ${p.title}`}
                                      title="Eliminar producto"
                                    >
                                      <Trash2 size={14} aria-hidden="true" />
                                    </button>
                                  </div>
                                  <div className="inventory-row-menu">
                                    <button
                                      type="button"
                                      className="inventory-row-menu-trigger"
                                      disabled={actionBusy}
                                      aria-label={`Más acciones para ${p.title}`}
                                      aria-haspopup="menu"
                                      aria-expanded={openMenuId === p.id}
                                      onClick={() =>
                                        setOpenMenuId((cur) =>
                                          cur === p.id ? null : p.id,
                                        )
                                      }
                                    >
                                      <MoreVertical
                                        size={18}
                                        aria-hidden="true"
                                      />
                                    </button>
                                    {openMenuId === p.id && (
                                      <div
                                        className="inventory-row-dropdown"
                                        role="menu"
                                      >
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            setEditing(p);
                                          }}
                                        >
                                          <Pencil
                                            size={15}
                                            aria-hidden="true"
                                          />
                                          Editar
                                        </button>
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            void toggleVisibility(
                                              [p.id],
                                              !p.visible,
                                            );
                                          }}
                                        >
                                          {p.visible ? (
                                            <EyeOff
                                              size={15}
                                              aria-hidden="true"
                                            />
                                          ) : (
                                            <Eye
                                              size={15}
                                              aria-hidden="true"
                                            />
                                          )}
                                          {p.visible ? "Pausar" : "Publicar"}
                                        </button>
                                        <button
                                          type="button"
                                          role="menuitem"
                                          className="is-danger"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            setDeleteTarget([p.id]);
                                          }}
                                        >
                                          <Trash2
                                            size={15}
                                            aria-hidden="true"
                                          />
                                          Eliminar
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                          <Dialog
                            open={Boolean(deleteTarget?.length)}
                            onClose={() => !actionBusy && setDeleteTarget(null)}
                            busy={actionBusy}
                            title={
                              deleteTarget && deleteTarget.length > 1
                                ? `Eliminar ${deleteTarget.length} productos`
                                : "Eliminar producto"
                            }
                          >
                            <div className="form-stack">
                              <p>
                                {deleteTarget && deleteTarget.length === 1 ? (
                                  <>
                                    ¿Seguro que quieres eliminar{" "}
                                    <strong>
                                      {products.find(
                                        (p) => p.id === deleteTarget[0],
                                      )?.title || "este producto"}
                                    </strong>
                                    ? Esta acción no se puede deshacer.
                                  </>
                                ) : (
                                  <>
                                    ¿Seguro que quieres eliminar los{" "}
                                    <strong>{deleteTarget?.length || 0}</strong>{" "}
                                    productos seleccionados? Esta acción no se
                                    puede deshacer.
                                  </>
                                )}
                              </p>
                              <p className="field-hint">
                                Si un producto ya tiene pedidos, órdenes u
                                ofertas asociadas, no podrá eliminarse para
                                conservar el historial; en ese caso puedes
                                pausarlo.
                              </p>
                              <div
                                className="action-row"
                                style={{ justifyContent: "flex-end" }}
                              >
                                <button
                                  type="button"
                                  className="button outlined"
                                  disabled={actionBusy}
                                  onClick={() => setDeleteTarget(null)}
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  className="button primary is-danger"
                                  disabled={actionBusy}
                                  onClick={() =>
                                    deleteTarget &&
                                    void confirmDeleteProducts(deleteTarget)
                                  }
                                >
                                  {actionBusy ? "Eliminando…" : "Eliminar"}
                                </button>
                              </div>
                            </div>
                          </Dialog>
                        </>
                      )}
                    </>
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
