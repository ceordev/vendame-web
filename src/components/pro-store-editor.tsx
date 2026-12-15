"use client";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  Image as ImageIcon,
  MapPin,
  Megaphone,
  Move,
  MoveVertical,
  Package,
  Palette,
  RotateCcw,
  Sparkles,
  Store,
} from "lucide-react";
import {
  storeBrandStyle,
  suggestedBrandPalettes,
} from "@/lib/brand-palette";

export type IdentityStoreData = {
  id: string;
  name: string;
  legal_byline?: string;
  description: string;
  city: string;
  currency_code?: string;
  logo_url?: string;
  banner_url?: string;
  brand_primary_color?: string;
  brand_accent_color?: string;
  brand_emphasis_color?: string;
  banner_position_y?: number;
  logo_position_x?: number;
  logo_position_y?: number;
};

function clampUnit(value: number) {
  return Math.max(-1, Math.min(1, Math.round(value * 100) / 100));
}

export function ProIdentityPanel({
  store,
  busy = false,
}: {
  store: IdentityStoreData;
  busy?: boolean;
}) {
  const [storeName, setStoreName] = useState(store.name || "");
  const [storeCity, setStoreCity] = useState(store.city || "");
  const [colors, setColors] = useState({
    primary_color: store.brand_primary_color || "#6D4AFF",
    accent_color: store.brand_accent_color || "#EEE9FF",
    emphasis_color: store.brand_emphasis_color || "#6D4AFF",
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
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState<"banner" | "logo" | null>(null);

  const dragStart = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    setStoreName(store.name || "");
    setStoreCity(store.city || "");
    setColors({
      primary_color: store.brand_primary_color || "#6D4AFF",
      accent_color: store.brand_accent_color || "#EEE9FF",
      emphasis_color: store.brand_emphasis_color || "#6D4AFF",
    });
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

  return (
    <div className="form-stack">
      <input type="hidden" name="banner_position_y" value={bannerPosY} />
      <input type="hidden" name="logo_position_x" value={logoPosX} />
      <input type="hidden" name="logo_position_y" value={logoPosY} />

      <div className="pro-subsection-header">
        <div>
          <h2>Identidad visual de tu tienda</h2>
          <p className="field-hint">
            Personaliza el logotipo, la portada, los colores y el encuadre con
            vista previa real de tu tienda.
          </p>
        </div>
        <span className="pro-pill">
          <Sparkles size={12} aria-hidden="true" />
          Pro
        </span>
      </div>

      <div className="pro-live-preview-wrap">
        <div className="pro-live-preview-header">
          <div>
            <h3>Vista previa de tu tienda</h3>
            <p className="field-hint">
              Arrastra directamente la portada o el logo para encuadrarlos tal
              como los verán tus compradores.
            </p>
          </div>
          <div className="pro-live-preview-resets">
            {activeBanner && bannerPosY !== 0 && (
              <button
                type="button"
                className="text-link"
                onClick={() => setBannerPosY(0)}
              >
                <RotateCcw size={13} aria-hidden="true" /> Centrar portada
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
                <RotateCcw size={13} aria-hidden="true" /> Centrar logo
              </button>
            )}
          </div>
        </div>

        <div
          className="pro-storefront-stage branded-storefront"
          style={previewBrandStyle}
          aria-label="Vista previa interactiva de tu tienda"
        >
          <div
            className={`storefront-hero-banner pro-stage-hero-banner ${activeBanner ? "is-draggable" : ""} ${dragging === "banner" ? "is-dragging" : ""}`}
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
                alt={`Portada de ${storeName || store.name}`}
                draggable={false}
                style={{
                  objectPosition: `center ${50 + bannerPosY * 50}%`,
                }}
              />
            )}
            <div className="storefront-hero-scrim" aria-hidden="true" />
            {activeBanner ? (
              <span className="pro-drag-hint" aria-hidden="true">
                <MoveVertical size={13} />
                {dragging === "banner"
                  ? "Ajustando portada…"
                  : "Arrastra la portada"}
              </span>
            ) : (
              <span className="pro-drag-hint" aria-hidden="true">
                <ImageIcon size={13} />
                Sube una portada para encuadrarla aquí
              </span>
            )}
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
                      alt={`Logo de ${storeName || store.name}`}
                      draggable={false}
                      style={{
                        objectPosition: `${50 + logoPosX * 50}% ${50 + logoPosY * 50}%`,
                      }}
                    />
                    <span
                      className="pro-logo-drag-badge"
                      aria-hidden="true"
                      title="Arrastra para encuadrar el logo"
                    >
                      <Move size={12} />
                    </span>
                  </>
                ) : (
                  <Store size={32} aria-hidden="true" />
                )}
              </div>
              <div className="storefront-hero-identity">
                <strong>{storeName || store.name}</strong>
                {store.legal_byline && (
                  <span className="storefront-legal-byline">
                    {store.legal_byline}
                  </span>
                )}
                <small>
                  <MapPin size={14} aria-hidden="true" />
                  {storeCity || store.city}
                </small>
                {store.description && (
                  <p className="storefront-hero-description">
                    {store.description}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="pro-stage-samples" aria-hidden="true">
            <div className="store-public-status pro-stage-status-sample">
              <Megaphone
                size={16}
                className="store-status-icon"
                aria-hidden="true"
              />
              <span>Novedad pública con tu color de fondo y énfasis</span>
            </div>
            <div className="pro-stage-product-sample">
              <span className="pro-stage-product-thumb">
                <Package size={18} />
              </span>
              <div>
                <small className="pro-stage-product-title">
                  Ejemplo de producto en tu tienda
                </small>
                <strong className="pro-stage-product-price">
                  {new Intl.NumberFormat("es-BO", {
                    style: "currency",
                    currency: store.currency_code || "BOB",
                    maximumFractionDigits: 2,
                  }).format(149)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pro-identity-group">
        <h3>
          <ImageIcon size={16} aria-hidden="true" /> Subir logo y portada
        </h3>
        <div className="pro-form-grid">
          <label className="pro-upload-field">
            <span>Logo de la tienda</span>
            <input
              name="logo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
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
            <small className="field-hint">
              Formato cuadrado recomendado (JPG, PNG o WebP). Luego arrástralo
              en el círculo de la vista previa.
            </small>
          </label>
          <label className="pro-upload-field">
            <span>Portada / Banner</span>
            <input
              name="banner"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setBannerPreview((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return file ? URL.createObjectURL(file) : null;
                });
                if (file) setBannerPosY(0);
              }}
            />
            <small className="field-hint">
              Imagen horizontal panorámica. Arrástrala hacia arriba o abajo en
              la vista previa para elegir el recorte.
            </small>
          </label>
        </div>
      </div>

      <div className="pro-identity-group">
        <h3>
          <Palette size={16} aria-hidden="true" /> Colores de marca
        </h3>
        <div className="pro-color-grid">
          {(
            [
              ["primary_color", "Color principal"],
              ["accent_color", "Color de fondo"],
              ["emphasis_color", "Color de énfasis"],
            ] as const
          ).map(([name, label]) => (
            <label key={name} className="pro-color-field">
              <span>{label}</span>
              <div className="pro-color-input">
                <input
                  type="color"
                  name={name}
                  disabled={busy}
                  value={colors[name]}
                  onChange={(e) =>
                    setColors((current) => ({
                      ...current,
                      [name]: e.target.value,
                    }))
                  }
                />
                <code>{colors[name].toUpperCase()}</code>
              </div>
            </label>
          ))}
        </div>
        <div className="pro-palette-grid">
          {(
            [
              [
                "Claro equilibrado (Recomendado)",
                "Superficie suave y precios nítidos; ideal para que destaquen tus fotos.",
                palettes.light,
                lightApplied,
              ],
              [
                "Oscuro de alto contraste",
                "Tarjetas oscuras elegantes con énfasis luminoso.",
                palettes.dark,
                darkApplied,
              ],
            ] as const
          ).map(([label, desc, preset, applied]) => (
            <div className="pro-palette-suggestion" key={label}>
              <div className="pro-palette-swatches" aria-hidden="true">
                <span style={{ backgroundColor: colors.primary_color }} />
                <span style={{ backgroundColor: preset.accent }} />
                <span style={{ backgroundColor: preset.emphasis }} />
              </div>
              <div className="pro-palette-copy">
                <strong>{label}</strong>
                <small>{desc}</small>
              </div>
              {applied ? (
                <span className="pro-palette-applied">
                  <Check size={15} aria-hidden="true" /> Aplicada
                </span>
              ) : (
                <button
                  type="button"
                  className="button outlined"
                  disabled={busy}
                  onClick={() =>
                    setColors((current) => ({
                      ...current,
                      accent_color: preset.accent,
                      emphasis_color: preset.emphasis,
                    }))
                  }
                >
                  Usar
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="pro-identity-group">
        <h3>
          <Sparkles size={16} aria-hidden="true" /> Marca y ubicación base
        </h3>
        <div className="pro-form-grid">
          <label>
            Nombre de la tienda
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
          <label>
            Ciudad de la tienda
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
      </div>
    </div>
  );
}
