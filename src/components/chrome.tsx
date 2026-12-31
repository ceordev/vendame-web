"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Heart,
  ShoppingCart,
  UserRound,
  Menu,
  X,
  Store,
  Home,
  MessageCircle,
  LogOut,
  ShoppingBag,
} from "lucide-react";
import { useShop } from "./providers";
import { usePublicOffer } from "./public-offer-provider";
import { AppDownload } from "./app-download";
import { Tooltip } from "./tooltip";
import { MessageIndicator } from "./message-indicator";
import { DeliveryLocationPicker } from "./delivery-location";
import { HeaderSearch } from "./header-search";
import { ActivityBell } from "./activity-bell";
import { useBuyerAlerts } from "@/lib/buyer-alerts";
import { getSupabase } from "@/lib/supabase";

function AccountMenu({
  variant,
  badgeCount = 0,
}: {
  variant: "seller" | "buyer";
  badgeCount?: number;
}) {
  const { user, notice } = useShop();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const db = getSupabase();
      if (db) {
        const { error } = await db.auth.signOut({ scope: "local" });
        if (error) {
          notice("No se pudo cerrar la sesión.");
          setSigningOut(false);
          return;
        }
      }
      setOpen(false);
      router.push("/");
    } finally {
      setSigningOut(false);
    }
  }

  if (!user) {
    if (variant === "seller") {
      return (
        <Tooltip label="Mi cuenta personal">
          <Link href="/cuenta" aria-label="Mi cuenta personal">
            <UserRound size={20} />
          </Link>
        </Tooltip>
      );
    }
    return (
      <Link href="/cuenta" className="account-link">
        <span className="account-link-icon-wrap">
          <UserRound size={22} />
        </span>
        <span>Ingresa</span>
      </Link>
    );
  }

  return (
    <div className="account-menu-wrap" ref={wrapRef}>
      {variant === "seller" ? (
        <Tooltip label="Mi cuenta">
          <button
            type="button"
            className="seller-account-trigger"
            aria-label="Opciones de cuenta"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <UserRound size={20} />
          </button>
        </Tooltip>
      ) : (
        <button
          type="button"
          className="account-link account-menu-trigger"
          aria-label="Opciones de cuenta"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="account-link-icon-wrap">
            <UserRound size={22} />
            {badgeCount > 0 && <b>{badgeCount > 99 ? "99+" : badgeCount}</b>}
          </span>
          <span>Mi cuenta</span>
        </button>
      )}
      {open && (
        <div className="account-menu-popover" role="menu">
          <Link
            href="/cuenta"
            role="menuitem"
            className="account-menu-item"
            onClick={() => setOpen(false)}
          >
            <UserRound size={16} aria-hidden="true" />
            <span>Mi cuenta</span>
            {badgeCount > 0 && (
              <span className="account-menu-badge">
                {badgeCount > 99 ? "99+" : badgeCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            role="menuitem"
            className="account-menu-item is-danger"
            disabled={signingOut}
            onClick={handleSignOut}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>{signingOut ? "Cerrando sesión…" : "Cerrar sesión"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
export function Brand({ onDark = false }: { onDark?: boolean }) {
  return (
    <span
      className={`brand${onDark ? " brand-on-dark" : ""}`}
      role="img"
      aria-label="Véndame"
    >
      <img src="/brand/isotipo.webp" alt="" width={40} height={40} />
      <span className="brand-wordmark">Véndame</span>
    </span>
  );
}
export function Header() {
  const { cart, favorites, user, hasStore, messageNotifications } = useShop();
  const buyerAlerts = useBuyerAlerts(user?.id);
  const { offer } = usePublicOffer();
  const mainAppUrl = offer?.downloads.main.url;
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [mobileMessagesMenu, setMobileMessagesMenu] = useState(false);
  const mobileMessagesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMobileMessagesMenu(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileMessagesMenu) return;
    function onPointerDown(e: MouseEvent) {
      if (
        mobileMessagesRef.current &&
        !mobileMessagesRef.current.contains(e.target as Node)
      ) {
        setMobileMessagesMenu(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileMessagesMenu(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMessagesMenu]);
  const [appBannerDismissed, setAppBannerDismissed] = useState(true);
  useEffect(() => {
    try {
      setAppBannerDismissed(
        window.localStorage.getItem("vendame_mobile_app_banner_closed") === "1",
      );
    } catch {
      setAppBannerDismissed(false);
    }
  }, []);
  function dismissAppBanner() {
    setAppBannerDismissed(true);
    try {
      window.localStorage.setItem("vendame_mobile_app_banner_closed", "1");
    } catch {
      // Ignore storage errors.
    }
  }
  if (pathname.startsWith("/mi-tienda"))
    return (
      <>
        <a className="skip-link" href="#contenido">
          Saltar al contenido
        </a>
        <header className="seller-global-header">
          <div className="container">
            <button
              type="button"
              className="seller-header-menu-btn"
              aria-label="Abrir o cerrar menú de tienda"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("vendame:toggle-seller-menu"))
              }
            >
              <Menu size={20} />
            </button>
            <Link href="/mi-tienda" aria-label="Panel de mi tienda">
              <Brand />
            </Link>
            <span className="seller-header-label">Mi tienda</span>
            <nav aria-label="Cuenta y cambio de vista">
              <Link href="/explorar" className="seller-header-shop-link">
                Ir a comprar
              </Link>
              <ActivityBell seller />
              <MessageIndicator seller />
              <AccountMenu variant="seller" />
            </nav>
          </div>
        </header>
      </>
    );
  const accountFlow =
    (!user && pathname.startsWith("/cuenta")) ||
    pathname.startsWith("/cuenta/recuperar") ||
    pathname.startsWith("/cuenta/verificar");
  const focusedAccountView =
    pathname === "/mensajes" ||
    pathname.startsWith("/mensajes/") ||
    pathname.startsWith("/cuenta") ||
    pathname.startsWith("/compras") ||
    pathname.startsWith("/favoritos") ||
    pathname.startsWith("/carrito");
  const focusedPromoView =
    pathname === "/vender" ||
    pathname.startsWith("/vender/") ||
    pathname === "/pro" ||
    pathname.startsWith("/pro/");
  const hideCategoryNav = focusedAccountView || focusedPromoView;
  if (accountFlow)
    return (
      <>
        <a className="skip-link" href="#contenido">
          Saltar al contenido
        </a>
        <header className="header auth-header">
          <div className="container auth-header-inner">
            <Link href="/" aria-label="Vendame, inicio">
              <Brand />
            </Link>
            <nav aria-label="Navegación de acceso">
              <Link href="/explorar">Explorar</Link>
              <Link href="/como-funciona">Cómo funciona</Link>
              <Link href="/" className="text-link">
                Volver al inicio
              </Link>
            </nav>
          </div>
        </header>
      </>
    );

  return (
    <>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      {!appBannerDismissed && !hideCategoryNav && mainAppUrl && (
        <div className="mobile-app-banner" role="region" aria-label="Descargar la app Véndame">
          <button
            type="button"
            className="mobile-app-banner-close"
            aria-label="Cerrar aviso de la app"
            onClick={dismissAppBanner}
          >
            <X size={16} />
          </button>
          <img src="/brand/icon-192.png" alt="" width={34} height={34} />
          <div className="mobile-app-banner-copy">
            <strong>App Véndame</strong>
            <span>Tus compras en tus manos</span>
          </div>
          {mainAppUrl ? (
            <a
              href={mainAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mobile-app-banner-cta"
              onClick={dismissAppBanner}
            >
              Descargar
            </a>
          ) : (
            <span className="mobile-app-banner-cta is-soon">Próximamente</span>
          )}
        </div>
      )}
      <header className="header">
        <div className="container header-main">
          <Link href="/" aria-label="Vendame, inicio">
            <Brand />
          </Link>
          {!hideCategoryNav && <HeaderSearch />}
          <div className="header-actions">
            <ActivityBell />
            <MessageIndicator />
            {user && (
              <Tooltip label="Mis favoritos">
                <Link
                  href="/favoritos"
                  className="icon-link"
                  aria-label={`Favoritos (${favorites.length})`}
                >
                  <Heart size={23} />
                  {favorites.length > 0 && <b>{favorites.length}</b>}
                </Link>
              </Tooltip>
            )}
            <Tooltip label="Mi carrito">
              <Link
                href="/carrito"
                className="icon-link"
                aria-label={`Carrito (${cart.reduce((n, i) => n + i.quantity, 0)})`}
              >
                <ShoppingCart size={23} />
                {cart.length > 0 && (
                  <b>{cart.reduce((n, i) => n + i.quantity, 0)}</b>
                )}
              </Link>
            </Tooltip>
            <span className="header-divider" />
            <AccountMenu variant="buyer" badgeCount={buyerAlerts.total} />
            <Link
              href={hasStore ? "/mi-tienda" : "/vender"}
              className="button primary sell-button"
            >
              <Store size={17} />
              {hasStore ? "Mi tienda" : "Vender"}
            </Link>
            <Tooltip label={hasStore ? "Ir a mi tienda" : "Empieza a vender en Véndame"}>
              <Link
                href={hasStore ? "/mi-tienda" : "/vender"}
                className="mobile-store-shortcut"
                aria-label={hasStore ? "Ir a mi tienda" : "Vender en Véndame"}
              >
                <Store size={19} />
                <span>{hasStore ? "Mi tienda" : "Vender"}</span>
              </Link>
            </Tooltip>
            <Tooltip label={menu ? "Cerrar menú" : "Abrir menú"}>
              <button
                className="mobile-menu icon-button"
                aria-label={menu ? "Cerrar menú" : "Abrir menú"}
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                {menu ? <X /> : <Menu />}
              </button>
            </Tooltip>
          </div>
        </div>
        {(!hideCategoryNav || menu) && (
          <div className={`navigation ${menu ? "is-open" : ""}`}>
            <div className="container navigation-inner">
              <nav aria-label="Navegación principal">
                <Link
                  onClick={() => setMenu(false)}
                  className={`desktop-only-nav-link${pathname === "/" || pathname === "/explorar" ? " active" : ""}`}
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
                {(offer?.downloads.main.url || offer?.downloads.pro.url) && (
                  <Link
                    onClick={() => setMenu(false)}
                    className="desktop-only-nav-link"
                    href="/#descarga-app"
                  >
                    La app
                  </Link>
                )}
                <Link onClick={() => setMenu(false)} href="/pro">
                  Vendame Pro
                </Link>
                {menu && (
                  <div className="mobile-extras">
                    <Link
                      onClick={() => setMenu(false)}
                      href="/compras"
                      className="mobile-extras-link-badge"
                    >
                      <span>Mis compras</span>
                      {user && buyerAlerts.total > 0 && (
                        <span className="nav-inline-badge">
                          {buyerAlerts.total > 99 ? "99+" : buyerAlerts.total}
                        </span>
                      )}
                    </Link>
                    <Link onClick={() => setMenu(false)} href="/como-funciona">
                      Cómo funciona
                    </Link>
                    <Link
                      onClick={() => setMenu(false)}
                      href={hasStore ? "/mi-tienda" : "/vender"}
                    >
                      {hasStore ? "Mi tienda" : "Vender en Véndame"}
                    </Link>
                  </div>
                )}
              </nav>
              <DeliveryLocationPicker />
            </div>
          </div>
        )}
        {!focusedAccountView && (
          <div className="mobile-delivery-strip">
            <div className="container">
              <DeliveryLocationPicker compact />
            </div>
          </div>
        )}
      </header>
      {cart.length > 0 &&
        !pathname.startsWith("/carrito") &&
        !pathname.startsWith("/mensajes") &&
        !pathname.startsWith("/mi-tienda") && (
          <Link
            href="/carrito"
            className="mobile-cart-fab"
            aria-label={`Ver mi carrito (${cart.reduce((n, i) => n + i.quantity, 0)} productos)`}
          >
            <ShoppingCart size={20} />
            <span className="cart-fab-label">Ver carrito</span>
            <b>
              {cart.reduce((n, i) => n + i.quantity, 0) > 99
                ? "99+"
                : cart.reduce((n, i) => n + i.quantity, 0)}
            </b>
          </Link>
        )}
      <nav className="mobile-bottom-nav" aria-label="Navegación rápida móvil">
        <Link
          href="/"
          className={pathname === "/" ? "is-active" : ""}
          aria-current={pathname === "/" ? "page" : undefined}
        >
          <Home size={20} />
          <span>Inicio</span>
        </Link>
        <Link
          href="/tiendas"
          className={
            pathname === "/tiendas" || pathname.startsWith("/tienda/")
              ? "is-active"
              : ""
          }
          aria-current={pathname === "/tiendas" ? "page" : undefined}
        >
          <Store size={20} />
          <span>Tiendas</span>
        </Link>
        <Link
          href="/favoritos"
          className={pathname.startsWith("/favoritos") ? "is-active" : ""}
          aria-current={pathname.startsWith("/favoritos") ? "page" : undefined}
        >
          <span className="mobile-nav-icon-wrap">
            <Heart size={20} />
            {user && favorites.length > 0 && (
              <b>{favorites.length > 99 ? "99+" : favorites.length}</b>
            )}
          </span>
          <span>Favoritos</span>
        </Link>
        {user && hasStore ? (
          <div className="mobile-nav-menu-slot" ref={mobileMessagesRef}>
            <button
              type="button"
              className={`mobile-nav-trigger${pathname.startsWith("/mensajes") ? " is-active" : ""}`}
              aria-haspopup="menu"
              aria-expanded={mobileMessagesMenu}
              onClick={() => setMobileMessagesMenu((v) => !v)}
            >
              <span className="mobile-nav-icon-wrap">
                <MessageCircle size={20} />
                {messageNotifications.counts.total > 0 && (
                  <b>
                    {messageNotifications.counts.total > 99
                      ? "99+"
                      : messageNotifications.counts.total}
                  </b>
                )}
              </span>
              <span>Mensajes</span>
            </button>
            {mobileMessagesMenu && (
              <div className="mobile-messages-popover" role="menu">
                <Link
                  href="/mensajes?rol=compras"
                  role="menuitem"
                  className="mobile-messages-option"
                  onClick={() => setMobileMessagesMenu(false)}
                >
                  <ShoppingBag size={16} aria-hidden="true" />
                  <span>Compras</span>
                  {messageNotifications.counts.buyer > 0 && (
                    <b>
                      {messageNotifications.counts.buyer > 99
                        ? "99+"
                        : messageNotifications.counts.buyer}
                    </b>
                  )}
                </Link>
                <Link
                  href="/mensajes?rol=ventas"
                  role="menuitem"
                  className="mobile-messages-option"
                  onClick={() => setMobileMessagesMenu(false)}
                >
                  <Store size={16} aria-hidden="true" />
                  <span>Ventas</span>
                  {messageNotifications.counts.seller > 0 && (
                    <b>
                      {messageNotifications.counts.seller > 99
                        ? "99+"
                        : messageNotifications.counts.seller}
                    </b>
                  )}
                </Link>
              </div>
            )}
          </div>
        ) : (
          <Link
            href="/mensajes"
            className={pathname.startsWith("/mensajes") ? "is-active" : ""}
            aria-current={pathname.startsWith("/mensajes") ? "page" : undefined}
          >
            <span className="mobile-nav-icon-wrap">
              <MessageCircle size={20} />
              {user && messageNotifications.counts.total > 0 && (
                <b>
                  {messageNotifications.counts.total > 99
                    ? "99+"
                    : messageNotifications.counts.total}
                </b>
              )}
            </span>
            <span>Mensajes</span>
          </Link>
        )}
        <Link
          href="/cuenta"
          className={pathname.startsWith("/cuenta") ? "is-active" : ""}
          aria-current={pathname.startsWith("/cuenta") ? "page" : undefined}
        >
          <span className="mobile-nav-icon-wrap">
            <UserRound size={20} />
            {user && buyerAlerts.total > 0 && (
              <b>{buyerAlerts.total > 99 ? "99+" : buyerAlerts.total}</b>
            )}
          </span>
          <span>{user ? "Cuenta" : "Ingresa"}</span>
        </Link>
      </nav>
    </>
  );
}
export function Footer() {
  const pathname = usePathname();
  const { user } = useShop();
  const { offer } = usePublicOffer();
  const hasAnyApp = Boolean(
    offer?.downloads.main.url || offer?.downloads.pro.url,
  );
  if (pathname.startsWith("/mi-tienda")) {
    if (pathname.startsWith("/mi-tienda/mensajes")) return null;
    return (
      <footer className="seller-global-footer">
        <span>Vendame · Tu espacio de venta</span>
        <Link href="/legal/vendedores">Condiciones para vendedores</Link>
        <Link href="/ayuda">Ayuda</Link>
      </footer>
    );
  }
  if (pathname === "/mensajes" || pathname.startsWith("/mensajes/")) {
    return null;
  }
  const focusedAccountFooter =
    pathname.startsWith("/cuenta") ||
    pathname.startsWith("/compras") ||
    pathname.startsWith("/favoritos") ||
    pathname.startsWith("/carrito");
  if (focusedAccountFooter)
    return (
      <footer
        className="container auth-footer"
        aria-label="Ayuda y documentos de tu cuenta"
      >
        <Link href="/legal/privacidad">Privacidad</Link>
        <Link href="/legal/terminos">Términos</Link>
        <Link href="/ayuda">Ayuda</Link>
      </footer>
    );

  return (
    <>
      {hasAnyApp && (
        <section
          className="container apps-footer"
          id="descarga-app"
          aria-label="Las apps de Vendame"
        >
          <div>
            <span className="eyebrow muted">TU CUENTA, DONDE ESTÉS</span>
            <h2>Dos apps. Una forma de conectar.</h2>
            <p>Descubre desde Vendame. Haz crecer tu tienda con Vendame Pro.</p>
          </div>
          <div className="apps-footer-card">
            <img src="/brand/icon-192.png" alt="" width={52} height={52} />
            <div>
              <h3>Vendame</h3>
              <p>Descubre, conversa y compra.</p>
              <AppDownload />
            </div>
          </div>
          <div className="apps-footer-card">
            <img src="/brand/isotipo-pro.webp" alt="" width={52} height={52} />
            <div>
              <h3>Vendame Pro</h3>
              <p>Tu espacio para vender mejor.</p>
              <AppDownload app="pro" />
              <Link href="/pro" className="text-link">
                Conocer Pro
              </Link>
            </div>
          </div>
        </section>
      )}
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
            {user && <Link href="/favoritos">Mis favoritos</Link>}
            <Link href="/#descarga-app">Descarga las apps</Link>
          </div>
          <div>
            <h3>Hazlo tuyo</h3>
            <Link href="/vender">Vender en Vendame</Link>
            <Link href="/pro">Planes y beneficios Pro</Link>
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
            <Link href="/legal/pro">Véndame Pro y reembolsos</Link>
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
