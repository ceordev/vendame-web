import { Suspense } from "react";
import { Messages } from "@/components/messages";
export const metadata = { title: "Mis mensajes", robots: { index: false } };
export default function Page() {
  return (
    <Suspense fallback={<p className="loading">Cargando mensajes…</p>}>
      <Messages />
    </Suspense>
  );
}
