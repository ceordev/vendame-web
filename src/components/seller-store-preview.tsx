"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Store, MapPin, Eye } from "lucide-react";
import { useSellerWorkspace } from "./seller-workspace";
import { mapStore } from "@/lib/product-mapper";
import { storeBrandStyle } from "@/lib/brand-palette";
import { getSupabase } from "@/lib/supabase";
import type { StorePickupPoint } from "@/lib/types";
import { StorefrontDetails } from "./storefront-details";
import { StorefrontCatalog } from "./storefront-catalog";

export function SellerStorePreview() {
  const { store, products, loading, inventoryError, refresh } =
    useSellerWorkspace();
  const [pickupPoints, setPickupPoints] = useState<StorePickupPoint[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (!store?.id) {
      setPickupPoints([]);
      return;
    }
    void getSupabase()
      ?.from("store_pickup_points")
      .select("id,name,city,address,latitude,longitude,instructions")
      .eq("store_id", store.id)
      .eq("is_active", true)
      .order("created_at")
      .then(({ data }) => {
        if (cancelled || !Array.isArray(data)) return;
        setPickupPoints(
          data.map((row) => ({
            id: String(row.id),
            name: String(row.name || ""),
            city: String(row.city || ""),
            address: String(row.address || ""),
            latitude: Number.isFinite(Number(row.latitude))
              ? Number(row.latitude)
              : undefined,
            longitude: Number.isFinite(Number(row.longitude))
              ? Number(row.longitude)
              : undefined,
            instructions: String(row.instructions || "").trim() || undefined,
          })),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [store?.id]);

  if (loading || !store)
    return <p role="status">Preparando tu vista previa…</p>;
  const view = mapStore(store);
  const brandStyle = storeBrandStyle(view);
  const hasBrand = Object.keys(brandStyle).length > 0;
  return (
    <>
      <header className="seller-section-heading">
        <div>
          <span className="eyebrow muted">ASÍ SE PRESENTA TU NEGOCIO</span>
          <h1>Vista previa de mi tienda</h1>
          <p>Revisa la presentación y tu catálogo antes de compartirlo.</p>
        </div>
        <Link className="button outlined" href="/mi-tienda/presentacion">
          Editar presentación
        </Link>
      </header>
      <p className="seller-preview-note">
        <Eye size={18} />
        Vista previa privada. Los productos en revisión y la información de una
        tienda pendiente aún no están disponibles para compradores.
      </p>
      <section
        className={`seller-store-preview${hasBrand ? " branded-storefront" : ""}`}
        style={brandStyle}
      >
        <header className="storefront-hero-banner">
          {view.banner && (
            <img
              className="public-store-banner"
              src={view.banner}
              alt={`Portada de ${view.name}`}
              style={{
                objectPosition: `center ${50 + Math.max(-1, Math.min(1, view.bannerPosition || 0)) * 50}%`,
              }}
            />
          )}
          <div className="storefront-hero-scrim" aria-hidden="true" />
          <div className="storefront-hero-overlay">
            <span className="storefront-hero-logo">
              {view.logo ? (
                <img
                  src={view.logo}
                  alt=""
                  style={{
                    objectPosition: `${50 + (view.logoPositionX || 0) * 50}% ${50 + (view.logoPositionY || 0) * 50}%`,
                  }}
                />
              ) : (
                <Store size={38} />
              )}
            </span>
            <div className="storefront-hero-identity">
              <h2>{view.name}</h2>
              {view.legalByline && (
                <span className="storefront-legal-byline">
                  {view.legalByline}
                </span>
              )}
              <small>
                <MapPin size={14} aria-hidden="true" />
                {view.city}
              </small>
              {view.description && (
                <p className="storefront-hero-description">
                  {view.description}
                </p>
              )}
            </div>
          </div>
        </header>
        <StorefrontDetails
          store={view}
          pickupPoints={pickupPoints}
          preview
        />
        {inventoryError && (
          <p className="form-status form-error" role="alert">
            {inventoryError}{" "}
            <button className="text-link" onClick={() => void refresh()}>
              Reintentar
            </button>
          </p>
        )}
        <StorefrontCatalog
          storeId={view.id}
          storeName={view.name}
          initialProducts={products}
          initialTotal={products.length}
          preview
        />
        {!products.length && !inventoryError && (
          <div className="seller-preview-empty-cta">
            <Link className="button primary" href="/mi-tienda/productos/nuevo">
              Crear mi primer producto
            </Link>
          </div>
        )}
      </section>
    </>
  );
}
