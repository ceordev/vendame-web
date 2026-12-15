import { getProduct, getProductReviews, queryCatalog } from "@/lib/catalog";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/product-detail";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const p = await getProduct(id);
  return {
    title: p?.title || "Producto",
    description: p?.description.slice(0, 160),
  };
}
export default async function ProductPage({ params }: Props) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  const [{ products }, reviews] = await Promise.all([
    queryCatalog({ category: product.category }),
    getProductReviews(id),
  ]);
  return (
    <ProductDetail
      product={product}
      reviews={reviews}
      related={products
        .filter(
          (p) =>
            p.id !== id &&
            (p.category === product.category ||
              p.store.id === product.store.id),
        )
        .slice(0, 4)}
    />
  );
}
