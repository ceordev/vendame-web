import {
  Globe,
  Instagram,
  MapPin,
  MessageCircle,
  Navigation,
  Facebook,
} from "lucide-react";
import type { Store } from "@/lib/types";
import type { CSSProperties } from "react";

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
  ["websiteUrl", "Sitio web", Globe, "var(--primary)"],
] as const;

export function StorefrontDetails({
  store,
  preview = false,
}: {
  store: Store;
  preview?: boolean;
}) {
  const physical =
    ["physical", "hybrid"].includes(store.businessMode || "") &&
    store.physicalAddress;
  const hasCoordinates =
    Number.isFinite(store.latitude) && Number.isFinite(store.longitude);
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
          <span>✦</span>
          {store.publicStatus}
        </div>
      )}
      {physical && (
        <section className="storefront-info-card">
          <h3>
            <MapPin size={18} /> Ubicación de la tienda
          </h3>
          <div className="storefront-location-row">
            <div>
              <strong>Local físico</strong>
              <p>{store.physicalAddress}</p>
              <small>{store.city}</small>
            </div>
            {hasCoordinates && (
              <a
                className="text-link"
                href={`https://www.google.com/maps/search/?api=1&query=${store.latitude},${store.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation size={15} /> Ver mapa
              </a>
            )}
          </div>
        </section>
      )}
      <div className="storefront-reputation">
        <span>
          {store.reviews
            ? `★ ${store.rating.toFixed(1)} · ${store.reviews} calificaciones`
            : "Aún no tiene calificaciones"}
        </span>
        <span>
          Moneda del catálogo: <strong>{store.currency}</strong>
        </span>
      </div>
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
              <Icon size={17} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}
      {!preview && !physical && (
        <p className="field-hint storefront-mode">
          Tienda virtual · Atención y entregas coordinadas por chat.
        </p>
      )}
    </div>
  );
}
