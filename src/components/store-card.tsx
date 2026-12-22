"use client";
import { memo } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  ChevronRight,
  MapPin,
  ShoppingBag,
  Star,
  Store as StoreIcon,
  Tag,
} from "lucide-react";
import { categoryLabel, type Store } from "@/lib/types";
import { OwnStoreBadge } from "./own-store-badge";
import { optimizedMediaUrl } from "@/lib/media-url";

export const StoreCard = memo(function StoreCard({
  store: s,
  index = 0,
  badge,
}: {
  store: Store;
  index?: number;
  badge?: string;
}) {
  const coverStyle = s.banner
    ? undefined
    : s.primaryColor
      ? {
          background: `linear-gradient(135deg, ${s.primaryColor}26 0%, ${s.primaryColor}55 100%)`,
        }
      : undefined;

  return (
    <Link href={`/tienda/${s.id}`} className="store-card-rich">
      <div
        className={`store-card-cover cover-tone-${index % 4}`}
        style={coverStyle}
      >
        {s.banner && (
          <img
            src={optimizedMediaUrl(s.banner, "card")}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(e) => {
              const img = e.currentTarget;
              if (s.banner && img.dataset.fallbackApplied !== "1" && img.src !== s.banner) {
                img.dataset.fallbackApplied = "1";
                img.src = s.banner;
              }
            }}
            style={{
              objectPosition: `50% ${Math.max(0, Math.min(100, 50 + (s.bannerPosition || 0) * 50))}%`,
            }}
          />
        )}
        <div className="store-card-cover-badges">
          {badge && <span className="store-highlight-pill">{badge}</span>}
          {(s.storeDiscountPercent || 0) > 0 && (
            <span
              className={`store-discount-pill${s.storeDiscountKind === "offer" ? " is-offer" : ""}`}
            >
              -{s.storeDiscountPercent}% en tienda
            </span>
          )}
        </div>
      </div>

      <div className="store-card-body">
        <div className="store-card-identity">
          <span className={`store-card-logo avatar-${index % 4}`}>
            {s.logo ? (
              <img
                src={optimizedMediaUrl(s.logo, "card")}
                alt=""
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (s.logo && img.dataset.fallbackApplied !== "1" && img.src !== s.logo) {
                    img.dataset.fallbackApplied = "1";
                    img.src = s.logo;
                  }
                }}
              />
            ) : (
              <StoreIcon size={24} />
            )}
          </span>
          <div className="store-card-heading">
            <h3>
              <span className="store-card-name">{s.name}</span>
              {s.verified && (
                <BadgeCheck size={15} className="store-verified-icon" />
              )}
              <OwnStoreBadge ownerId={s.ownerId} />
            </h3>
            <div className="store-card-tags">
              {s.category && (
                <span className="store-category-pill">
                  <Tag size={11} />
                  {categoryLabel(s.category)}
                </span>
              )}
              {s.city && (
                <span className="store-city-meta">
                  <MapPin size={12} />
                  {s.city}
                </span>
              )}
            </div>
          </div>
        </div>

        <p className="store-card-description">
          {s.description
            ? s.description
            : "Conoce su catálogo, consulta disponibilidad y coordina tu compra directamente."}
        </p>

        <div className="store-card-footer">
          <div className="store-card-stats">
            {s.reviews > 0 ? (
              <span className="store-stat-rating">
                <Star size={12} fill="currentColor" aria-hidden="true" />
                <strong>{s.rating.toFixed(1)}</strong>
                <small>({s.reviews})</small>
              </span>
            ) : (
              <span className="store-stat-muted">Nueva en Véndame</span>
            )}
            {(s.totalSales || 0) > 0 && (
              <span className="store-stat-sales">
                <ShoppingBag size={12} aria-hidden="true" />
                {s.totalSales} {s.totalSales === 1 ? "venta" : "ventas"}
              </span>
            )}
          </div>
          <span className="store-card-cta">
            Ver tienda
            <ChevronRight size={15} />
          </span>
        </div>
      </div>
    </Link>
  );
});
