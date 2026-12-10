"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Search,
  MapPin,
  Heart,
  ShoppingBag,
  UserRound,
  ChevronDown,
  Menu,
  X,
  Download,
  Store,
} from "lucide-react";
import { useShop } from "./providers";
export function Brand({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className={`brand${onDark ? " brand-on-dark" : ""}`} role="img" aria-label="Véndame">
      <img src="/brand/isotipo.webp" alt="" width={40} height={40} />
      <span className="brand-wordmark">véndame</span>
    </span>
  );
}
export function Header() {
  const { cart, favorites, user } = useShop();
  const pathname = usePathname();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState(false);
  const accountFlow = (!user && pathname.startsWith("/cuenta")) ||
    pathname.startsWith("/cuenta/recuperar") || pathname.startsWith("/cuenta/verificar");
  if (accountFlow) return <>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <header className="header auth-header"><div className="container auth-header-inner">
      <Link href="/" aria-label="Vendame, inicio"><Brand /></Link>
      <nav aria-label="Navegación de acceso">
        <Link href="/explorar">Explorar</Link>
        <Link href="/como-funciona">Cómo funciona</Link>
        <Link href="/" className="text-link">Volver al inicio</Link>
      </nav>
    </div></header>
  </>;

  return (
    <>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <div className="topbar">
        <div className="container">
          <span>Tus próximos hallazgos empiezan aquí.</span>
          <Link href="/como-funciona">Conoce cómo funciona</Link>
        </div>
      </div>
      <header className="header">
        <div className="container header-main">
          <Link href="/" aria-label="Vendame, inicio">
            <Brand />
          </Link>
          <form
            className="header-search"
            onSubmit={(e) => {
              e.preventDefault();
              router.push(`/explorar?q=${encodeURIComponent(search)}`);
            }}
          >
            <Search size={20} />
            <input
              aria-label="Buscar productos"
              placeholder="¿Qué estás buscando hoy?"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button aria-label="Buscar" type="submit">
              <Search size={20} />
            </button>
          </form>
          <div className="header-actions">
            <Link
              href="/favoritos"
              className="icon-link"
              aria-label={`Favoritos (${favorites.length})`}
            >
              <Heart size={23} />
              {favorites.length > 0 && <b>{favorites.length}</b>}
            </Link>
            <Link
              href="/carrito"
              className="icon-link"
              aria-label={`Carrito (${cart.reduce((n, i) => n + i.quantity, 0)})`}
            >
              <ShoppingBag size={23} />
              {cart.length > 0 && (
                <b>{cart.reduce((n, i) => n + i.quantity, 0)}</b>
              )}
            </Link>
            <span className="header-divider" />
            <Link href="/cuenta" className="account-link">
              <UserRound size={22} />
              <span>{user ? "Mi cuenta" : "Ingresa"}</span>
            </Link>
            <Link href="/vender" className="button primary sell-button">
              <Store size={17} />
              Quiero vender
            </Link>
            <button
              className="mobile-menu icon-button"
              aria-label={menu ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        <div className={`navigation ${menu ? "is-open" : ""}`}>
          <div className="container navigation-inner">
            <nav aria-label="Navegación principal">
              <Link
                onClick={() => setMenu(false)}
                className={
                  pathname === "/" || pathname === "/explorar" ? "active" : ""
                }
                href="/explorar"
              >
                <Menu size={16} />
                Explorar categorías
              </Link>
              <Link
                onClick={() => setMenu(false)}
                href="/explorar?condition=Nuevo"
              >
                Lo nuevo
              </Link>
              <Link onClick={() => setMenu(false)} href="/tiendas">
                Tiendas
              </Link>
              <Link onClick={() => setMenu(false)} href="/#descarga-app">
                La app
              </Link>
              <Link
                onClick={() => setMenu(false)}
                href="/explorar?category=Artesan%C3%ADa+y+Hecho+en+Bolivia"
              >
                Artesanía y diseño <span className="nav-new">LOCAL</span>
              </Link>
              {menu && (
                <div className="mobile-extras">
                  <Link onClick={() => setMenu(false)} href="/mensajes">
                    Mis mensajes
                  </Link>
                  <Link onClick={() => setMenu(false)} href="/compras">
                    Mis compras
                  </Link>
                  <Link onClick={() => setMenu(false)} href="/vender">
                    Quiero vender
                  </Link>
                </div>
              )}
            </nav>
            <Link href="/explorar?filters=1" className="location">
              <MapPin size={16} />
              Encuentra cerca de ti
              <ChevronDown size={14} />
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}
export function Footer() {
  const pathname = usePathname();
  const { user } = useShop();
  const accountFlow = (!user && pathname.startsWith("/cuenta")) ||
    pathname.startsWith("/cuenta/recuperar") || pathname.startsWith("/cuenta/verificar");
  if (accountFlow) return <footer className="container auth-footer" aria-label="Ayuda y documentos de tu cuenta">
    <Link href="/legal/privacidad">Privacidad</Link>
    <Link href="/legal/terminos">Términos</Link>
    <Link href="/ayuda">Ayuda</Link>
  </footer>;

  return (
    <>
      <section
        className="container app-download-banner"
        id="descarga-app"
        aria-labelledby="app-download-title"
      >
        <div className="app-download-symbol" aria-hidden="true">
          <img src="/brand/icon-192.png" alt="" width={80} height={80} />
        </div>
        <div className="app-download-copy">
          <span className="eyebrow">VENDAME, DONDE VAYAS</span>
          <h2 id="app-download-title">
            Tus próximos hallazgos, en tu bolsillo.
          </h2>
          <p>
            Descarga la app de Vendame y lleva contigo tus favoritos,
            conversaciones y compras.
          </p>
        </div>
        <div className="app-download-action">
          <button
            className="button app-download-button"
            disabled
            aria-label="Descargar la app de Vendame: próximamente"
          >
            <Download size={19} />
            Próximamente
          </button>
          <span>Muy pronto en tu celular</span>
        </div>
      </section>
      <footer className="footer">
        <div className="container footer-grid">
          <div>
            <Link href="/">
              <Brand />
            </Link>
            <p>
              Lo que buscas, las personas que lo tienen.
              <br />
              Conectamos personas, una compra a la vez.
            </p>
            <span className="made-in">Hecho para descubrir y conectar.</span>
          </div>
          <div>
            <h3>Descubre</h3>
            <Link href="/explorar">Explorar productos</Link>
            <Link href="/tiendas">Conocer tiendas</Link>
            <Link href="/favoritos">Mis favoritos</Link>
            <Link href="/#descarga-app">Descarga la app · Próximamente</Link>
          </div>
          <div>
            <h3>Hazlo tuyo</h3>
            <Link href="/vender">Vender en Vendame</Link>
            <Link href="/mensajes">Mis mensajes</Link>
            <Link href="/compras">Mis compras</Link>
          </div>
          <div>
            <h3>Estamos para ayudarte</h3>
            <Link href="/como-funciona">Cómo funciona</Link>
            <Link href="/ayuda">Centro de ayuda</Link>
            <Link href="/legal/privacidad">Privacidad</Link>
            <Link href="/legal/terminos">Términos de uso</Link>
            <Link href="/legal/compradores">Términos para compradores</Link>
            <Link href="/legal/vendedores">Términos para vendedores</Link>
            <Link href="/legal/eliminar-cuenta">Eliminar cuenta y datos</Link>
            <Link href="/legal/soporte">Ayuda y contacto</Link>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>
            © {new Date().getFullYear()} Vendame. Todos los derechos reservados.
          </span>
          <span>Compra local. Encuentra algo especial.</span>
        </div>
      </footer>
    </>
  );
}
