import { getCatalog } from "@/lib/catalog";
import { Favorites } from "@/components/favorites";
export const metadata = { title: "Mis favoritos", robots: { index: false } };
export default async function Page() {
  return <Favorites products={(await getCatalog()).products} />;
}
