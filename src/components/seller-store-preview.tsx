"use client";
import Link from "next/link";
import { Store, MapPin, Eye } from "lucide-react";
import { useSellerWorkspace } from "./seller-workspace";
import { mapStore } from "@/lib/product-mapper";
import { ProductImage, ProductPrice } from "./product-card";
import { StorefrontDetails } from "./storefront-details";
export function SellerStorePreview() {
  const { store, products, loading, inventoryError, refresh } =
    useSellerWorkspace();
  if (loading || !store)
    return <p role="status">Preparando tu vista previa…</p>;
  const view = mapStore(store);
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
      <section className="seller-store-preview">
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
        <div
          className="store-hero"
          style={{
            backgroundColor: view.accentColor,
            borderTop: view.primaryColor
              ? `4px solid ${view.primaryColor}`
              : undefined,
          }}
        >
          <span className="store-avatar">
            {view.logo ? (
              <img
                src={view.logo}
                alt=""
                style={{
                  objectPosition: `${50 + (view.logoPositionX || 0) * 50}% ${50 + (view.logoPositionY || 0) * 50}%`,
                }}
              />
            ) : (
              <Store size={40} />
            )}
          </span>
          <div>
            <h2>{view.name}</h2>
            <p>{view.description}</p>
            <small>
              <MapPin size={14} />
              {view.city}
            </small>
          </div>
        </div>
        <StorefrontDetails store={view} preview />
        <div className="section-title">
          <h2>Catálogo de mi tienda</h2>
          <span>{products.length} productos</span>
        </div>
        {inventoryError && (
          <p className="form-status form-error" role="alert">
            {inventoryError}{" "}
            <button className="text-link" onClick={() => void refresh()}>
              Reintentar
            </button>
          </p>
        )}
        {products.length ? (
          <div className="product-grid">
            {products.map((product) => (
              <article className="seller-preview-product" key={product.id}>
                <ProductImage src={product.images[0]} alt={product.title} />
                <div>
                  <ProductPrice product={product} />
                  <h3>{product.title}</h3>
                  <small>
                    {!product.visible
                      ? "Oculto"
                      : product.moderation === "approved"
                        ? "Aprobado"
                        : product.moderation === "rejected"
                          ? "Rechazado"
                          : "En revisión · Solo vista previa"}
                  </small>
                </div>
              </article>
            ))}
          </div>
        ) : (
          !inventoryError && (
            <div className="empty-state" data-empty-kind="catalog">
              <h2>Tu tienda ya tiene un lugar, ahora añade tus productos</h2>
              <p>
                Cuando tengas publicaciones aprobadas, aparecerán en tu catálogo
                público.
              </p>
              <Link
                className="button primary"
                href="/mi-tienda/productos/nuevo"
              >
                Crear mi primer producto
              </Link>
            </div>
          )
        )}
      </section>
    </>
  );
}
