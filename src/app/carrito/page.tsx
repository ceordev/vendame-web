import { Suspense } from "react";
import { Cart } from "@/components/cart";
export const metadata = { title: "Mi carrito", robots: { index: false } };
export default function Page() {
  return (
    <Suspense fallback={<div className="container loading">Cargando carrito…</div>}>
      <Cart />
    </Suspense>
  );
}
