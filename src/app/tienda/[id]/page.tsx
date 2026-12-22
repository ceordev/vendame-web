import type { Metadata } from "next";
import {
  getStore,
  getStorePickupPoints,
  getStorefrontCatalog,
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
import { optimizedMediaUrl } from "@/lib/media-url";
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  buildBreadcrumbJsonLd,
  buildStoreJsonLd,
  safeJsonLd,
  truncateDescription,
} from "@/lib/seo";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const s = await getStore(id);
  if (!s) {
    const preparing = await getStorefrontAvailability(id);
    return {
      title: preparing?.name || "Tienda",
      robots: { index: false, follow: false },
    };
  }
  const fallbackDesc = `Explora el catálogo de ${s.name}${s.city ? ` en ${s.city}` : ""}. Conversa directo con la tienda y coordina tu compra en Véndame.`;
  const description = truncateDescription(s.description || fallbackDesc, 160);
  const ogImage = s.banner || s.logo || DEFAULT_OG_IMAGE;
  return {
    title: s.name,
    description,
    alternates: { canonical: `/tienda/${s.id}` },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: `${s.name} · Tienda en Véndame`,
      description,
      url: `/tienda/${s.id}`,
      images: [{ url: ogImage, alt: `Tienda ${s.name}` }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${s.name} · Tienda en Véndame`,
      description,
      images: [ogImage],
    },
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
    getStorefrontCatalog(id),
    getStorePickupPoints(id),
  ]);
  const brandStyle = storeBrandStyle(s);
  const hasBrand = Object.keys(brandStyle).length > 0;
  const structuredData = [
    buildStoreJsonLd(s),
    buildBreadcrumbJsonLd([
      { name: "Inicio", path: "/" },
      { name: "Tiendas", path: "/tiendas" },
      { name: s.name, path: `/tienda/${s.id}` },
    ]),
  ];
  return (
    <div
      className={`storefront-page-surface${hasBrand ? " branded-storefront" : ""}`}
      style={brandStyle}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }}
      />
      <div className="container page-shell">
        <StorefrontEntryScroll storeId={s.id} />
        <header
          id="storefront-hero"
          className={`storefront-hero-banner${!s.banner ? " is-compact" : ""}`}
        >
        {s.banner && (
          <img
            className="public-store-banner"
            src={optimizedMediaUrl(s.banner, "detail")}
            alt={`Portada de ${s.name}`}
            fetchPriority="high"
            decoding="async"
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
                src={optimizedMediaUrl(s.logo, "card")}
                alt=""
                decoding="async"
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
