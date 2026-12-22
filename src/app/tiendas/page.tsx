import type { Metadata } from "next";
import { getCachedStores } from "@/lib/catalog";
import { StoresDirectory } from "@/components/stores-directory";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Descubre tiendas",
  description:
    "Conoce tiendas verificadas y emprendimientos locales en Véndame. Filtra por categoría, ciudad y reputación, y compra directo.",
  alternates: { canonical: "/tiendas" },
  openGraph: {
    title: "Descubre tiendas | Vendame",
    description:
      "Conoce tiendas verificadas y emprendimientos locales en Véndame. Explora sus catálogos y conversa directo.",
    url: "/tiendas",
  },
};

export default async function Page() {
  let error = false;
  const stores = await getCachedStores().catch(() => {
    error = true;
    return [];
  });
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <span className="eyebrow muted">
          EL TALENTO DETRÁS DE CADA PRODUCTO
        </span>
        <h1>Tiendas con algo para ti</h1>
        <p>
          Descubre negocios verificados y emprendimientos locales. Explora por
          categoría, revisa su reputación y conversa directamente.
        </p>
      </div>
      <StoresDirectory stores={stores} error={error} />
    </div>
  );
}
