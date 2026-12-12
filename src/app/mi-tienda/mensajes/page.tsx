import { Suspense } from "react";
import { Messages } from "@/components/messages";
export const metadata = { title: "Conversaciones de mi tienda" };
export default function Page() {
  return (
    <Suspense fallback={<p className="loading">Cargando conversaciones…</p>}>
      <Messages />
    </Suspense>
  );
}
