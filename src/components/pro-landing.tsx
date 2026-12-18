"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChartNoAxesCombined,
  Palette,
  MapPin,
  MessageCircle,
  Package,
  ShieldCheck,
  Users,
  TrendingUp,
  Clock,
  Globe,
} from "lucide-react";
import { usePublicOffer } from "./public-offer-provider";
import { AppDownload } from "./app-download";
import { ProMarketSelector } from "./pro-market-selector";
import { ProSalesContact } from "./pro-sales-contact";
import { ScrollReveal } from "./scroll-reveal";
import { money } from "@/lib/types";

const proShowcaseItems = [
  {
    badge: "PANEL DE DISEÑO PRO",
    icon: Palette,
    title: "Diseña tu marca sin tocar código",
    description:
      "Sube tu logo y banner, ajusta el encuadre exacto y elige tu paleta de colores (principal, acento y énfasis). El sistema calcula automáticamente los contrastes legibles.",
    bullets: [
      "Logo, banner y posición personalizada con vista previa inmediata",
      "Paletas sugeridas listas para usar o tus propios colores de marca",
      "Botón directo de vista previa para comprobar cómo lo ven tus clientes",
    ],
    image: "/previews/pro-diseno.png",
    alt: "Vista real del panel de diseño e identidad visual de Véndame Pro",
    url: "vendame.app/mi-tienda/presentacion",
    tone: "dark",
  },
  {
    badge: "TU TIENDA CON IDENTIDAD PROPIA",
    icon: Globe,
    title: "Una experiencia 100% con tus colores",
    description:
      "Tu identidad visual no se queda solo en el banner: se aplica de forma coherente en tu vitrina pública, cada ficha de producto, el carrito, el checkout y el seguimiento de pedido.",
    bullets: [
      "Banner destacado, aviso público, reputación y redes sociales en portada",
      "Ubicación en mapa y hasta 10 puntos de recojo configurables",
      "Checkout y seguimiento de pedido teñidos con los colores de tu marca",
    ],
    image: "/previews/pro-tienda.png",
    alt: "Vista real de una tienda pública personalizada con Véndame Pro",
    url: "vendame.app/tienda/tu-marca",
    tone: "warm",
  },
  {
    badge: "ANALÍTICA COMERCIAL",
    icon: ChartNoAxesCombined,
    title: "Decide con datos reales de tus ventas",
    description:
      "Entiende qué productos se venden mejor, cuál es tu ticket promedio, qué porcentaje de clientes vuelve a comprarte y cuántas órdenes se convierten en ventas completadas.",
    bullets: [
      "Indicadores por mes y año: ticket promedio, recompra y conversión",
      "Gráficos de evolución de ventas e ingresos netos de productos",
      "Pestañas dedicadas para Resumen, Productos, Clientes, Logística y Marketing",
    ],
    image: "/previews/pro-analitica.png",
    alt: "Vista real del panel de operaciones y analítica en Véndame Pro",
    url: "vendame.app/mi-tienda/operaciones",
    tone: "dark",
  },
  {
    badge: "CATÁLOGO AMPLIADO",
    icon: Package,
    title: "Un escaparate con más productos y ofertas",
    description:
      "Pasa de 6 a 35 productos activos, con hasta 4 variantes y 5 imágenes por publicación. Aplica descuentos globales a toda tu tienda o promociones puntuales cuando quieras.",
    bullets: [
      "Hasta 35 productos activos, 4 variantes y 5 fotografías por producto",
      "Descuento global de tienda con etiqueta de oferta en un solo clic",
      "10 días de margen al renovar para mantener tu tienda y beneficios intactos",
    ],
    image: "/previews/store-productos.png",
    alt: "Vista real del gestor de catálogo ampliado con descuentos globales en Véndame Pro",
    url: "vendame.app/mi-tienda/productos",
    tone: "warm",
  },
] as const;
const benefits = [
  [
    Package,
    "Más catálogo, más posibilidades",
    "Amplía la cantidad de productos activos al cupo de tu plan. Organiza tu inventario y sigue trabajando con las fotografías y variantes de cada publicación.",
  ],
  [
    Palette,
    "Una tienda con tu identidad",
    "Personaliza logo, banner y encuadres. Elige tus colores principal, de fondo y de énfasis, y añade descripción, novedades y enlaces sociales.",
  ],
  [
    ChartNoAxesCombined,
    "Analítica para tomar decisiones",
    "Consulta ventas netas, ticket promedio, tasa de éxito y evolución de ventas. Compara mes, año o el historial completo de tu negocio.",
  ],
  [
    Users,
    "Conoce el comportamiento de compra",
    "Revisa clientes nuevos y recurrentes, productos más vendidos y conversión de solicitudes de compra. Los datos provienen de las operaciones de tu tienda.",
  ],
  [
    MapPin,
    "Más formas de coordinar entregas",
    "Configura tu ubicación, modalidad de negocio y hasta diez puntos de recojo con dirección, coordenadas e instrucciones para tus compradores.",
  ],
  [
    MessageCircle,
    "Soporte prioritario, en un solo lugar",
    "Conversa con el equipo Vendame en el canal privado de tu tienda. Mantén el contexto de tus consultas desde la app de vendedores o el navegador.",
  ],
] as const;
export function ProLanding({
  initialContactPlanId,
}: {
  initialContactPlanId?: string;
}) {
  const { offer, loading, error, refresh, market, setMarket } =
    usePublicOffer();
  const [contactPlanId, setContactPlanId] = useState(
    initialContactPlanId || "",
  );
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const hasAnnualOption = Boolean(
    offer?.plans.some(
      (plan) =>
        plan.annual_enabled &&
        plan.interval_months === 1 &&
        plan.annual_price !== null,
    ),
  );
  const contactPlan = offer?.plans.find(
    (plan) => plan.id === contactPlanId && plan.international_price !== null,
  );
  useEffect(() => {
    if (initialContactPlanId) setMarket("international");
  }, [initialContactPlanId, setMarket]);
  const first = offer?.plans[0];
  return (
    <div className="pro-landing pro-landing-v2">
      <div className="pro-hero-band">
        <div className="container">
          <section className="pro-public-hero">
            <ScrollReveal variant="up">
              <span className="pro-public-brand">
                <img src="/brand/isotipo-pro.png" alt="" width={44} height={44} />
                véndame <b>PRO</b>
              </span>
              <h1>
                Tu negocio tiene potencial.
                <br />
                <em>Dale las herramientas.</em>
              </h1>
              <p>
                Un espacio de trabajo para quienes venden en serio: más catálogo,
                identidad comercial y una mirada completa a lo que pasa en tu
                tienda.
              </p>
              <div className="promo-actions">
                <a className="button promo-gold" href="#planes-pro">
                  Conocer los planes <ArrowUpRight size={18} />
                </a>
                <Link className="pro-hero-secondary" href="/pro/herramientas">
                  Entrar a mis herramientas
                </Link>
              </div>
              <div className="pro-hero-notes">
                <span>
                  <Check size={15} /> Se activa sobre tu tienda actual
                </span>
                <span>
                  <Check size={15} /> Ahorra 1 mes con pago anual
                </span>
              </div>
            </ScrollReveal>
            <ScrollReveal variant="scale" delay={140}>
              <div className="pro-hero-workspace">
                <div className="workspace-top">
                  <span className="window-dots">● ● ●</span>
                  <span>El siguiente nivel de tu tienda</span>
                </div>
                <div className="workspace-brand">
                  <img src="/brand/isotipo-pro.png" alt="" width={66} height={66} />
                  <div>
                    <small>TU ESPACIO DE TRABAJO</small>
                    <strong>
                      Todo tu negocio.
                      <br />
                      Una misma cuenta.
                    </strong>
                  </div>
                </div>
                <div className="workspace-capacity">
                  <span>Tu catálogo Pro</span>
                  <strong>
                    {first ? first.product_limit : "35"}
                    <small>
                      {first
                        ? "productos activos en este plan"
                        : "productos activos para crecer"}
                    </small>
                  </strong>
                  <i />
                </div>
                <div className="workspace-tools">
                  <span>
                    <ChartNoAxesCombined />
                    Analítica
                  </span>
                  <span>
                    <Palette />
                    Identidad
                  </span>
                  <span>
                    <MapPin />
                    Ubicaciones
                  </span>
                  <span>
                    <MessageCircle />
                    Soporte
                  </span>
                </div>
                <p>
                  <ShieldCheck size={16} /> Se habilita al confirmar tu suscripción
                  vigente.
                </p>
              </div>
            </ScrollReveal>
          </section>
        </div>
      </div>

      <div className="pro-strip-band">
        <div className="container">
          <ScrollReveal variant="up">
            <section className="pro-value-strip">
              {[
                [Globe, "Marca en cada pantalla", "Tienda, producto, carrito y seguimiento"],
                [TrendingUp, "Datos de tu tienda", "Ventas, clientes y entregas"],
                [Clock, "Tú decides renovar", "10 días de margen al vencer tu período"],
              ].map(([Icon, title, description]) => (
                <div key={String(title)}>
                  <Icon size={23} />
                  <span>
                    <strong>{String(title)}</strong>
                    <small>{String(description)}</small>
                  </span>
                </div>
              ))}
            </section>
          </ScrollReveal>
        </div>
      </div>

      <div className="pro-showcase-bands" id="ver-pro-por-dentro">
        <div className="pro-showcase-intro-band">
          <div className="container">
            <ScrollReveal variant="up" className="pro-section-heading">
              <span className="eyebrow">ASÍ SE VE VÉNDAME PRO</span>
              <h2>Capturas reales de las herramientas que desbloqueas</h2>
              <p>
                Conservas tu cuenta, tus productos y tus clientes. Al activar
                Pro, tu tienda se transforma por dentro y por fuera.
              </p>
            </ScrollReveal>
          </div>
        </div>
        {proShowcaseItems.map((item, index) => {
          const Icon = item.icon;
          const reversed = index % 2 === 1;
          return (
            <section
              key={item.badge}
              className={`pro-feature-band is-${item.tone}`}
            >
              <div
                className={`container vender-feature-row${reversed ? " is-reversed" : ""}`}
              >
                <ScrollReveal
                  variant={reversed ? "right" : "left"}
                  className="vender-feature-media"
                >
                  <div className={`landing-browser-frame${item.tone === "dark" ? " is-dark-frame" : ""}`}>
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
                </ScrollReveal>
                <ScrollReveal
                  variant={reversed ? "left" : "right"}
                  delay={100}
                  className={`vender-feature-copy${item.tone === "dark" ? " is-on-dark" : ""}`}
                >
                  <span className={`vender-feature-badge${item.tone === "dark" ? " is-gold" : " is-pro-warm"}`}>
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

      <div className="pro-light-band">
        <div className="container">
          <section className="pro-benefits-section">
            <ScrollReveal variant="up">
              <div className="pro-section-heading">
                <span className="eyebrow muted">MÁS QUE UN CUPO DE PRODUCTOS</span>
                <h2>
                  Herramientas que trabajan
                  <br />
                  con tu manera de vender.
                </h2>
                <p>
                  Pro amplía tu tienda actual. Conservas tu cuenta, publicaciones,
                  conversaciones y pedidos.
                </p>
              </div>
            </ScrollReveal>
            <div className="pro-benefit-grid">
              {benefits.map(([Icon, title, description], i) => (
                <ScrollReveal key={title} variant="up" delay={i * 55}>
                  <article>
                    <span className="pro-benefit-icon">
                      <Icon size={25} />
                    </span>
                    <small>0{i + 1}</small>
                    <h3>{title}</h3>
                    <p>{description}</p>
                  </article>
                </ScrollReveal>
              ))}
            </div>
          </section>
        <section className="pro-pricing-section" id="planes-pro">
          <div className="pro-section-heading">
            <span className="eyebrow muted">ELIGE CÓMO QUIERES CRECER</span>
            <h2>
              Un plan claro.
              <br />
              Herramientas reales.
            </h2>
            <p>Elige entre las opciones disponibles para tu tienda.</p>
            <div className="pro-pricing-controls">
              <ProMarketSelector />
              {hasAnnualOption && (
                <div
                  className="billing-cycle-toggle"
                  role="group"
                  aria-label="Frecuencia de pago"
                >
                  <button
                    type="button"
                    className={billing === "monthly" ? "is-active" : ""}
                    onClick={() => setBilling("monthly")}
                  >
                    Mensual
                  </button>
                  <button
                    type="button"
                    className={billing === "annual" ? "is-active" : ""}
                    onClick={() => setBilling("annual")}
                  >
                    Anual · Ahorra 1 mes
                  </button>
                </div>
              )}
            </div>
          </div>
          {loading ? (
            <p role="status">Consultando planes vigentes…</p>
          ) : error ? (
            <div className="form-status form-error" role="alert">
              No pudimos consultar los precios actuales.
              <button className="text-link" onClick={refresh}>
                Volver a consultar planes
              </button>
            </div>
          ) : !offer?.plans.length ? (
            <div className="content-card">
              <h3>Estamos actualizando los planes</h3>
              <p>Vuelve pronto para consultar las opciones disponibles.</p>
            </div>
          ) : (
            <div className="pro-pricing-grid">
              {offer.plans.map((plan) => {
                const isAnnual =
                  billing === "annual" &&
                  plan.annual_enabled &&
                  plan.interval_months === 1 &&
                  plan.annual_price !== null;
                const displayPrice =
                  market === "international"
                    ? isAnnual
                      ? plan.annual_international_price
                      : plan.international_price
                    : isAnnual
                      ? plan.annual_price
                      : plan.price;
                const displayBase =
                  market === "international"
                    ? isAnnual
                      ? plan.annual_international_base_price
                      : plan.international_base_price
                    : isAnnual
                      ? plan.annual_base_price
                      : plan.base_price;
                const displayCurrency =
                  market === "international" ? "USD" : plan.currency;
                const hasStrike =
                  displayPrice !== null &&
                  displayBase !== null &&
                  displayBase > displayPrice;
                return (
                  <article className="pro-plan-card" key={plan.id}>
                    <span className="pro-plan-label">
                      SUSCRIPCIÓN PARA TU TIENDA
                    </span>
                    <h3>{plan.name}</h3>
                    {(plan.promo_label || isAnnual) && (
                      <div className="pro-promo-badges">
                        {plan.promo_label && (
                          <span className="pro-promo-badge">
                            {plan.promo_label}
                            {!isAnnual && plan.promo_duration_months
                              ? ` · por ${plan.promo_duration_months} meses`
                              : ""}
                          </span>
                        )}
                        {isAnnual && (
                          <span className="pro-annual-save-badge">
                            Ahorras 1 mes
                          </span>
                        )}
                      </div>
                    )}
                    {hasStrike && (
                      <p className="pro-plan-discount">
                        <s>{money(displayBase!, displayCurrency)}</s>
                        <span>
                          {isAnnual
                            ? "Pagas 11 meses · recibes 12"
                            : "Precio promocional vigente"}
                        </span>
                      </p>
                    )}
                    <p className="pro-plan-price">
                      {displayPrice !== null
                        ? money(displayPrice, displayCurrency)
                        : "Consultar"}
                      <small>
                        /{" "}
                        {isAnnual
                          ? "año"
                          : plan.interval_months === 1
                            ? "mes"
                            : `${plan.interval_months} meses`}
                      </small>
                    </p>
                    <p>
                      {isAnnual
                        ? "Pago anual único: ahorras 1 mes completo."
                        : "Un pago por período."}
                    </p>
                    <p>
                      {market === "BO"
                        ? "Precio para suscripciones en Bolivia."
                        : "Precio para suscripciones fuera de Bolivia."}
                    </p>
                    <ul>
                      {[
                        `Hasta ${plan.product_limit} productos activos, ${plan.variant_limit} variantes y ${plan.image_limit} imágenes`,
                        "Logo, banner, colores y presentación de tienda",
                        "Analítica de ventas, clientes y entregas",
                        "Ubicaciones y puntos de recojo",
                        "Canal privado de soporte prioritario",
                        "10 días de margen al renovar sin perder beneficios",
                      ].map((text) => (
                        <li key={text}>
                          <Check size={17} />
                          {text}
                        </li>
                      ))}
                    </ul>
                    {market === "international" ? (
                      <button
                        type="button"
                        className="button primary"
                        disabled={plan.international_price === null}
                        onClick={() => {
                          setContactPlanId(plan.id);
                          requestAnimationFrame(() =>
                            document
                              .getElementById("contacto-ventas-pro")
                              ?.scrollIntoView({
                                block: "start",
                                behavior: "smooth",
                              }),
                          );
                        }}
                      >
                        Contactar con ventas <ArrowUpRight size={17} />
                      </button>
                    ) : plan.can_checkout ? (
                      <Link
                        className="button primary"
                        href={`/pro/suscripcion?plan=${encodeURIComponent(plan.id)}${isAnnual ? "&billing=annual" : ""}`}
                      >
                        {isAnnual ? "Elegir plan anual" : "Elegir este plan"}{" "}
                        <ArrowUpRight size={17} />
                      </Link>
                    ) : (
                      <a
                        className="button outlined"
                        href="mailto:contact@vendame.app?subject=Consulta%20sobre%20planes%20Pro"
                      >
                        Consultar contratación
                      </a>
                    )}
                    <small>
                      Requiere una tienda habilitada. El precio final se confirma
                      al generar tu solicitud de pago.
                    </small>
                  </article>
                );
              })}
            </div>
          )}
          {market === "international" && contactPlan && (
            <div id="contacto-ventas-pro">
              <ProSalesContact
                key={contactPlan.id}
                plan={contactPlan}
                onClose={() => setContactPlanId("")}
              />
            </div>
          )}
          <p className="pro-pricing-note">
            {market === "BO"
              ? "En Bolivia, contrata tu suscripción en BOB mediante QR BNB."
              : "Fuera de Bolivia, contacta con ventas para coordinar la contratación en USD. El pago en línea internacional aún no está habilitado."}{" "}
            Tus productos se pagan directamente a tu tienda; Vendame no custodia
            esos pagos.
          </p>
        </section>
        <section className="pro-comparison">
          <div className="pro-section-heading">
            <h2>
              Tu cuenta de siempre.
              <br />
              Más posibilidades con Pro.
            </h2>
          </div>
          <div className="pro-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Herramienta</th>
                  <th>Cuenta con tienda</th>
                  <th>Con Pro vigente</th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    "Catálogo, chat con compradores y gestión de pedidos",
                    "Incluido",
                    "Incluido",
                  ],
                  [
                    "Enlace y QR para compartir la tienda",
                    "Incluido",
                    "Incluido",
                  ],
                  [
                    "Productos activos",
                    "Cupo básico",
                    first
                      ? `Hasta ${first.product_limit}, según plan`
                      : "Cupo ampliado según plan",
                  ],
                  ["Logo, banner, colores y encuadres", "—", "Incluido"],
                  ["Analítica ampliada de tu negocio", "—", "Incluido"],
                  ["Administración de puntos de recojo", "—", "Incluido"],
                  ["Canal privado de soporte prioritario", "—", "Incluido"],
                ].map((row) => (
                  <tr key={row[0]}>
                    {row.map((cell, i) =>
                      i === 0 ? (
                        <th key={i} scope="row">
                          {cell}
                        </th>
                      ) : (
                        <td key={i}>{cell}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="pro-onboarding">
          <div>
            <span className="eyebrow muted">EMPEZAR ES SENCILLO</span>
            <h2>
              Tu siguiente paso,
              <br />
              sin empezar de cero.
            </h2>
          </div>
          <ol>
            <li>
              <strong>01 · Ingresa a tu cuenta</strong>
              <p>
                Usa tu cuenta de Vendame y comprueba que tu tienda esté
                habilitada.
              </p>
            </li>
            <li>
              <strong>02 · Elige y paga tu plan</strong>
              <p>Revisa el precio vigente y genera el QR desde tu membresía.</p>
            </li>
            <li>
              <strong>03 · Trabaja con Pro</strong>
              <p>
                Las herramientas se habilitan al confirmar una suscripción
                activa.
              </p>
            </li>
          </ol>
        </section>
        {offer?.downloads.pro.url && (
          <section className="pro-app-section">
            <img src="/brand/isotipo-pro.png" alt="" width={84} height={84} />
            <div>
              <h2>
                En tu navegador.
                <br />
                También en tu celular.
              </h2>
              <p>
                Instala Vendame Pro para trabajar con tu tienda desde la app
                vendedora. La misma cuenta, la misma suscripción.
              </p>
            </div>
            <div className="promo-actions">
              <AppDownload app="pro" />
              <Link href="/pro/herramientas" className="text-link">
                Usar Pro en el navegador
              </Link>
            </div>
          </section>
        )}
        <section className="pro-faq">
          <h2>Antes de dar el siguiente paso</h2>
          {[
            [
              "¿Necesito otra cuenta?",
              "No. Pro se vincula a tu tienda actual y a tu suscripción. Usa las mismas credenciales en la web y en la app vendedora.",
            ],
            [
              "¿Pagar el QR habilita Pro inmediatamente?",
              "Pro se habilita cuando se confirma el pago y tu tienda y plan están habilitados. Puedes consultar el estado desde tu suscripción.",
            ],
            [
              "¿Qué pasa cuando vence mi suscripción?",
              "Las herramientas Pro dejan de estar disponibles. Puedes gestionar tu membresía y renovar para recuperar el acceso.",
            ],
            [
              "¿Pro garantiza ventas o prioridad en el catálogo?",
              "No. Pro ofrece herramientas y un mayor cupo de publicaciones; no garantiza ventas, posiciones en búsquedas ni resultados comerciales.",
            ],
            [
              "¿Cómo recibo ayuda?",
              "Los suscriptores vigentes pueden usar el canal privado de soporte prioritario. El soporte general sigue disponible en contact@vendame.app.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        </div>
      </div>
    </div>
  );
}
