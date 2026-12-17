import { Suspense } from "react";
import { Orders } from "@/components/orders";
export const metadata = { title: "Mis compras", robots: { index: false } };
export default function Page() {
  return (
    <Suspense fallback={<div className="container loading">Cargando compras…</div>}>
      <Orders />
    </Suspense>
  );
}
