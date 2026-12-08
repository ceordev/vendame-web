import { Orders } from "@/components/orders";
export const metadata = { title: "Mis ventas", robots: { index: false } };
export default function Page() {
  return <Orders seller />;
}
