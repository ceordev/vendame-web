import { Account } from "@/components/account";
import { Suspense } from "react";
export const metadata = { title: "Mi cuenta", robots: { index: false } };
export default function Page() {
  return (
    <Suspense fallback={<div className="loading">Cargando tu cuenta…</div>}>
      <Account />
    </Suspense>
  );
}
