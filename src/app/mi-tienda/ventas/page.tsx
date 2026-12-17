import { Suspense } from "react";
import { Orders } from "@/components/orders";
export const metadata = { title: "Ventas de mi tienda" };
export default function Page() {
  return (
    <Suspense fallback={<div className="container loading">Cargando ventas…</div>}>
      <Orders seller workspace />
    </Suspense>
  );
}
