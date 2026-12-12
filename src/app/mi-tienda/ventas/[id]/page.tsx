import { OrderDetail } from "@/components/order-detail";
export const metadata = { title: "Pedido de mi tienda" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <OrderDetail id={(await params).id} />;
}
