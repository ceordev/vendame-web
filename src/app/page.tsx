import { getCatalog } from "@/lib/catalog";
import { Marketplace } from "@/components/marketplace";

export const dynamic = "force-dynamic";

export default async function Home() {
  return <Marketplace catalog={await getCatalog()} />;
}
