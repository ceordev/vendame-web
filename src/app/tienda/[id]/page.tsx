import {
  getStore,
  getStorePickupPoints,
  queryCatalog,
  getStorefrontAvailability,
} from "@/lib/catalog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, MapPin, Store } from "lucide-react";
import { StoreSafety } from "@/components/store-safety";
import { OwnStoreBadge } from "@/components/own-store-badge";
import { StorefrontDetails } from "@/components/storefront-details";
import { StorefrontCatalog } from "@/components/storefront-catalog";
import { StorefrontEntryScroll } from "@/components/storefront-entry-scroll";
import { storeBrandStyle } from "@/lib/brand-palette";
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
  const [catalog, pickupPoints] = await Promise.all([
    queryCatalog({ storeId: id }),
    getStorePickupPoints(id),
  ]);
  const brandStyle = storeBrandStyle(s);
  const hasBrand = Object.keys(brandStyle).length > 0;
  return (
    <div
      className={`storefront-page-surface${hasBrand ? " branded-storefront" : ""}`}
      style={brandStyle}
    >
      <div className="container page-shell">
        <StorefrontEntryScroll storeId={s.id} />
        <header
          id="storefront-hero"
          className={`storefront-hero-banner${!s.banner ? " is-compact" : ""}`}
        >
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
        <div className="storefront-hero-scrim" aria-hidden="true" />
        <div className="storefront-hero-overlay">
          <span className="storefront-hero-logo">
            {s.logo ? (
              <img
                src={s.logo}
                alt=""
                style={{
                  objectPosition: `${50 + (s.logoPositionX || 0) * 50}% ${50 + (s.logoPositionY || 0) * 50}%`,
                }}
              />
            ) : (
              <Store size={38} />
            )}
          </span>
          <div className="storefront-hero-identity">
            <h1>
              {s.name}
              {s.verified && <BadgeCheck size={22} />}
              <OwnStoreBadge ownerId={s.ownerId} />
            </h1>
            {s.legalByline && (
              <span className="storefront-legal-byline">{s.legalByline}</span>
            )}
            <small>
              <MapPin size={14} aria-hidden="true" />
              {s.city}
            </small>
            {s.description && (
              <p className="storefront-hero-description">{s.description}</p>
            )}
          </div>
        </div>
      </header>
      <StorefrontDetails store={s} pickupPoints={pickupPoints} />
      <StorefrontCatalog
        storeId={s.id}
        storeName={s.name}
        initialProducts={catalog.products}
        initialTotal={catalog.total ?? catalog.products.length}
        initialError={catalog.error}
      />
        <StoreSafety storeId={s.id} ownerId={s.ownerId} />
      </div>
    </div>
  );
}
