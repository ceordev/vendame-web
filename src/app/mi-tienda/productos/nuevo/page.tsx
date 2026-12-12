import { SellerDashboard } from "@/components/seller-dashboard";
export const metadata = { title: "Crear producto" };
export default function Page() {
  return <SellerDashboard section="products" startNew />;
}
