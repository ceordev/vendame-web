import Link from "next/link";
import { Search } from "lucide-react";
export default function NotFound() {
  return (
    <div className="container empty-state" style={{ minHeight: "55vh" }}>
      <Search size={42} />
      <h1>Este hallazgo ya no está por aquí</h1>
      <p>
        La página o publicación no está disponible. Hay más cosas por descubrir.
      </p>
      <Link href="/explorar" className="button primary">
        Volver a explorar
      </Link>
    </div>
  );
}
