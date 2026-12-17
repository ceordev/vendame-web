"use client";
import { Tooltip } from "./tooltip";
import Link from "next/link";
import {
  ShoppingCart,
  Store,
  Trash2,
  MessageCircle,
  Minus,
  Plus,
  MapPin,
  ArrowRight,
} from "lucide-react";
import { useShop } from "./providers";
import { ProductImage } from "./product-card";
import { money } from "@/lib/types";
import { storeBrandStyle } from "@/lib/brand-palette";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckoutModal } from "./checkout-modal";
export function Cart() {
  const {
    cart,
    ready,
    cartReady,
    cartError,
    pendingGuest,
    restoreGuestCart,
    clearCart,
    user,
    removeCart,
    updateCartQuantity,
    refreshCart,
  } = useShop();
  const [busy] = useState(false);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const wantsCheckout = searchParams.get("checkout") === "1";
  const autoRestoreAttempted = useRef(false);
  const autoCheckoutHandled = useRef(false);
  useEffect(() => {
    if (
      !ready ||
      !cartReady ||
      !user ||
      autoRestoreAttempted.current ||
      pendingGuest.length === 0 ||
      cart.length > 0
    ) {
      return;
    }
    autoRestoreAttempted.current = true;
    void restoreGuestCart();
  }, [ready, cartReady, user, pendingGuest.length, cart.length, restoreGuestCart]);
  useEffect(() => {
    if (
      !wantsCheckout ||
      autoCheckoutHandled.current ||
      !ready ||
      !cartReady ||
      !user ||
      pendingGuest.length > 0 ||
      cart.length === 0 ||
      cart.some((item) => item.unavailable)
    ) {
      return;
    }
    autoCheckoutHandled.current = true;
    setCheckoutOpen(true);
    router.replace("/carrito", { scroll: false });
  }, [wantsCheckout, ready, cartReady, user, pendingGuest.length, cart, router]);
  const unavailable = cart.some((item) => item.unavailable);
  const cartStore = cart[0]?.product.store;
  const currency = cartStore?.currency || "BOB";
  const brandStyle = cartStore ? storeBrandStyle(cartStore) : {};
  const hasBrand = Object.keys(brandStyle).length > 0;
  const total = cart.reduce(
    (n, i) => n + (i.variant?.price ?? i.product.price) * i.quantity,
    0,
  );
  async function changeQty(key: string, nextQty: number) {
    if (updatingKey) return;
    setUpdatingKey(key);
    try {
      await updateCartQuantity(key, nextQty);
    } finally {
      setUpdatingKey(null);
    }
  }
  async function purchase() {
    if (unavailable || busy) return;
    if (!user) {
      router.push(`/cuenta?next=${encodeURIComponent("/carrito?checkout=1")}`);
      return;
    }
    setCheckoutOpen(true);
  }
  return (
    <div
      className={`container page-shell cart-page${hasBrand ? " branded-cart-page" : ""}`}
      style={brandStyle}
    >
      <div className="page-heading">
        <h1>Tu próximo hallazgo está aquí</h1>
        <p>
          Revisa tu carrito y conversa con la tienda para acordar tu compra.
        </p>
      </div>
      {user && pendingGuest.length > 0 && (
        <div className="content-card">
          <h2>Tienes una selección guardada</h2>
          <p>
            {pendingGuest.length} productos que elegiste antes de ingresar. Se
            comprobará su disponibilidad al agregarlos.
          </p>
          <button
            className="button outlined"
            disabled={!cartReady || busy}
            onClick={() => void restoreGuestCart()}
          >
            Añadir selección guardada
          </button>
        </div>
      )}
      {cartError && (
        <div role="alert" className="form-status form-error">
          {cartError}
          <button className="text-link" onClick={() => void refreshCart()}>
            Reintentar
          </button>
        </div>
      )}
      {unavailable && (
        <p className="form-status form-error" role="alert">
          Hay productos que ya no están disponibles o no tienen stock
          suficiente. Quítalos del carrito para continuar.
        </p>
      )}
      {!ready || !cartReady ? (
        <p className="loading">Cargando carrito…</p>
      ) : !cart.length ? (
        <div className="empty-state" data-empty-kind="orders">
          <ShoppingCart size={42} />
          <h3>Tu carrito está esperando algo especial</h3>
          <p>
            Explora el marketplace y agrega tus próximos favoritos. Cada carrito
            reúne productos de una misma tienda.
          </p>
          <Link href="/explorar" className="button primary">
            Explorar productos
          </Link>
        </div>
      ) : (
        <>
          <div className="cart-layout">
            <div className="cart-list">
              {cartStore && (
                <div className="cart-store-hero">
                  <div className="cart-store-hero-main">
                    {cartStore.logo ? (
                      <img
                        src={cartStore.logo}
                        alt=""
                        className="cart-store-hero-logo"
                      />
                    ) : (
                      <span className="cart-store-hero-icon" aria-hidden="true">
                        <Store size={20} />
                      </span>
                    )}
                    <div>
                      <strong>{cartStore.name}</strong>
                      {cartStore.city && (
                        <small>
                          <MapPin size={12} aria-hidden="true" />
                          {cartStore.city}
                        </small>
                      )}
                    </div>
                  </div>
                  <Link
                    href={`/tienda/${cartStore.id}`}
                    className="cart-store-hero-link"
                  >
                    Seguir viendo <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              )}
              {cart.map((item) => {
                const maxStock = Math.max(
                  1,
                  item.variant?.stock ?? item.product.stock,
                );
                const isUpdating = updatingKey === item.key;
                return (
                  <article key={item.key} className="cart-row">
                    <Link href={`/producto/${item.product.id}`}>
                      <ProductImage
                        src={item.variant?.image || item.product.images[0]}
                        alt={item.product.title}
                      />
                    </Link>
                    <div className="cart-row-body">
                      <h3>
                        <Link href={`/producto/${item.product.id}`}>
                          {item.product.title}
                        </Link>
                      </h3>
                      {[item.variant?.name, item.color].filter(Boolean).length >
                        0 && (
                        <p>
                          {[item.variant?.name, item.color]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                      <div className="cart-row-controls">
                        <div
                          className="cart-qty-stepper"
                          aria-label={`Cantidad de ${item.product.title}`}
                        >
                          <button
                            type="button"
                            disabled={
                              item.unavailable ||
                              isUpdating ||
                              item.quantity <= 1
                            }
                            aria-label="Restar una unidad"
                            onClick={() =>
                              void changeQty(item.key, item.quantity - 1)
                            }
                          >
                            <Minus size={14} />
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            disabled={
                              item.unavailable ||
                              isUpdating ||
                              item.quantity >= maxStock
                            }
                            aria-label="Sumar una unidad"
                            onClick={() =>
                              void changeQty(item.key, item.quantity + 1)
                            }
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                        <strong>
                          {item.unavailable
                            ? "No disponible"
                            : money(
                                (item.variant?.price ?? item.product.price) *
                                  item.quantity,
                                currency,
                              )}
                        </strong>
                      </div>
                    </div>
                    <Tooltip label="Eliminar del carrito">
                      <button
                        type="button"
                        className="cart-remove-btn"
                        aria-label={`Eliminar ${item.product.title}`}
                        onClick={() => void removeCart(item.key)}
                      >
                        <Trash2 size={18} />
                      </button>
                    </Tooltip>
                  </article>
                );
              })}
            </div>
            <aside className="cart-summary">
              <h2>Resumen de tu solicitud</h2>
              <div className="summary-row">
                <span>
                  Productos ({cart.reduce((n, i) => n + i.quantity, 0)})
                </span>
                <span>
                  {unavailable ? "Por revisar" : money(total, currency)}
                </span>
              </div>
              <div className="summary-row">
                <span>Entrega</span>
                <span>A coordinar</span>
              </div>
              <div className="summary-row summary-total">
                <strong>Subtotal</strong>
                <strong>
                  {unavailable ? "Por revisar" : money(total, currency)}
                </strong>
              </div>
              <p>
                La solicitud inicia una conversación. El precio final, la
                entrega y el pago se acuerdan con la tienda. Vendame no procesa
                ni custodia el dinero.
              </p>
              {!user && (
                <p>
                  Ingresa para recuperar esta selección en tu cuenta y enviar la
                  solicitud. Se comprobarán el stock y los precios antes de
                  continuar.
                </p>
              )}
              <button
                className="button primary"
                disabled={busy || !!cartError || unavailable}
                onClick={() => void purchase()}
              >
                <MessageCircle size={18} />
                {busy
                  ? "Enviando…"
                  : user
                    ? "Continuar al checkout"
                    : "Ingresar para continuar"}
              </button>
              <Link
                href={`/tienda/${cart[0].product.store.id}`}
                className="text-link"
                style={{ display: "flex", marginTop: 17 }}
              >
                Seguir explorando esta tienda
              </Link>
              <details className="cart-clear">
                <summary>Vaciar carrito</summary>
                <p>Se quitarán todos los productos del carrito actual.</p>
                <button
                  className="button outlined"
                  disabled={busy}
                  onClick={() => void clearCart()}
                >
                  Confirmar vaciar carrito
                </button>
              </details>
            </aside>
          </div>
          <CheckoutModal
            open={checkoutOpen}
            onClose={() => setCheckoutOpen(false)}
            storeId={cart[0].product.store.id}
            currency={currency}
            subtotal={total}
            items={cart.map((item) => ({
              title: item.product.title,
              variant: item.variant?.name || null,
              color: item.color || null,
              quantity: item.quantity,
              subtotal:
                (item.variant?.price ?? item.product.price) * item.quantity,
            }))}
            mode="cart"
            onCompleted={refreshCart}
          />
        </>
      )}
    </div>
  );
}
