import Link from "next/link";
import {
  Store,
  Fingerprint,
  MessageCircle,
  Camera,
  Check,
  Crown,
  ArrowRight,
} from "lucide-react";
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
          crecer. Abre tu tienda gratis, publica tu catálogo y escala con
          Véndame Pro cuando lo necesites.
        </p>
        <div className="seller-hero-actions">
          <Link href="/mi-tienda" className="button primary">
            Crear mi tienda gratis
            <ArrowRight size={17} />
          </Link>
          <Link href="/pro" className="button outlined">
            <Crown size={16} />
            Conocer Véndame Pro
          </Link>
        </div>
        <Link href="/legal/vendedores" className="text-link seller-legal-link">
          Conocer los términos para vendedores
        </Link>
        <div className="seller-types">
          <span>Ventas ocasionales</span>
          <span>Emprendedores</span>
          <span>Tiendas y negocios</span>
        </div>
      </section>

      <section className="vender-plans-section">
        <div className="section-title">
          <div>
            <span className="eyebrow muted">ELIGE CÓMO EMPEZAR</span>
            <h2>Empieza gratis y crece con Véndame Pro</h2>
          </div>
          <Link href="/pro" className="text-link">
            Ver precios y beneficios Pro
          </Link>
        </div>
        <div className="vender-plans-grid">
          <article className="content-card vender-plan-card">
            <span className="eyebrow muted">PLAN INICIAL</span>
            <h3>Tienda Gratis</h3>
            <p className="field-hint">
              Ideal para empezar a vender hoy sin comisiones ocultas ni pagos mensuales.
            </p>
            <ul className="vender-plan-list">
              <li>
                <Check size={16} /> Hasta 6 productos activos en el catálogo
              </li>
              <li>
                <Check size={16} /> Hasta 2 variantes por producto
              </li>
              <li>
                <Check size={16} /> Chat directo con compradores y enlace de tienda
              </li>
              <li>
                <Check size={16} /> Descuentos y ofertas en tus productos
              </li>
            </ul>
            <Link href="/mi-tienda" className="button outlined">
              Crear mi tienda gratis
            </Link>
          </article>
          <article className="content-card vender-plan-card is-pro">
            <span className="eyebrow">
              <Crown size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
              PARA NEGOCIOS EN CRECIMIENTO
            </span>
            <h3>Véndame Pro</h3>
            <p className="field-hint">
              Personaliza tu marca, amplía tu catálogo y decide con métricas reales.
            </p>
            <ul className="vender-plan-list">
              <li>
                <Check size={16} /> Hasta 100 productos activos y 4 variantes por producto
              </li>
              <li>
                <Check size={16} /> Identidad visual propia: logo, banner y colores de tienda
              </li>
              <li>
                <Check size={16} /> Puntos de recojo en mapa y analítica de operaciones
              </li>
              <li>
                <Check size={16} /> Canal directo de soporte prioritario
              </li>
            </ul>
            <div className="vender-plan-actions">
              <Link href="/mi-tienda" className="button primary">
                Crear tienda y activar Pro
              </Link>
              <Link href="/pro" className="text-link">
                Ver detalles del plan
              </Link>
            </div>
          </article>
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
        <Link href="/mi-tienda" className="button white">
          Ir al alta de tienda
        </Link>
      </div>
    </div>
  );
}
