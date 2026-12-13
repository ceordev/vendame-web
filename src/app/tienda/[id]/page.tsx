import {
  getStore,
  queryCatalog,
  getStorefrontAvailability,
} from "@/lib/catalog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { BadgeCheck, MapPin, Store } from "lucide-react";
import { StoreSafety } from "@/components/store-safety";
import { StorePickupPoints } from "@/components/store-pickup-points";
import { OwnStoreBadge } from "@/components/own-store-badge";
import { StorefrontDetails } from "@/components/storefront-details";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const s = await getStore(id);
  const preparing = !s ? await getStorefrontAvailability(id) : null;
  return {
    title: s?.name || preparing?.name || "Tienda",
    description: s?.description,
  };
}
export default async function Page({ params }: Props) {
  const { id } = await params;
  const s = await getStore(id);
  if (!s) {
    const availability = await getStorefrontAvailability(id);
    if (availability?.status === "pending")
      return (
        <div className="container page-shell">
          <section className="preparing-storefront">
            <Store size={48} />
            <span className="eyebrow muted">
              ESTAMOS PREPARANDO LA APERTURA
            </span>
            <h1>{availability.name}</h1>
            <p>
              Esta tienda está pendiente de habilitación. Su catálogo estará
              disponible aquí cuando esté lista para recibir compradores.
            </p>
            <Link className="button primary" href="/explorar">
              Seguir explorando
            </Link>
          </section>
        </div>
      );
    notFound();
  }
  const catalog = await queryCatalog({ storeId: id });
  const products = catalog.products;
  return (
    <div className="container page-shell">
      {catalog.error && (
        <p className="form-status form-error" role="alert">
          {catalog.error}
        </p>
      )}
      {s.banner && (
        <img
          className="public-store-banner"
          src={s.banner}
          alt={`Portada de ${s.name}`}
          style={{
            objectPosition: `center ${50 + Math.max(-1, Math.min(1, s.bannerPosition || 0)) * 50}%`,
          }}
        />
      )}
      <div
        className="store-hero"
        style={{
          backgroundColor: s.accentColor,
          borderTop: s.primaryColor ? `4px solid ${s.primaryColor}` : undefined,
        }}
      >
        <span className="store-avatar">
          {s.logo ? (
            <img
              src={s.logo}
              alt=""
              style={{
                objectPosition: `${50 + (s.logoPositionX || 0) * 50}% ${50 + (s.logoPositionY || 0) * 50}%`,
              }}
            />
          ) : (
            <Store size={42} />
          )}
        </span>
        <div>
          <h1>
            {s.name}
            {s.verified && <BadgeCheck size={25} />}
            <OwnStoreBadge ownerId={s.ownerId} />
          </h1>
          <p>{s.description}</p>
          <small>
            <MapPin size={14} />
            {s.city} ·{" "}
            {s.reviews
              ? `${s.rating.toFixed(1)} de 5 · ${s.reviews} calificaciones`
              : "Sin calificaciones"}
          </small>
        </div>
      </div>
      <StorefrontDetails store={s} />
      <StorePickupPoints storeId={s.id} />
      <div className="section-title">
        <h2>Descubre su catálogo</h2>
        <span className="text-link">{products.length} productos</span>
      </div>
      <div className="product-grid">
        {products.map((p) => (
          <ProductCard product={p} key={p.id} />
        ))}
      </div>
      {!products.length && !catalog.error && (
        <div className="empty-state">
          <h2>Esta tienda aún no tiene productos publicados</h2>
          <p>Vuelve pronto para conocer sus novedades.</p>
        </div>
      )}
      <StoreSafety storeId={s.id} ownerId={s.ownerId} />
    </div>
  );
}
