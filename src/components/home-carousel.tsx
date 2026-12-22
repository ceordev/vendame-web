"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Pause,
  Play,
  Palette,
  MessageCircle,
  Check,
  Smartphone,
} from "lucide-react";
import { AppDownload } from "./app-download";
import { usePublicOffer } from "./public-offer-provider";
import { money } from "@/lib/types";
import { Tooltip } from "./tooltip";

export function HomeCarousel() {
  const [slide, setSlide] = useState(0),
    [playing, setPlaying] = useState(true),
    [interacting, setInteracting] = useState(false);
  const { offer } = usePublicOffer();
  const plan =
    offer?.plans.find((p) => p.can_checkout && p.international_price !== null) ||
    offer?.plans.find((p) => p.international_price !== null) ||
    offer?.plans[0];
  const proUsdPrice = plan?.international_price ?? null;
  const proUsdBase =
    plan?.international_base_price &&
    proUsdPrice !== null &&
    plan.international_base_price > proUsdPrice
      ? plan.international_base_price
      : null;
  const hasMainApp = Boolean(offer?.downloads.main.url);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches) setPlaying(false);
    const change = () => {
      if (preference.matches) setPlaying(false);
    };
    preference.addEventListener("change", change);
    return () => preference.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!playing || interacting) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setSlide((n) => (n + 1) % 3);
    }, 7000);
    return () => clearInterval(timer);
  }, [playing, interacting]);
  function choose(index: number) {
    setPlaying(false);
    setSlide((index + 3) % 3);
  }
  return (
    <section
      className={`promo-carousel promo-theme-${slide}`}
      aria-label="Descubre las apps y herramientas de Vendame"
      aria-roledescription="carrusel"
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocusCapture={() => setInteracting(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setInteracting(false);
      }}
    >
      <div
        className="promo-slide"
        hidden={slide !== 0}
        role="group"
        aria-roledescription="diapositiva"
        aria-label="1 de 3 · App Vendame"
      >
        <div className="promo-copy">
          <span className="promo-kicker">
            <Smartphone size={15} />{" "}
            {hasMainApp ? "VENDAME, CONTIGO" : "DESCUBRE Y COMPRA DIRECTO"}
          </span>
          <h1>
            {hasMainApp ? (
              <>
                Tu próximo hallazgo.
                <br />
                <em>Ahora en tu bolsillo.</em>
              </>
            ) : (
              <>
                Tu próximo hallazgo.
                <br />
                <em>Directo con cada tienda.</em>
              </>
            )}
          </h1>
          <p>
            {hasMainApp
              ? "Descubre tiendas, pregunta por ese producto que te gustó y sigue tus compras desde la app. Tu cuenta, tus conversaciones, a un toque."
              : "Explora productos de tiendas verificadas, conversa directo con quien vende y acuerda tu entrega en tu ciudad o a nivel nacional."}
          </p>
          <div className="promo-actions">
            {hasMainApp ? (
              <>
                <AppDownload />
                <Link href="/explorar" className="promo-text-link">
                  Explorar desde la web <ArrowUpRight size={18} />
                </Link>
              </>
            ) : (
              <>
                <a href="#catalogo" className="button primary">
                  Explorar productos <ArrowUpRight size={17} />
                </a>
                <Link href="/tiendas" className="promo-text-link">
                  Conocer tiendas <ArrowUpRight size={17} />
                </Link>
              </>
            )}
          </div>
          <div className="promo-proof">
            <span>
              <Check size={15} /> Compra directo a las tiendas
            </span>
            <span>
              <Check size={15} /> Sin intermediarios en tu pago
            </span>
          </div>
        </div>
        <div className="promo-art">
          <div className="promo-orbit" />
          <span className="promo-floating floating-top">
            <MessageCircle size={20} />
            <span>
              Pregunta. Acuerda.<strong>Encuentra lo que va contigo.</strong>
            </span>
          </span>
          <div className="phone-mockup">
            <div className="phone-camera" />
            <img
              src="/previews/app-home.webp"
              alt="Pantalla real del inicio de la app Vendame, con búsqueda y categorías"
              width={780}
              height={1688}
              fetchPriority="high"
            />
          </div>
          <span className="promo-floating floating-bottom">
            <img src="/brand/isotipo.webp" alt="" width={38} height={38} />
            <span>
              Personas y tiendas.<strong>Un mundo por descubrir.</strong>
            </span>
          </span>
          <span className="preview-caption">
            Vista ilustrativa de la app · Productos de ejemplo.
          </span>
        </div>
      </div>
      <div
        className="promo-slide"
        hidden={slide !== 1}
        role="group"
        aria-roledescription="diapositiva"
        aria-label="2 de 3 · Vendame Pro"
      >
        <div className="promo-copy">
          <span className="promo-kicker pro-pill">
            <img src="/brand/isotipo-pro.webp" alt="" width={23} height={23} />{" "}
            PARA TIENDAS QUE QUIEREN MÁS
          </span>
          <h2>
            Tu negocio merece
            <br />
            <em>su siguiente nivel.</em>
          </h2>
          <p>
            Más catálogo, una tienda con identidad propia y los números que te
            ayudan a decidir. Conoce Vendame Pro para la web y la app de
            vendedores.
          </p>
          <div className="promo-actions">
            <Link href="/pro" className="button promo-gold">
              Conocer Vendame Pro <ArrowUpRight size={18} />
            </Link>
            <Link href="/pro/herramientas" className="promo-text-link">
              Ya tengo Pro
            </Link>
          </div>
          {plan && proUsdPrice !== null && (
            <p className="promo-price">
              {proUsdBase !== null && (
                <s className="promo-price-base">{money(proUsdBase, "USD")}</s>
              )}
              <strong>{money(proUsdPrice, "USD")}</strong> /{" "}
              {plan.interval_months === 1
                ? "mes"
                : `${plan.interval_months} meses`}
              {plan.promo_label ? ` · ${plan.promo_label}` : " · Plan vigente"}
            </p>
          )}
        </div>
        <div
          className="promo-shot-collage is-pro"
          aria-label="Capturas reales de Véndame Pro: tienda con marca propia y estudio de diseño"
        >
          <div className="promo-shot-main">
            <div className="promo-shot-bar">
              <span className="promo-shot-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="promo-shot-url">vendame.app/tienda/tu-marca</span>
              <span className="promo-shot-tag">PRO</span>
            </div>
            <img
              src="/previews/pro-tienda.webp"
              alt="Captura real de una tienda Véndame Pro con logo, portada y colores propios"
              width={1200}
              height={760}
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="promo-shot-secondary">
            <img
              src="/previews/pro-diseno.webp"
              alt="Captura real del panel de marca y diseño en Véndame Pro"
              width={900}
              height={580}
              loading="lazy"
              decoding="async"
            />
          </div>
          <span className="promo-shot-chip is-pro-chip">
            <Palette size={14} aria-hidden="true" />
            {plan
              ? `Hasta ${plan.product_limit} productos · Tu marca y analítica`
              : "Tu marca, portada y analítica Pro"}
          </span>
        </div>
      </div>
      <div
        className="promo-slide"
        hidden={slide !== 2}
        role="group"
        aria-roledescription="diapositiva"
        aria-label="3 de 3 · Tu tienda en Vendame"
      >
        <div className="promo-copy">
          <span className="promo-kicker">UN LUGAR PARA LO QUE VENDES</span>
          <h2>
            Tu tienda tiene mucho
            <br />
            <em>que compartir.</em>
          </h2>
          <p>
            Reúne tus productos en un catálogo, conversa con tus compradores y
            comparte el enlace y QR de tu tienda. Empieza con tu cuenta de
            Vendame.
          </p>
          <div className="promo-actions">
            <Link className="button primary" href="/vender">
              Conocer cómo vender <ArrowUpRight size={18} />
            </Link>
            <Link href="/tiendas" className="promo-text-link">
              Conocer las tiendas
            </Link>
          </div>
        </div>
        <div
          className="promo-shot-collage is-store"
          aria-label="Capturas reales de una tienda y su panel de gestión en Véndame"
        >
          <div className="promo-shot-main">
            <div className="promo-shot-bar">
              <span className="promo-shot-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="promo-shot-url">vendame.app/tienda/tu-negocio</span>
            </div>
            <img
              src="/previews/store-publica-gratis.webp"
              alt="Captura real de una tienda pública en Véndame con su catálogo"
              width={1200}
              height={760}
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="promo-shot-secondary">
            <img
              src="/previews/store-resumen.webp"
              alt="Captura real del panel de resumen y pedidos de Mi tienda"
              width={900}
              height={580}
              loading="lazy"
              decoding="async"
            />
          </div>
          <span className="promo-shot-chip is-store-chip">
            <img src="/brand/isotipo.webp" alt="" width={20} height={20} />
            Catálogo, pedidos y chat en un solo lugar
          </span>
        </div>
      </div>
      <div className="promo-controls">
        <div className="promo-dots" aria-label="Seleccionar banner">
          {["App Vendame", "Vendame Pro", "Mi tienda"].map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => choose(i)}
              aria-label={`Ver banner ${i + 1}: ${label}`}
              aria-current={slide === i ? "true" : undefined}
            >
              <span />
            </button>
          ))}
        </div>
        <div className="promo-arrows">
          <span>{String(slide + 1).padStart(2, "0")} / 03</span>
          <Tooltip label={playing ? "Pausar banners" : "Reproducir banners"}>
            <button
              type="button"
              aria-label={playing ? "Pausar banners" : "Reproducir banners"}
              onClick={() => setPlaying((v) => !v)}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
          </Tooltip>
          <Tooltip label="Banner anterior">
            <button
              type="button"
              aria-label="Banner anterior"
              onClick={() => choose(slide - 1)}
            >
              <ArrowLeft size={18} />
            </button>
          </Tooltip>
          <Tooltip label="Banner siguiente">
            <button
              type="button"
              aria-label="Banner siguiente"
              onClick={() => choose(slide + 1)}
            >
              <ArrowRight size={18} />
            </button>
          </Tooltip>
        </div>
      </div>
    </section>
  );
}
