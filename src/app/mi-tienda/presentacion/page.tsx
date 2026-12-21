import { SellerDashboard } from "@/components/seller-dashboard";
export const metadata = { title: "Configuración de mi tienda" };
type PresentationTab =
  | "general"
  | "identity"
  | "location"
  | "contact"
  | "payments";
const validTabs = new Set<PresentationTab>([
  "general",
  "identity",
  "location",
  "contact",
  "payments",
]);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab =
    tab && validTabs.has(tab as PresentationTab)
      ? (tab as PresentationTab)
      : "general";
  return <SellerDashboard section="profile" initialTab={initialTab} />;
}
