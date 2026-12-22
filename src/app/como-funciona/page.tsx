import type { Metadata } from "next";
import Link from "next/link";
import { Search, MessageCircle, Package } from "lucide-react";
export const metadata: Metadata = {
  title: "Cómo funciona Vendame",
  description:
    "Aprende cómo comprar y vender en Véndame: explora productos, conversa directo con cada tienda, acuerda el pago sin intermediarios y sigue tus pedidos.",
  alternates: { canonical: "/como-funciona" },
  openGraph: {
    title: "Cómo funciona Vendame",
    description:
      "Explora productos, conversa directo con tiendas verificadas y acuerda tu entrega en Véndame.",
    url: "/como-funciona",
  },
};
export default function Page() {
  return (
    <div className="container page-shell">
      <div className="seller-hero">
        <span className="eyebrow">COMPRA CONVERSANDO</span>
        <h1>
          Encuentra. Conversa.
          <br />
          Hazlo tuyo.
        </h1>
        <p>
          Vendame conecta a quienes buscan algo especial con las personas que lo
          tienen.
        </p>
        <Link href="/explorar" className="button primary">
          Empezar a descubrir
        </Link>
      </div>
      <div className="steps-grid">
        <article className="step-card">
          <Search />
          <h2>Encuentra lo que va contigo</h2>
          <p>
            Explora productos, filtra por categoría y ciudad, y guarda los que
            te gusten. Revisa su estado, variantes y disponibilidad.
          </p>
        </article>
        <article className="step-card">
          <MessageCircle />
          <h2>Conoce a quien vende</h2>
          <p>
            Pregunta lo que necesites. Desde el carrito puedes enviar una
            solicitud de compra de productos de una misma tienda.
          </p>
        </article>
        <article className="step-card">
          <Package />
          <h2>Acuerda los detalles</h2>
          <p>
            Coordina el precio, el método de pago y la entrega por chat. El
            pedido se crea cuando el vendedor confirma el acuerdo y el pago.
          </p>
        </article>
      </div>
      <section className="text-page" style={{ marginTop: 35 }}>
        <h2>Sobre tus pagos</h2>
        <p>
          Pagas directamente al vendedor por el medio que acuerden. Vendame no
          procesa, retiene ni custodia el dinero. Antes de transferir, comprueba
          que el titular de la cuenta o QR coincida con la identidad verificada
          del vendedor o su negocio.
        </p>
        <h2>Una cuenta para la app y la web</h2>
        <p>
          Usa el mismo correo y contraseña. Tus conversaciones, pedidos y tienda
          pertenecen a la misma cuenta. Puedes crear tu tienda, administrar el
          inventario y gestionar pedidos desde la web. Los cambios se comparten
          con las apps de Vendame.
        </p>
      </section>
    </div>
  );
}
