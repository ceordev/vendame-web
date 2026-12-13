"use client";
import Link from "next/link";
import { Heart, MapPin, BadgeCheck, ImageOff } from "lucide-react";
import type { Product } from "@/lib/types";
import { money } from "@/lib/types";
import { useShop } from "./providers";
import { Tooltip } from "./tooltip";
import { OwnStoreBadge } from "./own-store-badge";
export function ProductImage({
  src,
  alt,
  className = "",
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const onError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    e.currentTarget.style.display = "none";
    e.currentTarget.parentElement?.classList.add("image-failed");
  };
  return (
    <span className={`product-image ${className}`}>
      {src ? (
        <img src={src} alt={alt} loading="lazy" onError={onError} />
      ) : (
        <span className="image-placeholder">
          <ImageOff />
          <span>Sin fotografía</span>
        </span>
      )}
    </span>
  );
}
export function ProductCard({ product: p }: { product: Product }) {
  const { favorites, toggleFavorite, user } = useShop();
  const saved = favorites.includes(p.id);
  return (
    <article className="product-card">
      <div className="product-photo">
        {user && p.store.ownerId === user.id && (
          <span className="own-product-badge">Tu producto</span>
        )}
        <Link href={`/producto/${p.id}`} tabIndex={-1} aria-hidden="true">
          <ProductImage src={p.images[0]} alt={p.title} />
        </Link>
        <span
          className={`condition-label ${p.condition === "Nuevo" ? "is-new" : ""}`}
        >
          {p.condition}
        </span>
        {user && (
          <Tooltip
            label={
              saved ? "Quitar de mis favoritos" : "Guardar en mis favoritos"
            }
          >
            <button
              className={`favorite-button ${saved ? "saved" : ""}`}
              aria-label={`${saved ? "Quitar de" : "Guardar en"} favoritos: ${p.title}`}
              aria-pressed={saved}
              onClick={() => void toggleFavorite(p)}
            >
              <Heart size={18} fill={saved ? "currentColor" : "none"} />
            </button>
          </Tooltip>
        )}
        {p.stock === 0 && <span className="out-stock">Agotado</span>}
      </div>
      <div className="product-info">
        <Link className="product-store" href={`/tienda/${p.store.id}`}>
          {p.store.name}
          {p.store.verified && <BadgeCheck size={13} />}
          <OwnStoreBadge ownerId={p.store.ownerId} />
        </Link>
        <Link className="product-title" href={`/producto/${p.id}`}>
          {p.title}
        </Link>
        <ProductPrice product={p} />
        <div className="product-meta">
          <span>
            <MapPin size={12} />
            {p.store.city}
          </span>
          <span>{p.shipping ? "Envío nacional" : "Entrega local"}</span>
        </div>
      </div>
    </article>
  );
}
export function ProductPrice({ product: p }: { product: Product }) {
  return (
    <strong className="product-price">
      {p.variants.length ? <small>Desde </small> : ""}
      {money(
        p.variants.length
          ? Math.min(...p.variants.map((v) => v.price))
          : p.price,
        p.store.currency,
      )}
    </strong>
  );
}
