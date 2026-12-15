import {
  CheckCircle2,
  Coins,
  Globe,
  Instagram,
  Megaphone,
  MessageCircle,
  Facebook,
  Star,
} from "lucide-react";
import type { Store, StorePickupPoint } from "@/lib/types";
import type { CSSProperties } from "react";
import { StorefrontLocations } from "./storefront-locations";
import { ShippingZoneNotice } from "./shipping-zone-notice";

function safeExternalUrl(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

const socialLinks = [
  ["instagramUrl", "Instagram", Instagram, "#E4405F"],
  ["facebookUrl", "Facebook", Facebook, "#1877F2"],
  ["tiktokUrl", "TikTok", Globe, "#111827"],
  ["whatsappUrl", "WhatsApp", MessageCircle, "#16A34A"],
  ["websiteUrl", "Sitio web", Globe, "var(--store-on-accent, var(--primary))"],
] as const;

export function StorefrontDetails({
  store,
  pickupPoints = [],
  preview = false,
}: {
  store: Store;
  pickupPoints?: StorePickupPoint[];
  preview?: boolean;
}) {
  const links = socialLinks.flatMap(([key, label, Icon, color]) => {
    const url = safeExternalUrl(
      store[key as keyof Store] as string | undefined,
    );
    return url ? [{ label, url, Icon, color }] : [];
  });
  return (
    <div className="storefront-details">
      {store.publicStatus && (
        <div className="store-public-status" role="status">
          <Megaphone
            size={17}
            className="store-status-icon"
            aria-hidden="true"
          />
          <span>{store.publicStatus}</span>
        </div>
      )}

      <div className="storefront-meta-row">
        <div
          className="storefront-reputation storefront-reputation-grid"
          aria-label="Reputación de la tienda"
        >
          <div className="storefront-metric-tile">
            <Star size={17} aria-hidden="true" />
            <strong>
              {store.reviews > 0 ? `${store.rating.toFixed(1)} ★` : "—"}
            </strong>
            <span>
              {store.reviews > 0
                ? `${store.reviews} opiniones`
                : "Sin calificaciones"}
            </span>
          </div>
          <div className="storefront-metric-tile">
            <CheckCircle2 size={17} aria-hidden="true" />
            <strong>{store.totalSales ?? 0}</strong>
            <span>Ventas exitosas</span>
          </div>
          <div className="storefront-metric-tile">
            <Coins size={17} aria-hidden="true" />
            <strong>{store.currency}</strong>
            <span>Moneda</span>
          </div>
        </div>

        <StorefrontLocations
          store={store}
          pickupPoints={pickupPoints}
          preview={preview}
        />
      </div>

      {!preview && <ShippingZoneNotice store={store} />}

      {links.length > 0 && (
        <nav
          className="storefront-socials"
          aria-label="Redes y enlaces de la tienda"
        >
          {links.map(({ label, url, Icon, color }) => (
            <a
              key={label}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ "--social-color": color } as CSSProperties}
            >
              <Icon size={16} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
