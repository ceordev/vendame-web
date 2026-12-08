import { getCatalog } from "@/lib/catalog";
import { Marketplace } from "@/components/marketplace";
export const metadata = { title: "Explorar productos" };
export default async function Explore() {
  return <Marketplace catalog={await getCatalog()} explore />;
}
