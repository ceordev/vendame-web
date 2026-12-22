import type { Product, ProductReviewItem, Store } from "./types";
import { getEffectiveDiscount } from "./types";

export const SITE_URL = "https://vendame.app";
export const SITE_NAME = "Véndame";
export const DEFAULT_DESCRIPTION =
  "Descubre productos, conoce tiendas verificadas y conecta directo con quienes venden en Bolivia y Latinoamérica. Tu próxima gran compra empieza en Véndame.";
export const DEFAULT_OG_IMAGE = "/previews/store-publica-gratis.webp";

export function absoluteUrl(path = "/"): string {
  if (!path) return SITE_URL;
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function truncateDescription(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Safely serialize JSON-LD so user-provided strings can never break out of
 * a <script type="application/ld+json"> tag.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    alternateName: "Vendame",
    url: SITE_URL,
    logo: absoluteUrl("/brand/icon-512.png"),
    contactPoint: [
      {
        "@type": "ContactPoint",
        email: "contact@vendame.app",
        contactType: "customer support",
        availableLanguage: ["Spanish"],
      },
    ],
  };
}

export function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: "Vendame",
    url: SITE_URL,
    inLanguage: "es",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/explorar?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

function schemaCondition(condition: string): string {
  const norm = condition.toLowerCase();
  if (norm === "nuevo" || norm === "new")
    return "https://schema.org/NewCondition";
  if (norm === "como nuevo" || norm === "refurbished")
    return "https://schema.org/RefurbishedCondition";
  return "https://schema.org/UsedCondition";
}

export function buildProductJsonLd(
  product: Product,
  reviews: ProductReviewItem[] = [],
) {
  const url = absoluteUrl(`/producto/${product.id}`);
  const discount = getEffectiveDiscount(product);
  const images = product.images.filter((img) => /^https?:\/\//i.test(img));
  const currency = product.store.currency || "BOB";

  const activeVariants = product.variants.filter((v) => v.price > 0);
  const variantPrices = activeVariants.map((v) => {
    const pct = discount?.percent || 0;
    return pct > 0 ? Number((v.price * (1 - pct / 100)).toFixed(2)) : v.price;
  });
  const totalStock = activeVariants.length
    ? activeVariants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
    : product.stock;
  const availability =
    totalStock > 0
      ? "https://schema.org/InStock"
      : "https://schema.org/OutOfStock";

  const minPrice = variantPrices.length
    ? Math.min(...variantPrices)
    : (discount?.finalPrice ?? product.price);
  const maxPrice = variantPrices.length ? Math.max(...variantPrices) : minPrice;

  const seller = {
    "@type": "Organization",
    name: product.store.name,
    url: absoluteUrl(`/tienda/${product.store.id}`),
  };

  const offers =
    variantPrices.length > 1 && maxPrice > minPrice
      ? {
          "@type": "AggregateOffer",
          url,
          priceCurrency: currency,
          lowPrice: minPrice,
          highPrice: maxPrice,
          offerCount: activeVariants.length,
          availability,
          itemCondition: schemaCondition(product.condition),
          seller,
        }
      : {
          "@type": "Offer",
          url,
          priceCurrency: currency,
          price: minPrice,
          availability,
          itemCondition: schemaCondition(product.condition),
          seller,
        };

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: truncateDescription(
      product.description ||
        `${product.title} disponible en ${product.store.name} (${product.store.city}).`,
      300,
    ),
    sku: product.id,
    category: product.category,
    url,
    ...(images.length ? { image: images } : {}),
    brand: {
      "@type": "Brand",
      name: product.store.name,
    },
    offers,
  };

  if (product.rating && product.rating > 0 && (product.reviews || 0) > 0) {
    schema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(product.rating.toFixed(1)),
      reviewCount: product.reviews,
      bestRating: 5,
      worstRating: 1,
    };
  }

  const validReviews = reviews
    .filter((r) => r.rating > 0 && r.comment)
    .slice(0, 5);
  if (validReviews.length) {
    schema.review = validReviews.map((r) => ({
      "@type": "Review",
      reviewRating: {
        "@type": "Rating",
        ratingValue: r.rating,
        bestRating: 5,
        worstRating: 1,
      },
      author: {
        "@type": "Person",
        name: r.reviewerFirstName || "Comprador verificado",
      },
      reviewBody: truncateDescription(r.comment, 300),
      ...(r.createdAt ? { datePublished: r.createdAt.slice(0, 10) } : {}),
    }));
  }

  return schema;
}

export function buildStoreJsonLd(store: Store) {
  const url = absoluteUrl(`/tienda/${store.id}`);
  const sameAs = [
    store.instagramUrl,
    store.facebookUrl,
    store.tiktokUrl,
    store.websiteUrl,
  ].filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)));

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Store",
    name: store.name,
    description: truncateDescription(
      store.description ||
        `Tienda en Véndame ubicada en ${store.city}. Explora sus productos y coordina tu compra directamente.`,
      300,
    ),
    url,
    ...(store.banner && /^https?:\/\//i.test(store.banner)
      ? { image: store.banner }
      : {}),
    ...(store.logo && /^https?:\/\//i.test(store.logo)
      ? { logo: store.logo }
      : {}),
    address: {
      "@type": "PostalAddress",
      ...(store.physicalAddress ? { streetAddress: store.physicalAddress } : {}),
      ...(store.city ? { addressLocality: store.city } : {}),
      addressCountry: store.countryCode || "BO",
    },
    ...(sameAs.length ? { sameAs } : {}),
  };

  if (
    typeof store.latitude === "number" &&
    typeof store.longitude === "number"
  ) {
    schema.geo = {
      "@type": "GeoCoordinates",
      latitude: store.latitude,
      longitude: store.longitude,
    };
  }

  if (store.rating > 0 && store.reviews > 0) {
    schema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(store.rating.toFixed(1)),
      reviewCount: store.reviews,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

export function buildFaqJsonLd(faqs: ReadonlyArray<readonly [string, string]>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(([question, answer]) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: {
        "@type": "Answer",
        text: answer,
      },
    })),
  };
}
