import { ProLanding } from "@/components/pro-landing";
export const metadata = {
  title: "Vendame Pro · Herramientas y planes para tu tienda",
  description:
    "Conoce Vendame Pro: más catálogo, identidad comercial, analítica, puntos de recojo y soporte prioritario. Consulta los planes y precios vigentes.",
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string }>;
}) {
  return <ProLanding initialContactPlanId={(await searchParams).contact} />;
}
