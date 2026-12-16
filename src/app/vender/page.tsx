import Link from "next/link";
import {
  Store,
  Fingerprint,
  MessageCircle,
  Camera,
  Check,
  Crown,
  ArrowRight,
  ChartNoAxesCombined,
  Palette,
  MapPin,
  Headset,
  Package,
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
            <div className="vender-panel-preview" aria-hidden="true">
              <div className="vender-preview-chrome">
                <span />
                <span />
                <span />
                <small>vendame · Panel Gratis</small>
              </div>
              <div className="vender-preview-body">
                <div className="vender-preview-row">
                  <span className="vender-preview-pill">
                    <Package size={12} /> 4 / 6 productos
                  </span>
                  <span className="vender-preview-pill">Hasta 2 variantes</span>
                </div>
                <div className="vender-preview-mini-cards">
                  <div>
                    <strong>Catálogo público</strong>
                    <span>Enlace y QR propios</span>
                  </div>
                  <div>
                    <strong>Chat directo</strong>
                    <span>Acuerda pago y entrega</span>
                  </div>
                </div>
              </div>
            </div>
            <ul className="vender-plan-list">
              <li>
                <Check size={16} /> Hasta 6 productos activos en el catálogo
              </li>
              <li>
                <Check size={16} /> Hasta 2 variantes y 3 imágenes por producto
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
            <div className="vender-panel-preview is-pro" aria-hidden="true">
              <div className="vender-preview-chrome">
                <span />
                <span />
                <span />
                <small>vendame · Panel Pro</small>
              </div>
              <div className="vender-preview-body">
                <div className="vender-preview-banner-mock">
                  <span className="vender-preview-logo-mock">
                    <Store size={14} />
                  </span>
                  <div>
                    <strong>Tu marca, tus colores</strong>
                    <span>Banner, logo y tema 60-30-10</span>
                  </div>
                  <em>PRO</em>
                </div>
                <div className="vender-preview-row">
                  <span className="vender-preview-pill is-pro">
                    <Package size={12} /> 35 productos
                  </span>
                  <span className="vender-preview-pill is-pro">
                    4 variantes · 5 fotos
                  </span>
                  <span className="vender-preview-pill is-pro">
                    <ChartNoAxesCombined size={12} /> Analítica
                  </span>
                </div>
                <div className="vender-preview-pro-icons">
                  <span>
                    <Palette size={12} /> Identidad
                  </span>
                  <span>
                    <MapPin size={12} /> Mapa recojo
                  </span>
                  <span>
                    <Headset size={12} /> Soporte fijado
                  </span>
                </div>
              </div>
            </div>
            <ul className="vender-plan-list">
              <li>
                <Check size={16} /> Hasta 35 productos activos, 4 variantes y 5 imágenes por producto
              </li>
              <li>
                <Check size={16} /> Identidad visual propia: logo, banner y colores de tienda
              </li>
              <li>
                <Check size={16} /> Puntos de recojo en mapa y analítica de operaciones
              </li>
              <li>
                <Check size={16} /> Soporte prioritario y pago anual ahorrando 1 mes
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

      <section className="vender-showcase-section">
        <div className="section-title">
          <div>
            <span className="eyebrow muted">MIRA CÓMO SE VE POR DENTRO</span>
            <h2>Tu tienda pública y tus datos, antes de empezar</h2>
          </div>
        </div>
        <div className="vender-showcase-grid">
          <article className="vender-mock-card">
            <div className="vender-mock-header">
              <span className="vender-mock-tag">Plan Gratis</span>
              <h3>Tienda lista en minutos</h3>
              <p>
                Tu catálogo limpio con hasta 6 productos activos, 2 variantes y
                botón directo para conversar por chat.
              </p>
            </div>
            <div className="vender-mock-screen" aria-hidden="true">
              <div className="vender-mock-store-free">
                <div className="vender-mock-store-head">
                  <span className="vender-mock-avatar">T</span>
                  <div>
                    <strong>Tienda Local</strong>
                    <span>La Paz · 4.9 ★ · 6 productos</span>
                  </div>
                </div>
                <div className="vender-mock-products-row">
                  <div>
                    <i className="mock-img-box" />
                    <strong>Bs 120</strong>
                    <span>2 opciones</span>
                  </div>
                  <div>
                    <i className="mock-img-box" />
                    <strong>Bs 85</strong>
                    <span>Nuevo</span>
                  </div>
                </div>
              </div>
            </div>
          </article>

          <article className="vender-mock-card is-pro">
            <div className="vender-mock-header">
              <span className="vender-mock-tag is-pro">Véndame Pro</span>
              <h3>Tienda con identidad de marca</h3>
              <p>
                Banner personalizado, logo encuadrado, paleta de colores propia,
                puntos de recojo en mapa, 100 productos y 4 variantes.
              </p>
            </div>
            <div className="vender-mock-screen" aria-hidden="true">
              <div className="vender-mock-store-pro">
                <div className="vender-mock-pro-banner">
                  <span className="vender-mock-avatar is-pro">M</span>
                  <div>
                    <strong>Marca Studio</strong>
                    <span>Santa Cruz · 98% ventas exitosas</span>
                  </div>
                </div>
                <div className="vender-mock-pro-strip">
                  <span>
                    <MapPin size={11} /> 3 puntos de recojo
                  </span>
                  <span>-20% OFERTA</span>
                </div>
                <div className="vender-mock-products-row">
                  <div>
                    <i className="mock-img-box is-pro" />
                    <strong className="is-offer">Bs 199</strong>
                    <span>4 opciones</span>
                  </div>
                  <div>
                    <i className="mock-img-box is-pro" />
                    <strong>Bs 340</strong>
                    <span>Envío nacional</span>
                  </div>
                </div>
              </div>
            </div>
          </article>

          <article className="vender-mock-card is-pro">
            <div className="vender-mock-header">
              <span className="vender-mock-tag is-pro">Analítica Pro</span>
              <h3>Decide con números reales</h3>
              <p>
                Consulta ingresos por mes o año, productos más vendidos,
                clientes recurrentes y desempeño de entregas en un solo panel.
              </p>
            </div>
            <div className="vender-mock-screen" aria-hidden="true">
              <div className="vender-mock-analytics">
                <div className="vender-mock-kpis">
                  <div>
                    <small>Ventas del mes</small>
                    <strong>Bs 4.820</strong>
                  </div>
                  <div>
                    <small>Tasa exitosa</small>
                    <strong>96%</strong>
                  </div>
                  <div>
                    <small>Recurrentes</small>
                    <strong>38%</strong>
                  </div>
                </div>
                <div className="vender-mock-bars">
                  <span style={{ height: "42%" }} />
                  <span style={{ height: "58%" }} />
                  <span style={{ height: "49%" }} />
                  <span style={{ height: "76%" }} />
                  <span style={{ height: "68%" }} />
                  <span style={{ height: "94%" }} className="is-peak" />
                </div>
                <div className="vender-mock-tabs-row">
                  <span className="is-active">Resumen</span>
                  <span>Productos</span>
                  <span>Clientes</span>
                  <span>Logística</span>
                </div>
              </div>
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
