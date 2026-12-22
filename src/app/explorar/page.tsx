import type { Metadata } from "next";
import { getCatalog } from "@/lib/catalog";
import { Marketplace } from "@/components/marketplace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Explorar productos",
  description:
    "Explora miles de productos de tiendas verificadas por categoría, ciudad, estado y precio. Conversa directo con quien vende en Véndame.",
  alternates: { canonical: "/explorar" },
  openGraph: {
    title: "Explorar productos | Vendame",
    description:
      "Explora productos de tiendas verificadas por categoría, ciudad, estado y precio en Véndame.",
    url: "/explorar",
  },
};
export default async function Explore() {
  return <Marketplace catalog={await getCatalog()} explore />;
}
