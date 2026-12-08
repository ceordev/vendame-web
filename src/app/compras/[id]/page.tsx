import { OrderDetail } from "@/components/order-detail";
export const metadata = {
  title: "Detalle de pedido",
  robots: { index: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderDetail id={id} />;
}
