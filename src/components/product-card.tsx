"use client";
import { memo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Heart,
  MapPin,
  BadgeCheck,
  ImageOff,
  Layers,
  Star,
} from "lucide-react";
import type { Product } from "@/lib/types";
import { getEffectiveDiscount, money } from "@/lib/types";
import { useShop } from "./providers";
import { Tooltip } from "./tooltip";
import { OwnStoreBadge } from "./own-store-badge";
import {
  optimizedMediaUrl,
  type MediaImagePreset,
} from "@/lib/media-url";
export function ProductImage({
  src,
  alt,
  className = "",
  preset = "card",
  priority = false,
}: {
  src?: string;
  alt: string;
  className?: string;
  preset?: MediaImagePreset;
  priority?: boolean;
}) {
  const transformedSrc = optimizedMediaUrl(src, preset);
  const onError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (src && img.dataset.fallbackApplied !== "1" && img.src !== src) {
      img.dataset.fallbackApplied = "1";
      img.src = src;
      return;
    }
    img.style.display = "none";
    img.parentElement?.classList.add("image-failed");
  };
  return (
    <span className={`product-image ${className}`}>
      {transformedSrc ? (
        <img
          src={transformedSrc}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          onError={onError}
        />
      ) : (
        <span className="image-placeholder">
          <ImageOff />
          <span>Sin fotografía</span>
        </span>
      )}
    </span>
  );
}
export const ProductCard = memo(function ProductCard({
  product: p,
}: {
  product: Product;
}) {
  const { favorites, toggleFavorite, user } = useShop();
  const router = useRouter();
  const saved = user ? favorites.includes(p.id) : false;
  const discount = getEffectiveDiscount(p);
  const displayRating =
    p.rating && p.rating > 0
      ? p.rating
      : p.store.rating > 0
        ? p.store.rating
        : 0;
  const displaySold = p.soldCount && p.soldCount > 0 ? p.soldCount : 0;

  return (
    <article className="product-card">
      <div className="product-photo">
        {user && p.store.ownerId === user.id && (
          <span className="own-product-badge">Tu producto</span>
        )}
        <Link href={`/producto/${p.id}`} tabIndex={-1} aria-hidden="true">
          <ProductImage src={p.images[0]} alt={p.title} />
        </Link>
        {discount?.kind === "offer" ? (
          <span className="offer-percent-badge">-{discount.percent}%</span>
        ) : (
          <span
            className={`condition-label ${p.condition === "Nuevo" ? "is-new" : ""}`}
          >
            {p.condition}
          </span>
        )}
        <Tooltip
          label={
            !user
              ? "Inicia sesión para guardar favoritos"
              : saved
                ? "Quitar de mis favoritos"
                : "Guardar en mis favoritos"
          }
        >
          <button
            type="button"
            className={`favorite-button ${saved ? "saved" : ""}`}
            aria-label={`${saved ? "Quitar de" : "Guardar en"} favoritos: ${p.title}`}
            aria-pressed={saved}
            onClick={() => {
              if (!user) {
                router.push(
                  `/cuenta?next=${encodeURIComponent(`/producto/${p.id}`)}`,
                );
                return;
              }
              void toggleFavorite(p);
            }}
          >
            <Heart size={18} fill={saved ? "currentColor" : "none"} />
          </button>
        </Tooltip>
        {p.stock === 0 && <span className="out-stock">Agotado</span>}
      </div>
      <div className="product-info">
        <div className="product-price-block">
          <ProductPrice product={p} />
          {discount && (
            <div className="product-discount-meta">
              <del className="product-original-price">
                {money(discount.originalPrice, p.store.currency)}
              </del>
              {discount.kind === "offer" && (
                <span className="product-offer-tag">-{discount.percent}%</span>
              )}
            </div>
          )}
        </div>
        <Link className="product-title" href={`/producto/${p.id}`}>
          {p.title}
        </Link>
        {(displayRating > 0 || displaySold > 0 || p.variants.length > 0) && (
          <div className="product-reputation-row">
            {displayRating > 0 && (
              <span className="product-rating-chip">
                <Star size={12} fill="currentColor" aria-hidden="true" />
                {displayRating.toFixed(1)}
              </span>
            )}
            {displaySold > 0 && (
              <span className="product-sold-count">
                {displaySold} {displaySold === 1 ? "vendido" : "vendidos"}
              </span>
            )}
            {p.variants.length > 0 && (
              <span className="product-variants-pill">
                <Layers size={11} />
                {p.variants.length}{" "}
                {p.variants.length === 1 ? "opción" : "opciones"}
              </span>
            )}
          </div>
        )}
        <Link className="product-store" href={`/tienda/${p.store.id}`}>
          <span className="product-store-name">{p.store.name}</span>
          {p.store.verified && <BadgeCheck size={13} />}
          <OwnStoreBadge ownerId={p.store.ownerId} />
        </Link>
        <div className="product-meta">
          <span>
            <MapPin size={12} />
            {p.store.city}
          </span>
          <span className={p.shipping ? "meta-shipping" : ""}>
            {p.shipping ? "Envío nacional" : "Entrega local"}
          </span>
        </div>
      </div>
    </article>
  );
});
export function ProductPrice({ product: p }: { product: Product }) {
  const discount = getEffectiveDiscount(p);
  const rawPrice = p.variants.length
    ? Math.min(...p.variants.map((v) => v.price))
    : p.price;
  const shownPrice = discount ? discount.finalPrice : rawPrice;
  return (
    <strong
      className={`product-price${discount?.kind === "offer" ? " is-offer" : ""}`}
    >
      {p.variants.length ? <small>Desde </small> : ""}
      {money(shownPrice, p.store.currency)}
    </strong>
  );
}
