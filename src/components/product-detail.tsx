"use client";
import { Tooltip } from "./tooltip";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Heart,
  Minus,
  Plus,
  ShoppingBag,
  Truck,
  MessageCircle,
  Store,
  MapPin,
  ChevronRight,
  Share2,
  BadgeCheck,
} from "lucide-react";
import { money, categoryLabel, type Product } from "@/lib/types";
import { ProductCard, ProductImage } from "./product-card";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { StoreSafety } from "./store-safety";
export function ProductDetail({
  product: p,
  related,
}: {
  product: Product;
  related: Product[];
}) {
  const { addCart, favorites, toggleFavorite, user, notice, ready, cartReady } =
    useShop();
  const router = useRouter();
  const [image, setImage] = useState(0);
  const [variantId, setVariantId] = useState("");
  const [color, setColor] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const variant = p.variants.find((v) => v.id === variantId);
  const stock = variant?.stock ?? p.stock;
  const colors = variant?.colors.length ? variant.colors : p.colors;
  const isOwner = !!user && p.store.ownerId === user.id;
  async function add() {
    if (p.variants.length && !variant) {
      notice("Selecciona una variante para continuar.");
      return;
    }
    if (colors.length && !color) {
      notice("Selecciona un color para continuar.");
      return;
    }
    setBusy(true);
    try {
      await addCart(p, quantity, variant, color || undefined);
    } catch {
      notice("No se pudo agregar el producto. Revisa tu conexión.");
    } finally {
      setBusy(false);
    }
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
      router.push(`/mensajes?conversacion=${encodeURIComponent(data)}`);
    } catch {
      notice("No se pudo abrir la conversación. Intenta nuevamente.");
    } finally {
      setBusy(false);
    }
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
      <div className="detail-grid">
        <div>
          <div className="detail-main-image">
            <ProductImage
              src={variant?.image || p.images[image]}
              alt={p.title}
            />
          </div>
          {p.images.length > 1 && (
            <div className="detail-thumbs">
              {p.images.map((src, i) => (
                <button
                  key={src}
                  className={i === image ? "active" : ""}
                  aria-label={`Ver foto ${i + 1}`}
                  onClick={() => setImage(i)}
                >
                  <img src={src} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-copy">
          <span className="detail-condition">{p.condition}</span>
          <h1>{p.title}</h1>
          <strong className="detail-price">
            {money(variant?.price ?? p.price, p.store.currency)}
          </strong>
          <p>{p.description}</p>
          <div className="detail-options">
            {p.variants.length > 0 && (
              <label>
                Elige una variante
                <select
                  aria-label="Elige una variante"
                  value={variantId}
                  onChange={(e) => {
                    setVariantId(e.target.value);
                    setQuantity(1);
                    setColor("");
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
          <div className="detail-actions">
            <button
              className="button primary"
              disabled={
                !ready ||
                !cartReady ||
                busy ||
                stock <= 0 ||
                p.store.ownerId === user?.id
              }
              onClick={() => void add()}
            >
              <ShoppingBag size={18} />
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
                className="button outlined"
                aria-label="Compartir producto"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(window.location.href);
                    notice("Enlace del producto copiado");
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
              <Store size={23} />
            </span>
            <div>
              <h3>
                {p.store.name} {p.store.verified && <BadgeCheck size={14} />}
              </h3>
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
    </div>
  );
}
