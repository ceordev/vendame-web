import { Favorites } from "@/components/favorites";
export const metadata = { title: "Mis favoritos", robots: { index: false } };
export default function Page() {
  return <Favorites products={[]} />;
}
