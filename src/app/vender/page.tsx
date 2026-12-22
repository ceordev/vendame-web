import Link from "next/link";
import {
  Store,
  Fingerprint,
  MessageCircle,
  Camera,
  Check,
  Crown,
  ArrowRight,
  ArrowDown,
  ShieldCheck,
  Sparkles,
  QrCode,
  Percent,
  Star,
  Truck,
  Package,
  ClipboardList,
  LayoutDashboard,
} from "lucide-react";
import { ScrollReveal } from "@/components/scroll-reveal";

export const metadata = {
  title: "Vende en Véndame · Abre tu tienda gratis",
  description:
    "Crea tu tienda gratis en Véndame, publica tus productos libremente, gestiona pedidos y conversa directo con tus compradores.",
  alternates: { canonical: "/vender" },
  openGraph: {
    title: "Vende en Véndame · Abre tu tienda gratis",
    description:
      "Crea tu tienda gratis en Véndame, publica tus productos, gestiona pedidos y cobra directo sin intermediarios.",
    url: "/vender",
    images: [
      {
        url: "/previews/store-resumen.webp",
        width: 1200,
        height: 760,
        alt: "Panel de gestión de Mi tienda en Véndame",
      },
    ],
  },
  twitter: {
    card: "summary_large_image" as const,
    title: "Vende en Véndame · Abre tu tienda gratis",
    description:
      "Crea tu tienda gratis en Véndame, publica tus productos y conversa directo con tus compradores.",
    images: ["/previews/store-resumen.webp"],
  },
};

const showcaseItems = [
  {
    badge: "PANEL DE CONTROL",
    icon: LayoutDashboard,
    title: "Todo tu negocio de un vistazo",
    description:
      "Apenas ingresas a Mi tienda ves tu resumen de operación, las ventas completadas y en proceso, tu cupo disponible y un bloque de acciones rápidas con lo urgente del día.",
    bullets: [
      "Resumen claro de ventas totales, completadas, en proceso y reembolsadas",
      "Alertas directas de pagos por confirmar y pedidos por enviar",
      "Menú lateral adaptable y compacto en escritorio y móvil",
    ],
    image: "/previews/store-resumen.webp",
    alt: "Vista real del resumen del panel de Mi tienda en Véndame",
    url: "vendame.app/mi-tienda",
    tone: "light",
  },
  {
    badge: "PEDIDOS Y CONFIRMACIONES",
    icon: ClipboardList,
    title: "Orden total en cada venta",
    description:
      "Separa las órdenes y pagos pendientes de tus pedidos en curso. Registra envíos con foto del paquete, guía de transporte y fecha estimada en pocos clics.",
    bullets: [
      "Dos pestañas claras: Pedidos activos y Órdenes por confirmar",
      "Filtros por estado y buscador para encontrar cualquier venta al instante",
      "Seguimiento paso a paso visible tanto para ti como para tu comprador",
    ],
    image: "/previews/store-pedidos.webp",
    alt: "Vista real de la gestión de pedidos y ventas en Véndame",
    url: "vendame.app/mi-tienda/ventas",
    tone: "lavender",
  },
  {
    badge: "CHAT Y ÓRDENES DE COMPRA",
    icon: MessageCircle,
    title: "Conversa y cierra ventas directo",
    description:
      "Tu bandeja de ventas está separada de tus compras. Envía ofertas personalizadas con múltiples productos, variantes y colores, y deja que el cliente pague con tu QR verificado.",
    bullets: [
      "Órdenes de compra interactivas con estado actualizado en el chat",
      "Modal de pago con tu QR o cuenta bancaria sin llenar el chat de capturas",
      "Bandeja separada para compras y ventas desde una misma cuenta",
    ],
    image: "/previews/store-chat.webp",
    alt: "Vista real del chat de ventas con comprador en Véndame",
    url: "vendame.app/mi-tienda/mensajes",
    tone: "light",
  },
  {
    badge: "TU VITRINA PÚBLICA",
    icon: Store,
    title: "Tu tienda lista para compartir",
    description:
      "Publica tus productos libremente y muéstralos en tu propio catálogo con precios, descuentos, stock y reputación. Además, los artículos mejor puntuados se destacan en la tienda general.",
    bullets: [
      "Publicación libre: cada producto que subes aparece en tu tienda",
      "Los productos mejor valorados ganan visibilidad en la tienda general",
      "Enlace único y código QR listos para pegar en Instagram, TikTok o WhatsApp",
    ],
    fanImages: [
      {
        src: "/previews/store-productos.webp",
        alt: "Gestión de productos y descuentos en Mi tienda",
        label: "Tus productos",
      },
      {
        src: "/previews/store-producto-detalle.webp",
        alt: "Vista real del detalle de un producto con botón de compra directa y carrito",
        label: "Detalle de producto",
      },
      {
        src: "/previews/store-catalogo-solo.webp",
        alt: "Vista pública del catálogo de productos de una tienda gratuita",
        label: "Catálogo público",
      },
    ],
    tone: "mint",
  },
] as const;

const onboardingSteps = [
  {
    number: "01",
    icon: Store,
    title: "Crea tu perfil de tienda",
    description:
      "Ingresa con tu cuenta de Véndame y completa el nombre de tu negocio, país, ciudad, categoría y moneda del catálogo.",
  },
  {
    number: "02",
    icon: Fingerprint,
    title: "Verifica tu identidad",
    description:
      "Registra tu documento de identidad (y registro fiscal si eres empresa). Tus archivos son privados y muestran tu titular verificado para dar confianza al cobrar.",
  },
  {
    number: "03",
    icon: Truck,
    title: "Configura envíos y cobros",
    description:
      "Elige si vendes solo en tu ciudad, a nivel nacional o internacional. Configura tus cuentas bancarias, QR o billeteras digitales para recibir pagos directos.",
  },
  {
    number: "04",
    icon: Camera,
    title: "Publica libremente y vende",
    description:
      "Sube fotos, descripción, variantes, stock y descuentos. Tus productos se publican en tu tienda al instante y los mejor puntuados llegan a la tienda general.",
  },
] as const;

const freePerks = [
  {
    icon: Package,
    title: "Hasta 6 productos activos",
    text: "Con hasta 2 variantes y 3 imágenes por producto para empezar sin costo.",
  },
  {
    icon: QrCode,
    title: "Enlace y QR propios",
    text: "Comparte tu tienda en redes sociales para que tus clientes compren directo.",
  },
  {
    icon: ShieldCheck,
    title: "Pago directo sin custodia",
    text: "Cobra por QR, transferencia o efectivo. Véndame no retiene tu dinero.",
  },
  {
    icon: Percent,
    title: "Descuentos y ofertas",
    text: "Aplica rebajas a productos individuales o a toda tu tienda cuando quieras.",
  },
  {
    icon: Star,
    title: "Destaca por reputación",
    text: "Las tiendas y productos mejor puntuados se muestran en la tienda general.",
  },
  {
    icon: MessageCircle,
    title: "Confirmación y seguimiento",
    text: "Controla disponibilidad, comprobantes de pago y envío desde un solo panel.",
  },
] as const;

export default function Page() {
  return (
    <div className="vender-landing">
      {/* 1. Vibrant Hero Band */}
      <section className="vender-hero-band">
        <div className="vender-hero-glow vender-hero-glow-a" aria-hidden="true" />
        <div className="vender-hero-glow vender-hero-glow-b" aria-hidden="true" />
        <div className="container vender-hero-grid">
          <ScrollReveal variant="up" className="vender-hero-copy">
            <span className="vender-pill">
              <Sparkles size={14} aria-hidden="true" />
              MODO TIENDA · EMPIEZA GRATIS
            </span>
            <h1>
              Tu tienda en línea,
              <br />
              <span>lista hoy</span> y a tu manera.
            </h1>
            <p>
              Abre tu espacio gratis en Véndame, publica tus productos
              libremente y atiende a tus clientes por chat. Los productos mejor
              puntuados también aparecen en la tienda general para que más
              personas te descubran.
            </p>
            <div className="vender-hero-actions">
              <Link href="/mi-tienda" className="button vender-btn-white">
                Crear mi tienda gratis
                <ArrowRight size={17} />
              </Link>
              <a href="#como-funciona-tienda" className="button vender-btn-ghost">
                Ver cómo se ve
                <ArrowDown size={16} />
              </a>
            </div>
            <div className="vender-hero-trust">
              <span>
                <Check size={14} /> Sin comisiones ocultas
              </span>
              <span>
                <Check size={14} /> Publicación libre
              </span>
              <span>
                <Check size={14} /> Pago directo a tu cuenta
              </span>
            </div>
          </ScrollReveal>

          <ScrollReveal variant="scale" delay={140} className="vender-hero-visual">
            <div className="landing-browser-frame is-hero">
              <div className="landing-browser-bar">
                <i />
                <i />
                <i />
                <span>vendame.app/tienda/tu-negocio</span>
              </div>
              <div className="landing-browser-viewport">
                <img
                  src="/previews/store-publica-gratis.png"
                  alt="Vista real de una tienda gratuita en Véndame con su catálogo de productos"
                />
              </div>
            </div>
            <div className="vender-float-chip is-top">
              <Check size={15} />
              <span>Publica libremente</span>
            </div>
            <div className="vender-float-chip is-bottom">
              <Star size={15} fill="currentColor" />
              <span>Los mejor puntuados destacan</span>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 2. Alternating Showcase Bands with Real Screenshots */}
      <div id="como-funciona-tienda" className="vender-showcase-wrap">
        <div className="container vender-section-intro">
          <ScrollReveal variant="up">
            <span className="eyebrow">MIRA TU TIENDA POR DENTRO</span>
            <h2>Capturas reales de cómo trabajarás cada día</h2>
            <p>
              Sin promesas vacías: así se ve el panel real desde donde
              administrarás tu catálogo, tus ventas y tus chats con clientes.
            </p>
          </ScrollReveal>
        </div>

        {showcaseItems.map((item, index) => {
          const Icon = item.icon;
          const reversed = index % 2 === 1;
          return (
            <section
              key={item.badge}
              className={`vender-feature-band is-${item.tone}`}
            >
              <div
                className={`container vender-feature-row${reversed ? " is-reversed" : ""}`}
              >
                <ScrollReveal
                  variant={reversed ? "right" : "left"}
                  className="vender-feature-media"
                >
                  {"fanImages" in item ? (
                    <div className="landing-fan-stack" aria-label="Vistas de productos, detalle y catálogo">
                      {item.fanImages.map((img, i) => (
                        <figure
                          key={img.src}
                          className={`landing-fan-card ${i === 0 ? "is-left" : i === 1 ? "is-center" : "is-right"}`}
                        >
                          <img src={img.src} alt={img.alt} loading="lazy" />
                          <figcaption>{img.label}</figcaption>
                        </figure>
                      ))}
                    </div>
                  ) : (
                    <div className="landing-browser-frame">
                      <div className="landing-browser-bar">
                        <i />
                        <i />
                        <i />
                        <span>{item.url}</span>
                      </div>
                      <div className="landing-browser-viewport">
                        <img src={item.image} alt={item.alt} loading="lazy" />
                      </div>
                    </div>
                  )}
                </ScrollReveal>

                <ScrollReveal
                  variant={reversed ? "left" : "right"}
                  delay={100}
                  className="vender-feature-copy"
                >
                  <span className="vender-feature-badge">
                    <Icon size={14} aria-hidden="true" />
                    {item.badge}
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <ul className="vender-feature-bullets">
                    {item.bullets.map((bullet) => (
                      <li key={bullet}>
                        <Check size={16} aria-hidden="true" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </ScrollReveal>
              </div>
            </section>
          );
        })}
      </div>

      {/* 3. Step-by-step Onboarding Band (Dark Contrast) */}
      <section className="vender-steps-band" id="paso-a-paso">
        <div className="container">
          <ScrollReveal variant="up" className="vender-section-intro is-dark">
            <span className="eyebrow">PASO A PASO</span>
            <h2>Cómo registrarte y abrir tu tienda</h2>
            <p>
              Todo el proceso toma solo unos minutos desde el navegador y con la
              misma cuenta que usas para comprar en Véndame.
            </p>
          </ScrollReveal>

          <div className="vender-steps-grid">
            {onboardingSteps.map((step, index) => {
              const Icon = step.icon;
              return (
                <ScrollReveal
                  key={step.number}
                  variant="up"
                  delay={index * 90}
                >
                  <article className="vender-step-card">
                    <div className="vender-step-head">
                      <span className="vender-step-num">{step.number}</span>
                      <span className="vender-step-icon" aria-hidden="true">
                        <Icon size={20} />
                      </span>
                    </div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>

          <ScrollReveal variant="up" delay={260} className="vender-steps-cta">
            <Link href="/mi-tienda" className="button vender-btn-white">
              Empezar mi registro ahora
              <ArrowRight size={17} />
            </Link>
            <Link href="/legal/vendedores" className="vender-dark-link">
              Leer términos para vendedores
            </Link>
          </ScrollReveal>
        </div>
      </section>

      {/* 4. Free Store Perks Band (Crisp White) */}
      <section className="vender-perks-band">
        <div className="container">
          <ScrollReveal variant="up" className="vender-section-intro">
            <span className="eyebrow">INCLUIDO DESDE EL DÍA UNO</span>
            <h2>Todo lo que trae tu Tienda Gratis</h2>
            <p>
              Empieza sin pagos mensuales ni comisiones ocultas. Cuando tu
              catálogo crezca, puedes pasar a Pro en cualquier momento.
            </p>
          </ScrollReveal>

          <div className="vender-perks-grid">
            {freePerks.map((perk, index) => {
              const Icon = perk.icon;
              return (
                <ScrollReveal key={perk.title} variant="up" delay={index * 60}>
                  <article className="vender-perk-card">
                    <span className="vender-perk-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <h3>{perk.title}</h3>
                    <p>{perk.text}</p>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Bridge CTA to Véndame Pro */}
      <section className="vender-pro-bridge-band">
        <div className="container">
          <ScrollReveal variant="scale">
            <div className="vender-pro-bridge-card">
              <div className="vender-pro-bridge-copy">
                <span className="vender-pro-bridge-pill">
                  <Crown size={14} aria-hidden="true" />
                  ¿QUIERES IR MÁS LEJOS?
                </span>
                <h2>Hazte Pro y dale tu propia marca a tu tienda</h2>
                <p>
                  Amplía tu catálogo hasta 35 productos, personaliza logo,
                  banner y colores propios, agrega puntos de recojo en mapa y
                  analiza tus ventas reales desde el panel Pro.
                </p>
                <div className="vender-hero-actions">
                  <Link href="/pro" className="button promo-gold">
                    <Crown size={16} />
                    Conoce Véndame Pro
                    <ArrowRight size={17} />
                  </Link>
                  <Link href="/mi-tienda" className="button vender-btn-ghost">
                    Empezar gratis primero
                  </Link>
                </div>
              </div>
              <div className="vender-pro-bridge-preview">
                <img
                  src="/previews/pro-tienda.png"
                  alt="Ejemplo real de una tienda con identidad de marca Véndame Pro"
                  loading="lazy"
                />
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </div>
  );
}
