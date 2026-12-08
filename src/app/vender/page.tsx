import Link from "next/link";
import { Store, Fingerprint, MessageCircle, Camera } from "lucide-react";
export const metadata = { title: "Vende en Vendame" };
export default function Page() {
  return (
    <div className="container page-shell">
      <section className="seller-hero">
        <Store size={40} strokeWidth={1.5} />
        <span className="eyebrow">HECHO PARA LO QUE TÚ VENDES</span>
        <h1>
          Tu negocio tiene una historia.
          <br />
          Aquí encuentra a quién contarla.
        </h1>
        <p>
          Desde eso que ya no usas hasta el emprendimiento que sueñas hacer
          crecer. Conecta con compradores y haz crecer tu negocio.
        </p>
        <Link href="/mi-tienda" className="button primary">
          Crear o administrar mi tienda
        </Link>
        <Link href="/legal/vendedores" className="text-link seller-legal-link">
          Conocer los términos para vendedores
        </Link>
        <div className="seller-types">
          <span>Ventas ocasionales</span>
          <span>Emprendedores</span>
          <span>Tiendas y negocios</span>
        </div>
      </section>
      <section style={{ marginTop: 42 }}>
        <div className="section-title">
          <div>
            <span className="eyebrow muted">EMPIEZA CON LO QUE TIENES</span>
            <h2>Tu tienda, paso a paso</h2>
          </div>
        </div>
        <div className="steps-grid">
          <article className="step-card">
            <Store size={28} />
            <h2>Dale vida a tu tienda</h2>
            <p>
              Elige tu tipo de venta, nombre, ciudad y categoría. Usa la misma
              cuenta de Vendame desde la web o las apps.
            </p>
          </article>
          <article className="step-card">
            <Fingerprint size={28} />
            <h2>Presenta quién está detrás</h2>
            <p>
              Completa tu identidad con tu CI. Si tienes una tienda, añade
              también el NIT del negocio. Tus documentos son privados.
            </p>
          </article>
          <article className="step-card">
            <Camera size={28} />
            <h2>Comparte tus productos</h2>
            <p>
              Añade fotos, descripción, precio, variantes y stock desde Mi
              tienda. Las publicaciones aprobadas aparecerán en el catálogo de
              la web y las apps.
            </p>
          </article>
        </div>
      </section>
      <div className="local-banner">
        <MessageCircle size={37} color="#5e17eb" />
        <div>
          <h2>Una venta empieza con una conversación.</h2>
          <p>
            Acuerda precio, pago y entrega directamente con cada comprador. La
            gestión de tu tienda, sus documentos y su inventario está disponible
            desde Mi tienda.
          </p>
        </div>
        <Link href="/mensajes" className="button white">
          Abrir mis mensajes
        </Link>
      </div>
    </div>
  );
}
