import { queryStores } from "@/lib/catalog";
import Link from "next/link";
import { OwnStoreBadge } from "@/components/own-store-badge";
import { Store, MapPin, ChevronRight, BadgeCheck } from "lucide-react";
export const metadata = { title: "Descubre tiendas" };
export default async function Page() {
  let error = false;
  const stores = await queryStores().catch(() => {
    error = true;
    return [];
  });
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <span className="eyebrow muted">
          EL TALENTO DETRÁS DE CADA PRODUCTO
        </span>
        <h1>Tiendas con algo para ti</h1>
        <p>
          Descubre negocios y emprendimientos. Conoce su catálogo y conversa
          directamente.
        </p>
      </div>
      {!stores.length && (
        <div className="empty-state">
          <Store size={40} />
          <h2>
            {error
              ? "No se pudieron cargar las tiendas"
              : "Todavía no hay tiendas disponibles"}
          </h2>
          <p>
            {error
              ? "Vuelve a intentar en unos momentos."
              : "Los negocios aparecerán aquí cuando activen su tienda."}
          </p>
          <Link href="/mi-tienda" className="button primary">
            Crear mi tienda
          </Link>
        </div>
      )}
      <div className="store-grid">
        {stores.map((s, i) => (
          <Link href={`/tienda/${s.id}`} className="store-card" key={s.id}>
            <span className={`store-avatar avatar-${i % 4}`}>
              {s.logo ? <img src={s.logo} alt="" /> : <Store />}
            </span>
            <div>
              <h3>
                {s.name}
                {s.verified && <BadgeCheck size={15} />}
                <OwnStoreBadge ownerId={s.ownerId} />
              </h3>
              <p>
                <MapPin size={13} />
                {s.city}
              </p>
              <small>
                {s.reviews
                  ? `${s.rating.toFixed(1)} · ${s.reviews} calificaciones`
                  : "Sin calificaciones"}
              </small>
            </div>
            <ChevronRight size={18} />
          </Link>
        ))}
      </div>
    </div>
  );
}
