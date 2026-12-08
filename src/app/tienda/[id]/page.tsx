import { getStore, queryCatalog } from "@/lib/catalog";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { BadgeCheck, MapPin, Store } from "lucide-react";
import { StoreSafety } from "@/components/store-safety";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const s = await getStore(id);
  return {
    title: s?.name || "Tienda",
    description: s?.description,
  };
}
export default async function Page({ params }: Props) {
  const { id } = await params;
  const s = await getStore(id);
  if (!s) notFound();
  const catalog = await queryCatalog({ storeId: id });
  const products = catalog.products;
  return (
    <div className="container page-shell">
      {catalog.error && (
        <p className="form-status form-error" role="alert">
          {catalog.error}
        </p>
      )}
      <div className="store-hero">
        <span className="store-avatar">
          {s.logo ? <img src={s.logo} alt="" /> : <Store size={42} />}
        </span>
        <div>
          <h1>
            {s.name}
            {s.verified && <BadgeCheck size={25} />}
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
