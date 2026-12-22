import type { Metadata } from "next";
import { ProLanding } from "@/components/pro-landing";
export const metadata: Metadata = {
  title: "Vendame Pro · Herramientas y planes para tu tienda",
  description:
    "Conoce Vendame Pro: más catálogo, identidad comercial, analítica, puntos de recojo y soporte prioritario. Consulta los planes y precios vigentes.",
  alternates: { canonical: "/pro" },
  openGraph: {
    title: "Vendame Pro · Herramientas y planes para tu tienda",
    description:
      "Más catálogo, tienda con tu propia marca, analítica comercial y puntos de recojo con Vendame Pro.",
    url: "/pro",
    images: [
      {
        url: "/previews/pro-tienda.webp",
        width: 1200,
        height: 760,
        alt: "Tienda personalizada con Véndame Pro",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Vendame Pro · Herramientas y planes para tu tienda",
    description:
      "Más catálogo, identidad comercial, analítica y puntos de recojo con Vendame Pro.",
    images: ["/previews/pro-tienda.webp"],
  },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string }>;
}) {
  return <ProLanding initialContactPlanId={(await searchParams).contact} />;
}
