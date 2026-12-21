"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Facebook,
  Globe,
  Heart,
  Image as ImageIcon,
  Instagram,
  MapPin,
  Megaphone,
  MessageCircle,
  Monitor,
  Move,
  MoveVertical,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Star,
  Store,
  Truck,
  Wallet,
  Zap,
} from "lucide-react";
import {
  storeBrandStyle,
  suggestedBrandPalettes,
} from "@/lib/brand-palette";
import { money, type Product } from "@/lib/types";
import { getFreshAccessToken } from "@/lib/supabase";
import { makeCircularLogoDataUrl } from "@/lib/qr-logo";

export type IdentityStoreData = {
  id: string;
  name: string;
  legal_byline?: string;
  seller_type?: string;
  uses_nit?: boolean;
  payment_recipient_name?: string;
  payment_recipient_verified?: boolean;
  description: string;
  city: string;
  currency_code?: string;
  public_status?: string;
  rating?: number;
  total_reviews?: number;
  total_sales?: number;
  business_mode?: string;
  physical_address?: string;
  instagram_url?: string;
  facebook_url?: string;
  tiktok_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  logo_url?: string;
  banner_url?: string;
  brand_primary_color?: string;
  brand_accent_color?: string;
  brand_emphasis_color?: string;
  banner_position_y?: number;
  logo_position_x?: number;
  logo_position_y?: number;
};

type PreviewSurface = "storefront" | "product" | "checkout" | "order" | "qr";
type PreviewViewport = "desktop" | "mobile";

const HEX_RE = /^#[0-9A-F]{6}$/;

function clampUnit(value: number) {
  return Math.max(-1, Math.min(1, Math.round(value * 100) / 100));
}

export function ProIdentityPanel({
  store,
  products = [],
  busy = false,
}: {
  store: IdentityStoreData;
  products?: Product[];
  busy?: boolean;
}) {
  const [storeName, setStoreName] = useState(store.name || "");
  const [storeCity, setStoreCity] = useState(store.city || "");
  const [colors, setColors] = useState({
    primary_color: (store.brand_primary_color || "#6D4AFF").toUpperCase(),
    accent_color: (store.brand_accent_color || "#EEE9FF").toUpperCase(),
    emphasis_color: (store.brand_emphasis_color || "#6D4AFF").toUpperCase(),
  });
  const [hexDrafts, setHexDrafts] = useState({
    primary_color: (store.brand_primary_color || "#6D4AFF").toUpperCase(),
    accent_color: (store.brand_accent_color || "#EEE9FF").toUpperCase(),
    emphasis_color: (store.brand_emphasis_color || "#6D4AFF").toUpperCase(),
  });
  const [bannerPosY, setBannerPosY] = useState(
    clampUnit(Number(store.banner_position_y || 0)),
  );
  const [logoPosX, setLogoPosX] = useState(
    clampUnit(Number(store.logo_position_x || 0)),
  );
  const [logoPosY, setLogoPosY] = useState(
    clampUnit(Number(store.logo_position_y || 0)),
  );
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState<"banner" | "logo" | null>(null);
  const [surface, setSurface] = useState<PreviewSurface>("storefront");
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");
  const [qrLogoSrc, setQrLogoSrc] = useState("/brand/isotipo.png");

  const dragStart = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const nextColors = {
      primary_color: (store.brand_primary_color || "#6D4AFF").toUpperCase(),
      accent_color: (store.brand_accent_color || "#EEE9FF").toUpperCase(),
      emphasis_color: (store.brand_emphasis_color || "#6D4AFF").toUpperCase(),
    };
    setStoreName(store.name || "");
    setStoreCity(store.city || "");
    setColors(nextColors);
    setHexDrafts(nextColors);
    setBannerPosY(clampUnit(Number(store.banner_position_y || 0)));
    setLogoPosX(clampUnit(Number(store.logo_position_x || 0)));
    setLogoPosY(clampUnit(Number(store.logo_position_y || 0)));
  }, [
    store.id,
    store.name,
    store.city,
    store.brand_primary_color,
    store.brand_accent_color,
    store.brand_emphasis_color,
    store.banner_position_y,
    store.logo_position_x,
    store.logo_position_y,
  ]);

  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  useEffect(() => {
    return () => {
      if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    };
  }, [bannerPreview]);

  const activeBanner = bannerPreview || store.banner_url || "";
  const activeLogo = logoPreview || store.logo_url || "";
  const displayName = storeName.trim() || store.name || "Tu tienda";
  const displayCity = storeCity.trim() || store.city || "Tu ciudad";
  const currency = store.currency_code || "BOB";
  const verifiedLegalEntity = String(
    store.legal_byline || store.payment_recipient_name || "",
  ).trim();
  const liveLegalByline =
    verifiedLegalEntity &&
    displayName.toLowerCase() !== verifiedLegalEntity.toLowerCase()
      ? verifiedLegalEntity
      : "";

  useEffect(() => {
    if (surface !== "qr") return;
    let cancelled = false;
    async function loadQrLogo() {
      try {
        let blob: Blob | null = null;
        if (logoFile) {
          blob = logoFile;
        } else if (store.logo_url) {
          const raw = store.logo_url.trim();
          if (raw.startsWith("/") && !raw.startsWith("//")) {
            const res = await fetch(raw);
            if (res.ok) blob = await res.blob();
          } else {
            const token = await getFreshAccessToken(false);
            if (token) {
              const res = await fetch(
                `/api/media/file?url=${encodeURIComponent(raw)}`,
                { headers: { Authorization: `Bearer ${token}` } },
              );
              if (res.ok) blob = await res.blob();
            }
          }
        }
        if (!blob) {
          if (!cancelled) setQrLogoSrc("/brand/isotipo.png");
          return;
        }
        const dataUrl = await makeCircularLogoDataUrl(blob);
        if (!cancelled) setQrLogoSrc(dataUrl);
      } catch {
        if (!cancelled) setQrLogoSrc("/brand/isotipo.png");
      }
    }
    void loadQrLogo();
    return () => {
      cancelled = true;
    };
  }, [surface, logoFile, store.logo_url]);

  const sampleProducts = useMemo(() => {
    const visible = products.filter((p) => p.visible);
    const pool = visible.length ? visible : products;
    if (pool.length > 0) {
      return pool.slice(0, 3).map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description || "",
        price: p.price,
        image: p.images[0] || "",
        images: p.images.slice(0, 4),
        condition: p.condition || "Nuevo",
        stock: p.stock ?? 10,
        rating: p.rating || 0,
        soldCount: p.soldCount || 0,
      }));
    }
    return [
      {
        id: "sample-1",
        title: "Producto destacado de tu catálogo",
        description: "Descripción clara de tu artículo con sus características principales.",
        price: 149,
        image: "",
        images: [] as string[],
        condition: "Nuevo",
        stock: 12,
        rating: 4.9,
        soldCount: 8,
      },
      {
        id: "sample-2",
        title: "Edición especial de temporada",
        description: "Artículo disponible para envío o entrega coordinada.",
        price: 220,
        image: "",
        images: [] as string[],
        condition: "Nuevo",
        stock: 5,
        rating: 5,
        soldCount: 3,
      },
      {
        id: "sample-3",
        title: "Artículo más vendido",
        description: "Disponible en varios colores y opciones.",
        price: 89,
        image: "",
        images: [] as string[],
        condition: "Nuevo",
        stock: 18,
        rating: 4.8,
        soldCount: 14,
      },
    ];
  }, [products]);

  const activeSocials = useMemo(() => {
    const items: { label: string; Icon: typeof Globe }[] = [];
    if (store.instagram_url) items.push({ label: "Instagram", Icon: Instagram });
    if (store.facebook_url) items.push({ label: "Facebook", Icon: Facebook });
    if (store.tiktok_url) items.push({ label: "TikTok", Icon: Globe });
    if (store.whatsapp_url) items.push({ label: "WhatsApp", Icon: MessageCircle });
    if (store.website_url) items.push({ label: "Sitio web", Icon: Globe });
    return items;
  }, [
    store.instagram_url,
    store.facebook_url,
    store.tiktok_url,
    store.whatsapp_url,
    store.website_url,
  ]);

  const featuredProduct = sampleProducts[0];

  const palettes = suggestedBrandPalettes(colors.primary_color);
  const lightApplied =
    colors.accent_color.toUpperCase() === palettes.light.accent &&
    colors.emphasis_color.toUpperCase() === palettes.light.emphasis;
  const darkApplied =
    colors.accent_color.toUpperCase() === palettes.dark.accent &&
    colors.emphasis_color.toUpperCase() === palettes.dark.emphasis;

  const previewBrandStyle = storeBrandStyle({
    primaryColor: colors.primary_color,
    accentColor: colors.accent_color,
    emphasisColor: colors.emphasis_color,
  });

  function updateColor(
    key: "primary_color" | "accent_color" | "emphasis_color",
    val: string,
  ) {
    const upper = val.toUpperCase();
    setColors((cur) => ({ ...cur, [key]: upper }));
    setHexDrafts((cur) => ({ ...cur, [key]: upper }));
  }

  function handleHexInput(
    key: "primary_color" | "accent_color" | "emphasis_color",
    raw: string,
  ) {
    const cleaned = "#" + raw.replace(/[^0-9a-fA-F]/g, "").slice(0, 6).toUpperCase();
    setHexDrafts((cur) => ({ ...cur, [key]: cleaned }));
    if (HEX_RE.test(cleaned)) {
      setColors((cur) => ({ ...cur, [key]: cleaned }));
    }
  }

  function startBannerDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!activeBanner || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    dragStart.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      startX: 0,
      startY: bannerPosY,
      width: rect.width || 1,
      height: rect.height || 1,
    };
    setDragging("banner");
  }

  function moveBannerDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (dragging !== "banner" || !dragStart.current) return;
    const dy = event.clientY - dragStart.current.pointerY;
    const scale = Math.max(80, dragStart.current.height * 0.65);
    setBannerPosY(clampUnit(dragStart.current.startY - dy / scale));
  }

  function startLogoDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!activeLogo || busy) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    dragStart.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      startX: logoPosX,
      startY: logoPosY,
      width: rect.width || 1,
      height: rect.height || 1,
    };
    setDragging("logo");
  }

  function moveLogoDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (dragging !== "logo" || !dragStart.current) return;
    const dx = event.clientX - dragStart.current.pointerX;
    const dy = event.clientY - dragStart.current.pointerY;
    const scaleX = Math.max(48, dragStart.current.width * 0.75);
    const scaleY = Math.max(48, dragStart.current.height * 0.75);
    setLogoPosX(clampUnit(dragStart.current.startX - dx / scaleX));
    setLogoPosY(clampUnit(dragStart.current.startY - dy / scaleY));
  }

  function endDrag() {
    dragStart.current = null;
    setDragging(null);
  }

  const surfaceTabs: { id: PreviewSurface; label: string }[] = [
    { id: "storefront", label: "Tienda pública" },
    { id: "product", label: "Producto" },
    { id: "checkout", label: "Checkout" },
    { id: "order", label: "Seguimiento" },
    { id: "qr", label: "QR de tienda" },
  ];

  const surfaceUrl: Record<PreviewSurface, string> = {
    storefront: `vendame.app/tienda/${store.id.slice(0, 8)}`,
    product: `vendame.app/producto/${featuredProduct.id.slice(0, 8)}`,
    checkout: `vendame.app/checkout`,
    order: `vendame.app/compras/pedido`,
    qr: `vendame.app/tienda/${store.id.slice(0, 8)}`,
  };

  const renderMiniLogo = (size = 34) => (
    <span
      className="brand-mini-logo"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {activeLogo ? (
        <img
          src={activeLogo}
          alt=""
          style={{
            objectPosition: `${50 + logoPosX * 50}% ${50 + logoPosY * 50}%`,
          }}
        />
      ) : (
        <Store size={Math.round(size * 0.52)} />
      )}
    </span>
  );

  return (
    <div className="brand-studio-wrap">
      <input type="hidden" name="banner_position_y" value={bannerPosY} />
      <input type="hidden" name="logo_position_x" value={logoPosX} />
      <input type="hidden" name="logo_position_y" value={logoPosY} />

      <div className="pro-subsection-header">
        <div>
          <h2>Marca</h2>
          <p className="field-hint">
            Ajusta tus colores, logotipo y portada a la izquierda y mira cómo se
            aplica en tiempo real en toda la experiencia de compra.
          </p>
        </div>
        <span className="pro-pill">
          <Crown size={12} aria-hidden="true" />
          Pro
        </span>
      </div>

      <div className="brand-studio">
        {/* LEFT RAIL: Controls */}
        <aside className="brand-studio-controls" aria-label="Elementos de marca">
          <div className="brand-controls-intro">
            <h3>Elementos de la marca</h3>
            <p>
              Estos elementos definen cómo tus clientes ven tu tienda, productos
              y pagos.
            </p>
          </div>

          <div className="brand-control-group">
            <div className="brand-upload-row">
              <div className="brand-upload-meta">
                <strong>Logotipo</strong>
                <small>Cuadrado · JPG, PNG o WebP</small>
              </div>
              <label
                className={`brand-upload-tile is-square${activeLogo ? " has-media" : ""}`}
                title="Cambiar logotipo"
              >
                {activeLogo ? (
                  <>
                    <img
                      src={activeLogo}
                      alt="Logotipo actual"
                      style={{
                        objectPosition: `${50 + logoPosX * 50}% ${50 + logoPosY * 50}%`,
                      }}
                    />
                    <span className="brand-upload-overlay">Cambiar</span>
                  </>
                ) : (
                  <Plus size={18} aria-hidden="true" />
                )}
                <input
                  name="logo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setLogoFile(file);
                    setLogoPreview((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return file ? URL.createObjectURL(file) : null;
                    });
                    if (file) {
                      setLogoPosX(0);
                      setLogoPosY(0);
                    }
                  }}
                />
              </label>
            </div>

            <div className="brand-upload-row">
              <div className="brand-upload-meta">
                <strong>Portada / Banner</strong>
                <small>Panorámica · Arrástrala en la vista</small>
              </div>
              <label
                className={`brand-upload-tile is-wide${activeBanner ? " has-media" : ""}`}
                title="Cambiar portada"
              >
                {activeBanner ? (
                  <>
                    <img
                      src={activeBanner}
                      alt="Portada actual"
                      style={{
                        objectPosition: `center ${50 + bannerPosY * 50}%`,
                      }}
                    />
                    <span className="brand-upload-overlay">Cambiar</span>
                  </>
                ) : (
                  <Plus size={18} aria-hidden="true" />
                )}
                <input
                  name="banner"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    setBannerPreview((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return file ? URL.createObjectURL(file) : null;
                    });
                    if (file) setBannerPosY(0);
                  }}
                />
              </label>
            </div>

            {((activeBanner && bannerPosY !== 0) ||
              (activeLogo && (logoPosX !== 0 || logoPosY !== 0))) && (
              <div className="brand-reset-row">
                {activeBanner && bannerPosY !== 0 && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setBannerPosY(0)}
                  >
                    <RotateCcw size={12} aria-hidden="true" /> Centrar portada
                  </button>
                )}
                {activeLogo && (logoPosX !== 0 || logoPosY !== 0) && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      setLogoPosX(0);
                      setLogoPosY(0);
                    }}
                  >
                    <RotateCcw size={12} aria-hidden="true" /> Centrar logo
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="brand-control-group">
            {(
              [
                ["primary_color", "Color principal"],
                ["accent_color", "Color de fondo"],
                ["emphasis_color", "Color de énfasis"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="brand-color-row">
                <span className="brand-color-label">{label}</span>
                <div className="brand-color-pill">
                  <label className="brand-color-swatch" aria-label={label}>
                    <input
                      type="color"
                      name={key}
                      disabled={busy}
                      value={colors[key]}
                      onChange={(e) => updateColor(key, e.target.value)}
                    />
                  </label>
                  <input
                    type="text"
                    className="brand-color-hex"
                    aria-label={`Código hexadecimal de ${label}`}
                    disabled={busy}
                    value={hexDrafts[key]}
                    maxLength={7}
                    onChange={(e) => handleHexInput(key, e.target.value)}
                    onBlur={() =>
                      setHexDrafts((cur) => ({ ...cur, [key]: colors[key] }))
                    }
                  />
                </div>
              </div>
            ))}

            <div className="brand-presets">
              <span className="brand-presets-title">Paletas rápidas</span>
              <div className="brand-presets-row">
                {(
                  [
                    ["Claro", palettes.light, lightApplied],
                    ["Oscuro", palettes.dark, darkApplied],
                  ] as const
                ).map(([label, preset, applied]) => (
                  <button
                    key={label}
                    type="button"
                    disabled={busy}
                    className={`brand-preset-chip${applied ? " is-active" : ""}`}
                    onClick={() => {
                      updateColor("accent_color", preset.accent);
                      updateColor("emphasis_color", preset.emphasis);
                    }}
                  >
                    <span className="brand-preset-dots" aria-hidden="true">
                      <i style={{ backgroundColor: colors.primary_color }} />
                      <i style={{ backgroundColor: preset.accent }} />
                      <i style={{ backgroundColor: preset.emphasis }} />
                    </span>
                    <span>{label}</span>
                    {applied && <Check size={13} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="brand-control-group">
            <label className="brand-text-field">
              <span>Nombre de la tienda</span>
              <input
                name="name"
                disabled={busy}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                minLength={2}
                maxLength={90}
                required
              />
            </label>
            {verifiedLegalEntity && (
              <div className="brand-legal-note">
                <small>
                  {store.seller_type === "store"
                    ? "Razón social verificada:"
                    : "Titular verificado:"}{" "}
                  <b>{verifiedLegalEntity}</b>
                </small>
                {store.seller_type === "store" &&
                  storeName.trim().toLowerCase() !==
                    verifiedLegalEntity.toLowerCase() && (
                    <button
                      type="button"
                      className="text-link"
                      disabled={busy}
                      onClick={() => setStoreName(verifiedLegalEntity)}
                    >
                      Usar como nombre
                    </button>
                  )}
              </div>
            )}
            <label className="brand-text-field">
              <span>Ciudad de la tienda</span>
              <input
                name="city"
                disabled={busy}
                value={storeCity}
                onChange={(e) => setStoreCity(e.target.value)}
                minLength={2}
                maxLength={90}
                required
              />
            </label>
          </div>
        </aside>

        {/* RIGHT STAGE: Live Interactive Preview */}
        <div className="brand-studio-stage">
          <div className="brand-studio-topbar">
            <div
              className="brand-studio-tabs"
              role="tablist"
              aria-label="Vistas previas de tu marca"
            >
              {surfaceTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={surface === tab.id}
                  className={`brand-studio-tab${surface === tab.id ? " is-active" : ""}`}
                  onClick={() => setSurface(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div
              className="brand-viewport-toggle"
              role="group"
              aria-label="Cambiar vista escritorio o móvil"
            >
              <button
                type="button"
                aria-pressed={viewport === "mobile"}
                className={viewport === "mobile" ? "is-active" : ""}
                onClick={() => setViewport("mobile")}
                title="Vista móvil"
              >
                <Smartphone size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={viewport === "desktop"}
                className={viewport === "desktop" ? "is-active" : ""}
                onClick={() => setViewport("desktop")}
                title="Vista escritorio"
              >
                <Monitor size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="brand-studio-canvas">
            <div
              className={`brand-device-frame is-${viewport}`}
              aria-label="Ventana de vista previa en vivo"
            >
              <div className="brand-device-chrome" aria-hidden="true">
                {viewport === "desktop" ? (
                  <>
                    <span className="brand-chrome-dots">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="brand-chrome-url">
                      {surfaceUrl[surface]}
                    </span>
                    <span className="brand-chrome-spacer" />
                  </>
                ) : (
                  <span className="brand-phone-notch" />
                )}
              </div>

              <div
                className={`brand-device-body branded-storefront is-surface-${surface}`}
                style={previewBrandStyle}
              >
                {/* SURFACE 1: STOREFRONT */}
                {surface === "storefront" && (
                  <div className="brand-preview-storefront">
                    <div
                      className={`storefront-hero-banner pro-stage-hero-banner brand-compact-banner ${activeBanner ? "is-draggable" : ""} ${dragging === "banner" ? "is-dragging" : ""}`}
                      role={activeBanner ? "slider" : undefined}
                      tabIndex={activeBanner ? 0 : undefined}
                      aria-label={
                        activeBanner
                          ? "Encuadre vertical de la portada. Arrastra o usa flechas arriba y abajo."
                          : undefined
                      }
                      aria-valuemin={activeBanner ? -100 : undefined}
                      aria-valuemax={activeBanner ? 100 : undefined}
                      aria-valuenow={
                        activeBanner ? Math.round(bannerPosY * 100) : undefined
                      }
                      onPointerDown={startBannerDrag}
                      onPointerMove={moveBannerDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      onKeyDown={(e) => {
                        if (!activeBanner) return;
                        if (e.key === "ArrowUp") {
                          e.preventDefault();
                          setBannerPosY((v) => clampUnit(v - 0.1));
                        } else if (e.key === "ArrowDown") {
                          e.preventDefault();
                          setBannerPosY((v) => clampUnit(v + 0.1));
                        }
                      }}
                    >
                      {activeBanner && (
                        <img
                          className="public-store-banner"
                          src={activeBanner}
                          alt={`Portada de ${displayName}`}
                          draggable={false}
                          style={{
                            objectPosition: `center ${50 + bannerPosY * 50}%`,
                          }}
                        />
                      )}
                      <div
                        className="storefront-hero-scrim"
                        aria-hidden="true"
                      />
                      <span className="pro-drag-hint" aria-hidden="true">
                        {activeBanner ? (
                          <>
                            <MoveVertical size={12} />
                            {dragging === "banner"
                              ? "Ajustando…"
                              : "Arrastra la portada"}
                          </>
                        ) : (
                          <>
                            <ImageIcon size={12} />
                            Sube una portada
                          </>
                        )}
                      </span>
                      <div className="storefront-hero-overlay">
                        <div
                          className={`storefront-hero-logo pro-logo-stage ${activeLogo ? "is-draggable" : ""} ${dragging === "logo" ? "is-dragging" : ""}`}
                          role={activeLogo ? "application" : undefined}
                          tabIndex={activeLogo ? 0 : undefined}
                          aria-label={
                            activeLogo
                              ? "Encuadre del logo. Arrastra o usa las flechas del teclado."
                              : undefined
                          }
                          onPointerDown={startLogoDrag}
                          onPointerMove={moveLogoDrag}
                          onPointerUp={endDrag}
                          onPointerCancel={endDrag}
                          onKeyDown={(e) => {
                            if (!activeLogo) return;
                            e.stopPropagation();
                            if (e.key === "ArrowLeft") {
                              e.preventDefault();
                              setLogoPosX((v) => clampUnit(v - 0.1));
                            } else if (e.key === "ArrowRight") {
                              e.preventDefault();
                              setLogoPosX((v) => clampUnit(v + 0.1));
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setLogoPosY((v) => clampUnit(v - 0.1));
                            } else if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setLogoPosY((v) => clampUnit(v + 0.1));
                            }
                          }}
                        >
                          {activeLogo ? (
                            <>
                              <img
                                src={activeLogo}
                                alt={`Logo de ${displayName}`}
                                draggable={false}
                                style={{
                                  objectPosition: `${50 + logoPosX * 50}% ${50 + logoPosY * 50}%`,
                                }}
                              />
                              <span
                                className="pro-logo-drag-badge"
                                aria-hidden="true"
                              >
                                <Move size={11} />
                              </span>
                            </>
                          ) : (
                            <Store size={26} aria-hidden="true" />
                          )}
                        </div>
                        <div className="storefront-hero-identity">
                          <strong className="brand-hero-name-row">
                            {displayName}
                            {store.payment_recipient_verified && (
                              <BadgeCheck size={16} aria-hidden="true" />
                            )}
                          </strong>
                          {liveLegalByline && (
                            <span className="storefront-legal-byline">
                              {liveLegalByline}
                            </span>
                          )}
                          <small>
                            <MapPin size={13} aria-hidden="true" />
                            {displayCity}
                          </small>
                          {store.description && (
                            <p className="brand-hero-desc">
                              {store.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="brand-preview-inner">
                      <div className="store-public-status brand-preview-status">
                        <Megaphone
                          size={14}
                          className="store-status-icon"
                          aria-hidden="true"
                        />
                        <span>
                          {store.public_status?.trim() ||
                            "Novedad pública destacada con tu paleta de marca"}
                        </span>
                      </div>

                      <div className="brand-storefront-metrics">
                        <div className="brand-metric-tile">
                          <Star size={14} aria-hidden="true" />
                          <strong>
                            {Number(store.total_reviews || 0) > 0
                              ? `${Number(store.rating || 0).toFixed(1)} ★`
                              : "—"}
                          </strong>
                          <span>
                            {Number(store.total_reviews || 0) > 0
                              ? `${store.total_reviews} opiniones`
                              : "Sin calificaciones"}
                          </span>
                        </div>
                        <div className="brand-metric-tile">
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <strong>{Number(store.total_sales || 0)}</strong>
                          <span>Ventas exitosas</span>
                        </div>
                        <div className="brand-metric-tile">
                          <Coins size={14} aria-hidden="true" />
                          <strong>{currency}</strong>
                          <span>Moneda</span>
                        </div>
                        {store.physical_address && (
                          <div className="brand-metric-tile is-location">
                            <MapPin size={14} aria-hidden="true" />
                            <strong>Tienda física</strong>
                            <span>{store.physical_address}</span>
                          </div>
                        )}
                      </div>

                      {activeSocials.length > 0 && (
                        <div className="brand-preview-socials">
                          {activeSocials.map(({ label, Icon }) => (
                            <span className="brand-social-pill" key={label}>
                              <Icon size={12} aria-hidden="true" />
                              {label}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="brand-catalog-bar">
                        <span className="brand-catalog-search">
                          <Search size={13} aria-hidden="true" />
                          Buscar en {displayName}…
                        </span>
                        <span className="brand-catalog-filter">
                          <SlidersHorizontal size={12} aria-hidden="true" />
                          Filtros
                        </span>
                      </div>

                      <div className="brand-preview-grid">
                        {sampleProducts.map((item) => (
                          <div className="brand-preview-card" key={item.id}>
                            <div className="brand-preview-card-img">
                              {item.image ? (
                                <img src={item.image} alt="" />
                              ) : (
                                <Package size={24} aria-hidden="true" />
                              )}
                              <span
                                className="brand-preview-heart"
                                aria-hidden="true"
                              >
                                <Heart size={13} fill="currentColor" />
                              </span>
                            </div>
                            <div className="brand-preview-card-copy">
                              <small>{item.condition}</small>
                              <strong>{item.title}</strong>
                              <span className="brand-preview-price">
                                {money(item.price, currency)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* SURFACE 2: PRODUCT DETAIL (mirrors real ProductDetail) */}
                {surface === "product" && (
                  <div className="brand-preview-product-wrap">
                    <div className="brand-preview-crumbs">
                      <span>Inicio</span> › <span>{displayName}</span> ›{" "}
                      <b>{featuredProduct.title}</b>
                    </div>
                    <div className="brand-preview-product">
                      <div className="brand-preview-product-col">
                        <div className="brand-preview-product-media">
                          {featuredProduct.image ? (
                            <img src={featuredProduct.image} alt="" />
                          ) : (
                            <Package size={44} aria-hidden="true" />
                          )}
                        </div>
                        {featuredProduct.images.length > 1 && (
                          <div className="brand-preview-thumbs">
                            {featuredProduct.images.map((src, idx) => (
                              <span
                                key={src}
                                className={`brand-preview-thumb${idx === 0 ? " is-active" : ""}`}
                              >
                                <img src={src} alt="" />
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="brand-preview-store-banner">
                          {renderMiniLogo(34)}
                          <div>
                            <strong>{displayName}</strong>
                            <small>
                              <MapPin size={11} aria-hidden="true" />
                              {displayCity}
                            </small>
                          </div>
                          <span className="brand-preview-store-link">
                            Ver tienda
                            <ArrowRight size={12} aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                      <div className="brand-preview-product-info">
                        <span className="brand-preview-cond">
                          {featuredProduct.condition}
                        </span>
                        <h4>{featuredProduct.title}</h4>
                        <div className="brand-preview-big-price">
                          {money(featuredProduct.price, currency)}
                        </div>
                        {featuredProduct.description && (
                          <p className="brand-preview-prod-desc">
                            {featuredProduct.description}
                          </p>
                        )}
                        <div className="brand-preview-qty-row">
                          <span>{featuredProduct.stock} disponibles</span>
                          <span className="brand-preview-qty-pill">
                            − &nbsp; 1 &nbsp; +
                          </span>
                        </div>
                        <div className="brand-preview-pay-row">
                          <span className="brand-preview-pay-label">
                            <Wallet size={12} aria-hidden="true" />
                            Acepta:
                          </span>
                          <span className="brand-preview-pay-pill">QR</span>
                          <span className="brand-preview-pay-pill">
                            Transferencia
                          </span>
                        </div>
                        <div className="brand-preview-actions">
                          <span className="brand-mock-btn is-primary">
                            <Zap size={14} aria-hidden="true" />
                            Comprar ahora
                          </span>
                          <div className="brand-mock-row">
                            <span className="brand-mock-btn is-outlined">
                              <ShoppingCart size={14} aria-hidden="true" />
                              Añadir al carrito
                            </span>
                            <span className="brand-mock-icon-btn is-fav">
                              <Heart size={15} fill="currentColor" />
                            </span>
                            <span className="brand-mock-icon-btn">
                              <Share2 size={14} aria-hidden="true" />
                            </span>
                          </div>
                          <span className="brand-mock-btn is-outlined is-sm brand-full-btn">
                            <MessageCircle size={13} aria-hidden="true" />
                            Preguntar al vendedor
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SURFACE 3: CHECKOUT (mirrors real CheckoutModal) */}
                {surface === "checkout" && (
                  <div className="brand-preview-checkout">
                    <div className="brand-checkout-modal-head">
                      <strong>Confirmar datos de tu compra</strong>
                    </div>
                    <div className="brand-checkout-banner">
                      <div className="brand-checkout-banner-top">
                        {renderMiniLogo(38)}
                        <div className="brand-checkout-banner-copy">
                          <strong>{displayName}</strong>
                          <small>
                            <MapPin size={11} aria-hidden="true" />
                            {displayCity} · Envíos nacionales
                          </small>
                        </div>
                        <strong className="brand-checkout-total">
                          {money(featuredProduct.price, currency)}
                        </strong>
                      </div>
                      <div className="brand-checkout-item-line">
                        <span>{featuredProduct.title} × 1</span>
                        <strong>{money(featuredProduct.price, currency)}</strong>
                      </div>
                    </div>

                    <div className="brand-checkout-section">
                      <span className="brand-checkout-label">
                        1. ¿Cómo prefieres recibir tu pedido?
                      </span>
                      <div className="brand-checkout-options">
                        <span className="brand-checkout-opt is-selected">
                          <Truck size={15} aria-hidden="true" />
                          <div>
                            <b>Envío nacional</b>
                            <small>Despacho por transporte</small>
                          </div>
                        </span>
                        <span className="brand-checkout-opt">
                          <Store size={15} aria-hidden="true" />
                          <div>
                            <b>Recojo en tienda</b>
                            <small>Sin costo de envío</small>
                          </div>
                        </span>
                      </div>
                    </div>

                    <div className="brand-checkout-section">
                      <span className="brand-checkout-label">
                        2. ¿Cómo realizarás el pago?
                      </span>
                      <div className="brand-checkout-options">
                        <span className="brand-checkout-opt is-selected">
                          <QrCode size={15} aria-hidden="true" />
                          <div>
                            <b>QR bancario</b>
                            <small>QR listo en la orden</small>
                          </div>
                        </span>
                        <span className="brand-checkout-opt">
                          <Wallet size={15} aria-hidden="true" />
                          <div>
                            <b>Transferencia</b>
                            <small>Cuenta verificada</small>
                          </div>
                        </span>
                      </div>
                    </div>

                    <div className="brand-checkout-foot">
                      <span className="brand-verified-note">
                        <ShieldCheck size={14} aria-hidden="true" />
                        Titular verificado
                      </span>
                      <div className="brand-checkout-foot-btns">
                        <span className="brand-mock-btn is-outlined is-sm">
                          Volver
                        </span>
                        <span className="brand-mock-btn is-primary is-sm">
                          Enviar orden de compra
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* SURFACE 4: ORDER TRACKING (mirrors real OrderDetail + OrderHistory) */}
                {surface === "order" && (
                  <div className="brand-preview-order">
                    <div className="brand-order-back">
                      <ArrowLeft size={13} aria-hidden="true" />
                      <span>Mis compras</span>
                    </div>

                    <div className="brand-order-hero">
                      <div className="brand-order-hero-main">
                        {renderMiniLogo(40)}
                        <div className="brand-order-hero-copy">
                          <div className="brand-order-title-row">
                            <strong>Pedido #a8f4c12e</strong>
                            <span className="brand-order-badge">En camino</span>
                          </div>
                          <small>
                            <b>{displayName}</b> ·{" "}
                            <MapPin size={11} aria-hidden="true" />
                            {displayCity} · Hoy
                          </small>
                        </div>
                      </div>
                      <span className="brand-order-store-btn">
                        Ver tienda
                        <ArrowRight size={12} aria-hidden="true" />
                      </span>
                    </div>

                    <div className="brand-order-layout">
                      <div className="brand-order-main-col">
                        <div className="brand-order-action-card">
                          <div className="brand-order-action-head">
                            <span className="brand-order-action-icon">
                              <Truck size={15} aria-hidden="true" />
                            </span>
                            <div>
                              <small className="brand-order-eyebrow">
                                SIGUIENTE PASO DEL PEDIDO
                              </small>
                              <strong>Confirma cuando recibas tu pedido</strong>
                            </div>
                          </div>
                          <span className="brand-mock-btn is-primary is-sm">
                            Confirmar recepción
                          </span>
                        </div>

                        <div className="brand-order-card">
                          <div className="brand-order-card-head">
                            <strong>Seguimiento del pedido</strong>
                            <span className="brand-mock-btn is-outlined is-xs">
                              Ver todos los movimientos
                            </span>
                          </div>
                          <ul className="brand-order-timeline">
                            <li className="is-done">
                              <span className="brand-tl-dot">
                                <CheckCircle2 size={12} />
                              </span>
                              <div>
                                <b>Pedido enviado</b>
                                <small>Guía #BOL-4821 · En camino</small>
                              </div>
                            </li>
                            <li className="is-done">
                              <span className="brand-tl-dot">
                                <CheckCircle2 size={12} />
                              </span>
                              <div>
                                <b>Pago confirmado</b>
                                <small>Recibido por {displayName}</small>
                              </div>
                            </li>
                            <li>
                              <span className="brand-tl-dot is-pending">
                                <Clock size={11} />
                              </span>
                              <div>
                                <b>Entrega confirmada</b>
                                <small>Pendiente de tu confirmación</small>
                              </div>
                            </li>
                          </ul>
                        </div>
                      </div>

                      <aside className="brand-order-side-col">
                        <div className="brand-order-card">
                          <strong>Resumen del pedido</strong>
                          <div className="brand-order-summary-item">
                            <span>{featuredProduct.title} × 1</span>
                            <b>{money(featuredProduct.price, currency)}</b>
                          </div>
                          <div className="brand-order-summary-total">
                            <span>Total pagado</span>
                            <strong>
                              {money(featuredProduct.price, currency)}
                            </strong>
                          </div>
                          <span className="brand-mock-btn is-outlined is-sm brand-full-btn">
                            <MessageCircle size={13} aria-hidden="true" />
                            Ir al chat
                          </span>
                        </div>
                      </aside>
                    </div>
                  </div>
                )}

                {/* SURFACE 5: STORE QR */}
                {surface === "qr" && (
                  <div className="brand-preview-qr">
                    <div className="brand-qr-card">
                      <QRCodeCanvas
                        key={qrLogoSrc}
                        value={`https://vendame.app/tienda/${store.id}`}
                        size={viewport === "mobile" ? 184 : 210}
                        level="H"
                        marginSize={3}
                        imageSettings={{
                          src: qrLogoSrc,
                          width: qrLogoSrc === "/brand/isotipo.png" ? 32 : 42,
                          height: qrLogoSrc === "/brand/isotipo.png" ? 32 : 42,
                          excavate: true,
                          crossOrigin: "anonymous",
                        }}
                      />
                      <strong>{displayName}</strong>
                      <small>{displayCity} · Encuéntranos en Véndame</small>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
