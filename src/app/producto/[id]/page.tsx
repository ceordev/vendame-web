import type { Metadata } from "next";
import {
  getProduct,
  getProductReviews,
  getRelatedProducts,
} from "@/lib/catalog";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/product-detail";
import { getEffectiveDiscount, money } from "@/lib/types";
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  safeJsonLd,
  truncateDescription,
} from "@/lib/seo";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = await getProduct(id);
  if (!p) {
    return {
      title: "Producto no disponible",
      robots: { index: false, follow: false },
    };
  }
  const discount = getEffectiveDiscount(p);
  const shownPrice = discount ? discount.finalPrice : p.price;
  const fallbackDesc = `${p.title} · ${money(shownPrice, p.store.currency)} (${p.condition}) en ${p.store.name}, ${p.store.city}. Compra directo con la tienda en Véndame.`;
  const description = truncateDescription(p.description || fallbackDesc, 160);
  const ogImage = p.images[0] || DEFAULT_OG_IMAGE;
  return {
    title: p.title,
    description,
    alternates: { canonical: `/producto/${p.id}` },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: `${p.title} · ${money(shownPrice, p.store.currency)}`,
      description,
      url: `/producto/${p.id}`,
      images: [{ url: ogImage, alt: p.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${p.title} · ${money(shownPrice, p.store.currency)}`,
      description,
      images: [ogImage],
    },
  };
}
export default async function ProductPage({ params }: Props) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  const [related, reviews] = await Promise.all([
    getRelatedProducts(product.category, id),
    getProductReviews(id),
  ]);
  const structuredData = [
    buildProductJsonLd(product, reviews),
    buildBreadcrumbJsonLd([
      { name: "Inicio", path: "/" },
      { name: "Explorar", path: "/explorar" },
      { name: product.store.name, path: `/tienda/${product.store.id}` },
      { name: product.title, path: `/producto/${product.id}` },
    ]),
  ];
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }}
      />
      <ProductDetail product={product} reviews={reviews} related={related} />
    </>
  );
}
