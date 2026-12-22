"use client";
import { Tooltip } from "./tooltip";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Heart,
  Minus,
  Plus,
  ShoppingCart,
  Truck,
  MessageCircle,
  Store,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Share2,
  BadgeCheck,
  Star,
  Wallet,
  Zap,
} from "lucide-react";
import {
  money,
  categoryLabel,
  getEffectiveDiscount,
  type Product,
  type ProductReviewItem,
} from "@/lib/types";
import { formatPaymentMethodLabel } from "@/lib/payment-methods";
import { storeBrandStyle } from "@/lib/brand-palette";
import { ProductCard, ProductImage } from "./product-card";
import { optimizedMediaUrl } from "@/lib/media-url";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { StoreSafety } from "./store-safety";
import { ShippingZoneNotice } from "./shipping-zone-notice";
import { CheckoutModal } from "./checkout-modal";
import { Dialog } from "./dialog";
export function ProductDetail({
  product: p,
  related,
  reviews = [],
}: {
  product: Product;
  related: Product[];
  reviews?: ProductReviewItem[];
}) {
  const {
    addCart,
    cart,
    favorites,
    toggleFavorite,
    user,
    notice,
    ready,
    cartReady,
  } = useShop();
  const router = useRouter();
  const searchParams = useSearchParams();
  const autoCheckoutHandled = useRef(false);
  const initialVariantParam = searchParams.get("variant") || "";
  const initialColorParam = searchParams.get("color") || "";
  const initialQtyParam = Number(searchParams.get("qty") || "1");
  const wantsCheckout = searchParams.get("checkout") === "1";
  const [image, setImage] = useState(0);
  const [zooming, setZooming] = useState(false);
  const zoomFrameRef = useRef<HTMLDivElement>(null);
  const [variantId, setVariantId] = useState(() =>
    p.variants.some((v) => v.id === initialVariantParam)
      ? initialVariantParam
      : "",
  );
  const [color, setColor] = useState(initialColorParam);
  const [quantity, setQuantity] = useState(() =>
    Number.isInteger(initialQtyParam) && initialQtyParam > 0
      ? initialQtyParam
      : 1,
  );
  const [busy, setBusy] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [replaceCartOpen, setReplaceCartOpen] = useState(false);
  const variant = p.variants.find((v) => v.id === variantId);
  const stock = variant?.stock ?? p.stock;
  const colors = variant?.colors.length ? variant.colors : p.colors;
  const isOwner = !!user && p.store.ownerId === user.id;

  const gallerySlides = useMemo(() => {
    const slides: {
      src: string;
      variantId: string | null;
      variantName: string | null;
    }[] = [];
    const indexBySrc = new Map<string, number>();
    for (const src of p.images) {
      if (!src || indexBySrc.has(src)) continue;
      indexBySrc.set(src, slides.length);
      slides.push({ src, variantId: null, variantName: null });
    }
    for (const v of p.variants) {
      const vImages = v.images?.length ? v.images : v.image ? [v.image] : [];
      for (const src of vImages) {
        if (!src) continue;
        const existingIdx = indexBySrc.get(src);
        if (existingIdx !== undefined) {
          if (!slides[existingIdx].variantId) {
            slides[existingIdx].variantId = v.id;
            slides[existingIdx].variantName = v.name;
          }
        } else {
          indexBySrc.set(src, slides.length);
          slides.push({ src, variantId: v.id, variantName: v.name });
        }
      }
    }
    return slides;
  }, [p.images, p.variants]);

  const safeImageIndex =
    gallerySlides.length > 0 ? Math.min(image, gallerySlides.length - 1) : 0;
  const activeSlide = gallerySlides[safeImageIndex];

  function selectSlide(index: number) {
    if (!gallerySlides.length) return;
    setZooming(false);
    const bounded = (index + gallerySlides.length) % gallerySlides.length;
    setImage(bounded);
    const slide = gallerySlides[bounded];
    if (slide?.variantId && slide.variantId !== variantId) {
      const targetVariant = p.variants.find((v) => v.id === slide.variantId);
      setVariantId(slide.variantId);
      setQuantity(1);
      if (
        targetVariant &&
        color &&
        targetVariant.colors.length > 0 &&
        !targetVariant.colors.includes(color)
      ) {
        setColor("");
      }
    }
  }
  useEffect(() => {
    if (
      !wantsCheckout ||
      autoCheckoutHandled.current ||
      !ready ||
      !user ||
      isOwner ||
      stock <= 0
    ) {
      return;
    }
    if (p.variants.length && !variant) return;
    if (colors.length && !color) return;
    autoCheckoutHandled.current = true;
    setCheckoutOpen(true);
    router.replace(`/producto/${p.id}`, { scroll: false });
  }, [
    wantsCheckout,
    ready,
    user,
    isOwner,
    stock,
    p.id,
    p.variants.length,
    variant,
    colors.length,
    color,
    router,
  ]);
  const brandStyle = storeBrandStyle(p.store);
  const hasBrand = Object.keys(brandStyle).length > 0;
  async function add(replaceCart = false) {
    if (p.variants.length && !variant) {
      notice("Selecciona una variante para continuar.");
      return;
    }
    if (colors.length && !color) {
      notice("Selecciona un color para continuar.");
      return;
    }
    if (
      !replaceCart &&
      cart.length > 0 &&
      cart[0].product.store.id !== p.store.id
    ) {
      setReplaceCartOpen(true);
      return;
    }
    setBusy(true);
    try {
      const added = await addCart(
        p,
        quantity,
        variant,
        color || undefined,
        replaceCart,
      );
      if (added) {
        setReplaceCartOpen(false);
        router.push(`/tienda/${p.store.id}`);
      }
    } catch {
      notice("No se pudo agregar el producto. Revisa tu conexión.");
    } finally {
      setBusy(false);
    }
  }
  async function buyDirect() {
    if (!ready || busy || stock <= 0) return;
    if (isOwner) {
      notice(
        "Este producto pertenece a tu tienda. Puedes gestionarlo desde tu panel.",
      );
      return;
    }
    if (p.variants.length && !variant) {
      notice("Elige una variante antes de continuar.");
      return;
    }
    if (colors.length && !color) {
      notice("Elige un color disponible.");
      return;
    }
    if (!user) {
      const nextParams = new URLSearchParams({
        checkout: "1",
        qty: String(quantity),
      });
      if (variant?.id) nextParams.set("variant", variant.id);
      if (color) nextParams.set("color", color);
      router.push(
        `/cuenta?next=${encodeURIComponent(`/producto/${p.id}?${nextParams.toString()}`)}`,
      );
      return;
    }
    setCheckoutOpen(true);
  }
  async function chat() {
    if (!ready || busy) return;
    if (isOwner) {
      notice(
        "Este producto pertenece a tu tienda. Puedes gestionarlo desde tu panel.",
      );
      return;
    }
    if (!user) {
      router.push(`/cuenta?next=${encodeURIComponent(`/producto/${p.id}`)}`);
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await getSupabase()!.rpc(
        "get_or_create_conversation",
        {
          p_buyer_id: user.id,
          p_store_id: p.store.id,
          p_product_id: p.id,
          p_order_id: null,
        },
      );
      if (error) throw error;
      router.push(
        `/mensajes?conversacion=${encodeURIComponent(data)}&producto=${encodeURIComponent(p.id)}`,
      );
    } catch {
      notice("No se pudo abrir la conversación. Intenta nuevamente.");
    } finally {
      setBusy(false);
    }
  }
  function handleZoomMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || !activeSlide?.src) return;
    if ((e.target as HTMLElement | null)?.closest(".detail-gallery-nav")) {
      if (zooming) setZooming(false);
      return;
    }
    const frame = zoomFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    frame.style.setProperty("--zoom-x", `${x.toFixed(2)}%`);
    frame.style.setProperty("--zoom-y", `${y.toFixed(2)}%`);
    if (!zooming) setZooming(true);
  }
  function handleZoomLeave() {
    if (zooming) setZooming(false);
  }
  return (
    <div className="container page-shell">
      <div className="breadcrumbs">
        <Link href="/">Inicio</Link>
        <ChevronRight size={12} />
        <Link href={`/explorar?category=${encodeURIComponent(p.category)}`}>
          {categoryLabel(p.category)}
        </Link>
        <ChevronRight size={12} />
        <span>{p.title}</span>
      </div>
      <div
        className={`detail-grid${hasBrand ? " branded-product-detail" : ""}`}
        style={brandStyle}
      >
        <div>
          <div
            ref={zoomFrameRef}
            className={`detail-main-image${activeSlide?.src ? " can-zoom" : ""}${zooming ? " is-zooming" : ""}`}
            onPointerEnter={handleZoomMove}
            onPointerMove={handleZoomMove}
            onPointerLeave={handleZoomLeave}
          >
            <ProductImage
              src={activeSlide?.src}
              preset="detail"
              priority
              alt={
                activeSlide?.variantName
                  ? `${p.title} · ${activeSlide.variantName}`
                  : p.title
              }
            />
            {gallerySlides.length > 1 && (
              <>
                <button
                  type="button"
                  className="detail-gallery-nav is-prev"
                  aria-label="Foto anterior"
                  onClick={() => selectSlide(safeImageIndex - 1)}
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  type="button"
                  className="detail-gallery-nav is-next"
                  aria-label="Foto siguiente"
                  onClick={() => selectSlide(safeImageIndex + 1)}
                >
                  <ChevronRight size={20} />
                </button>
                <span className="detail-gallery-counter" aria-hidden="true">
                  {safeImageIndex + 1} / {gallerySlides.length}
                </span>
              </>
            )}
          </div>
          {gallerySlides.length > 1 && (
            <div className="detail-thumbs" role="list" aria-label="Galería de fotos">
              {gallerySlides.map((slide, i) => (
                <button
                  type="button"
                  key={`${slide.src}-${i}`}
                  className={i === safeImageIndex ? "active" : ""}
                  aria-label={
                    slide.variantName
                      ? `Ver foto de variante ${slide.variantName}`
                      : `Ver foto ${i + 1}`
                  }
                  aria-pressed={i === safeImageIndex}
                  onClick={() => selectSlide(i)}
                >
                  <img
                    src={optimizedMediaUrl(slide.src, "card")}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  {slide.variantName && (
                    <span className="detail-thumb-variant-tag">
                      {slide.variantName}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-copy">
          <span className="detail-condition">{p.condition}</span>
          <h1>{p.title}</h1>
          {(() => {
            const basePrice = variant?.price ?? p.price;
            const discount = getEffectiveDiscount(p, basePrice);
            const displayRating =
              p.rating && p.rating > 0
                ? p.rating
                : p.store.rating > 0
                  ? p.store.rating
                  : 0;
            const displaySold = p.soldCount && p.soldCount > 0 ? p.soldCount : 0;
            return (
              <div className="detail-price-wrap">
                <div className="detail-price-row">
                  <strong
                    className={`detail-price${discount?.kind === "offer" ? " is-offer" : ""}`}
                  >
                    {money(discount ? discount.finalPrice : basePrice, p.store.currency)}
                  </strong>
                  {discount && (
                    <del className="detail-original-price">
                      {money(discount.originalPrice, p.store.currency)}
                    </del>
                  )}
                  {discount?.kind === "offer" && (
                    <span className="product-offer-tag">
                      -{discount.percent}% OFERTA
                    </span>
                  )}
                </div>
                {(displayRating > 0 || displaySold > 0) && (
                  <div className="product-reputation-row detail-reputation">
                    {displayRating > 0 && (
                      <span className="product-rating-chip">
                        <Star size={13} fill="currentColor" aria-hidden="true" />
                        {displayRating.toFixed(1)}
                      </span>
                    )}
                    {displaySold > 0 && (
                      <span className="product-sold-count">
                        {displaySold}{" "}
                        {displaySold === 1 ? "vendido" : "vendidos"}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
          <p>{p.description}</p>
          <div className="detail-options">
            {p.variants.length > 0 && (
              <label>
                Elige una variante
                <select
                  aria-label="Elige una variante"
                  value={variantId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setVariantId(nextId);
                    setQuantity(1);
                    setColor("");
                    if (nextId) {
                      const slideIdx = gallerySlides.findIndex(
                        (s) => s.variantId === nextId,
                      );
                      if (slideIdx >= 0) setImage(slideIdx);
                    }
                  }}
                >
                  <option value="">Selecciona una opción</option>
                  {p.variants.map((v) => (
                    <option key={v.id} value={v.id} disabled={!v.stock}>
                      {v.name} · {money(v.price, p.store.currency)}
                      {!v.stock ? " · Agotado" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {colors.length > 0 && (
              <label>
                Color
                <select
                  aria-label="Color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                >
                  <option value="">Selecciona un color</option>
                  {colors.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="quantity-row">
            <span>
              {stock > 0 ? `${stock} disponibles` : "Sin existencias"}
            </span>
            <div className="quantity-control">
              <Tooltip label="Disminuir cantidad">
                <button
                  aria-label="Disminuir cantidad"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity(quantity - 1)}
                >
                  <Minus size={15} />
                </button>
              </Tooltip>
              <span aria-live="polite">{quantity}</span>
              <Tooltip label="Aumentar cantidad">
                <button
                  aria-label="Aumentar cantidad"
                  disabled={quantity >= stock}
                  onClick={() => setQuantity(quantity + 1)}
                >
                  <Plus size={15} />
                </button>
              </Tooltip>
            </div>
          </div>
          {p.store.acceptedPaymentMethods &&
            p.store.acceptedPaymentMethods.length > 0 && (
              <div
                className="detail-payment-methods"
                aria-label="Métodos de pago aceptados por la tienda"
              >
                <span className="detail-payment-label">
                  <Wallet size={14} aria-hidden="true" />
                  Acepta:
                </span>
                {p.store.acceptedPaymentMethods.map((method) => (
                  <span className="detail-payment-pill" key={method}>
                    {formatPaymentMethodLabel(method)}
                  </span>
                ))}
              </div>
            )}
          <ShippingZoneNotice
            store={p.store}
            productAllowsNational={p.shipping}
          />
          <div className="detail-actions-stack">
            <button
              type="button"
              className="button primary detail-buy-now-btn"
              disabled={!ready || busy || stock <= 0 || isOwner}
              onClick={() => void buyDirect()}
            >
              <Zap size={18} />
              {busy ? "Un momento…" : "Comprar ahora"}
            </button>
            <div className="detail-actions detail-actions-row">
              <button
                type="button"
                className="button outlined"
                disabled={
                  !ready ||
                  !cartReady ||
                  busy ||
                  stock <= 0 ||
                  p.store.ownerId === user?.id
                }
                onClick={() => void add()}
              >
                <ShoppingCart size={18} />
                {busy ? "Un momento…" : "Añadir al carrito"}
              </button>
              {user && (
                <Tooltip
                  label={
                    favorites.includes(p.id)
                      ? "Quitar de mis favoritos"
                      : "Guardar en mis favoritos"
                  }
                >
                  <button
                    type="button"
                    className={`favorite-button ${favorites.includes(p.id) ? "saved" : ""}`}
                    aria-label="Guardar producto en favoritos"
                    aria-pressed={favorites.includes(p.id)}
                    onClick={() => void toggleFavorite(p)}
                  >
                    <Heart
                      size={20}
                      fill={favorites.includes(p.id) ? "currentColor" : "none"}
                    />
                  </button>
                </Tooltip>
              )}
              <Tooltip label="Compartir producto">
                <button
                  type="button"
                  className="button outlined detail-share-btn"
                  aria-label="Compartir producto"
                  onClick={async () => {
                    const url = window.location.href;
                    const priceLabel = money(
                      variant?.price ?? p.price,
                      p.store.currency,
                    );
                    const inviteText = `Mira este producto en Véndame: ${p.title} (${priceLabel})`;
                    if (typeof navigator.share === "function") {
                      try {
                        await navigator.share({
                          title: `${p.title} · Véndame`,
                          text: inviteText,
                          url,
                        });
                        return;
                      } catch (err) {
                        if (
                          err instanceof DOMException &&
                          err.name === "AbortError"
                        ) {
                          return;
                        }
                      }
                    }
                    try {
                      await navigator.clipboard.writeText(
                        `${inviteText}\n${url}`,
                      );
                      notice("Texto y enlace del producto copiados");
                    } catch {
                      notice(
                        "Puedes copiar el enlace desde la barra del navegador.",
                      );
                    }
                  }}
                >
                  <Share2 size={18} />
                </button>
              </Tooltip>
            </div>
          </div>
          {isOwner ? (
            <Link
              className="text-link"
              style={{ marginTop: 17 }}
              href="/mi-tienda/productos"
            >
              Gestionar mis productos
            </Link>
          ) : (
            <button
              className="text-link"
              style={{ marginTop: 17 }}
              disabled={!ready || busy}
              onClick={() => void chat()}
            >
              <MessageCircle size={17} />
              Pregúntale al vendedor
            </button>
          )}
          <div className="detail-info">
            <Truck />
            <div>
              <strong>
                {p.shipping ? "Envíos dentro del país" : "Entrega en tu ciudad"}
              </strong>
              {p.shipping
                ? `Envío referencial: ${money(p.shippingCost, p.store.currency)}. Acuerda la entrega por chat.`
                : "Coordina el lugar y la entrega con el vendedor."}
            </div>
          </div>
          <div className="detail-info">
            <MessageCircle />
            <div>
              <strong>Conversa y acuerda tu compra</strong>El pago se realiza
              directamente al vendedor. Vendame no recibe ni custodia tu dinero.
            </div>
          </div>
          <div className="detail-store">
            <span className="store-avatar">
              {p.store.logo ? (
                <img
                  src={optimizedMediaUrl(p.store.logo, "card")}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  style={{
                    objectPosition: `${50 + (p.store.logoPositionX || 0) * 50}% ${50 + (p.store.logoPositionY || 0) * 50}%`,
                  }}
                />
              ) : (
                <Store size={23} />
              )}
            </span>
            <div>
              <h3>
                {p.store.name} {p.store.verified && <BadgeCheck size={14} />}
              </h3>
              {p.store.legalByline && (
                <small className="detail-store-byline">
                  {p.store.legalByline}
                </small>
              )}
              <p>
                <MapPin size={12} /> {p.store.city}
              </p>
            </div>
            <Link href={`/tienda/${p.store.id}`} className="text-link">
              Ver tienda
              <ChevronRight size={14} />
            </Link>
          </div>
          <StoreSafety
            storeId={p.store.id}
            productId={p.id}
            ownerId={p.store.ownerId}
          />
        </div>
      </div>

      <section
        className={`product-reviews-section${hasBrand ? " branded-product-reviews" : ""}`}
        style={brandStyle}
        aria-labelledby="product-reviews-heading"
      >
        <div className="section-title">
          <div>
            <span className="eyebrow muted">OPINIONES VERIFICADAS</span>
            <h2 id="product-reviews-heading">Valoraciones del producto</h2>
          </div>
          {reviews.length > 0 && (
            <span className="product-reviews-summary-pill">
              <Star size={15} fill="currentColor" aria-hidden="true" />
              <strong>
                {(
                  reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
                ).toFixed(1)}
              </strong>
              <small>
                · {reviews.length}{" "}
                {reviews.length === 1 ? "valoración" : "valoraciones"}
              </small>
            </span>
          )}
        </div>
        {reviews.length > 0 ? (
          <div className="product-reviews-grid">
            {reviews.map((rev) => (
              <article className="product-review-card" key={rev.id}>
                <div className="product-review-card-head">
                  <div className="review-author-chip">
                    <span className="review-author-avatar" aria-hidden="true">
                      {rev.reviewerAvatarUrl ? (
                        <img
                          src={optimizedMediaUrl(rev.reviewerAvatarUrl, "card")}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        (rev.reviewerFirstName || "C").charAt(0).toUpperCase()
                      )}
                    </span>
                    <div className="review-author-meta">
                      <strong>{rev.reviewerFirstName || "Comprador"}</strong>
                      <span
                        className="product-review-stars"
                        aria-label={`${rev.rating} de 5 estrellas`}
                      >
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            size={13}
                            fill={s <= rev.rating ? "currentColor" : "none"}
                            aria-hidden="true"
                          />
                        ))}
                      </span>
                    </div>
                  </div>
                  {rev.createdAt && (
                    <time className="product-review-date">
                      {new Date(rev.createdAt).toLocaleDateString("es-419", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                  )}
                </div>
                {rev.comment ? (
                  <p className="product-review-comment">{rev.comment}</p>
                ) : (
                  <p className="product-review-comment is-empty">
                    Calificó este producto con {rev.rating} de 5 estrellas.
                  </p>
                )}
                {rev.sellerReply && (
                  <div className="review-seller-reply">
                    <div className="review-seller-reply-head">
                      <strong>Respuesta de {p.store.name}</strong>
                      {rev.sellerRepliedAt && (
                        <time>
                          {new Date(rev.sellerRepliedAt).toLocaleDateString(
                            "es-419",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            },
                          )}
                        </time>
                      )}
                    </div>
                    <p>{rev.sellerReply}</p>
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="product-reviews-empty">
            <Star size={20} aria-hidden="true" />
            <p>
              Todavía no hay valoraciones para este producto. Cuando completes
              una compra, podrás calificarlo desde el detalle de tu pedido.
            </p>
          </div>
        )}
      </section>

      {related.length > 0 && (
        <section className="related-section">
          <div className="section-title">
            <h2>También podría ir contigo</h2>
          </div>
          <div className="product-grid">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
      <Dialog
        open={replaceCartOpen}
        title="Cambiar de tienda en tu carrito"
        busy={busy}
        className={hasBrand ? "branded-checkout-dialog" : ""}
        style={brandStyle}
        onClose={() => !busy && setReplaceCartOpen(false)}
      >
        <p className="field-hint" style={{ marginTop: 0 }}>
          Tu carrito actual tiene productos de{" "}
          <strong>{cart[0]?.product.store.name || "otra tienda"}</strong>. En
          Véndame cada carrito agrupa productos de un solo vendedor.
        </p>
        <p style={{ margin: "10px 0 0", fontSize: 13.5 }}>
          ¿Quieres vaciar tu carrito anterior y agregar{" "}
          <strong>{p.title}</strong> de <strong>{p.store.name}</strong>?
        </p>
        <div className="form-actions">
          <Link
            href="/carrito"
            className="button outlined"
            onClick={() => setReplaceCartOpen(false)}
          >
            Ir a mi carrito actual
          </Link>
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void add(true)}
          >
            {busy ? "Actualizando…" : "Reemplazar carrito y agregar"}
          </button>
        </div>
      </Dialog>
      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        storeId={p.store.id}
        currency={p.store.currency}
        subtotal={(variant?.price ?? p.price) * quantity}
        items={[
          {
            title: p.title,
            variant: variant?.name || null,
            color: color || null,
            quantity,
            subtotal: (variant?.price ?? p.price) * quantity,
          },
        ]}
        mode="direct"
        directPayload={{
          productId: p.id,
          variantId: variant?.id || null,
          color: color || null,
          quantity,
        }}
      />
    </div>
  );
}
