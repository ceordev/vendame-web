"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Award,
  Flame,
  MapPin,
  Search,
  Store as StoreIcon,
  X,
} from "lucide-react";
import { categories, categoryLabel, cities, type Store } from "@/lib/types";
import { StoreCard } from "./store-card";
import { useDeliveryLocation } from "./delivery-location";
import {
  countryNameByCode,
  evaluateShippingCoverage,
} from "@/lib/shipping-coverage";

const STORES_CHUNK = 24;

export function StoresDirectory({
  stores,
  error = false,
}: {
  stores: Store[];
  error?: boolean;
}) {
  const { location: delivery } = useDeliveryLocation();
  const [showAllRegions, setShowAllRegions] = useState(false);
  useEffect(() => {
    setShowAllRegions(false);
  }, [delivery.countryCode, delivery.city]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todos");
  const [city, setCity] = useState(cities[0]);
  const [sort, setSort] = useState<"featured" | "rating" | "sales" | "name">(
    "featured",
  );
  const [visibleLimit, setVisibleLimit] = useState(STORES_CHUNK);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const regionalStores = useMemo(
    () =>
      stores.filter((s) => evaluateShippingCoverage(s, delivery).covered),
    [stores, delivery],
  );
  const activeStores = showAllRegions ? stores : regionalStores;
  const deliveryLabel =
    delivery.city && delivery.city !== "Todas las ciudades"
      ? `${delivery.city}, ${countryNameByCode(delivery.countryCode)}`
      : countryNameByCode(delivery.countryCode);

  const hasFilters =
    Boolean(query.trim()) || category !== "Todos" || city !== cities[0];

  const availableCategories = useMemo(() => {
    const present = new Set(
      stores.map((s) => s.category).filter((c): c is string => Boolean(c)),
    );
    return [
      "Todos",
      ...categories.slice(1).filter((c) => present.has(c)),
      ...[...present].filter((c) => !categories.includes(c)),
    ];
  }, [stores]);

  const topRated = useMemo(() => {
    return [...activeStores]
      .filter((s) => s.reviews > 0 && s.rating > 0)
      .sort((a, b) => b.rating - a.rating || b.reviews - a.reviews)
      .slice(0, 3);
  }, [activeStores]);

  const featured = useMemo(() => {
    const score = (s: Store) =>
      (s.verified ? 40 : 0) +
      (s.banner ? 15 : 0) +
      (s.logo ? 10 : 0) +
      ((s.storeDiscountPercent || 0) > 0 ? 25 : 0) +
      Math.min(50, (s.totalSales || 0) * 5) +
      s.rating * 6;
    return [...activeStores].sort((a, b) => score(b) - score(a)).slice(0, 3);
  }, [activeStores]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = activeStores.filter((s) => {
      if (category !== "Todos" && s.category !== category) return false;
      if (city !== cities[0] && s.city !== city) return false;
      if (q) {
        const hay =
          `${s.name} ${s.description} ${s.category || ""} ${s.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sort === "rating")
        return b.rating - a.rating || b.reviews - a.reviews;
      if (sort === "sales") return (b.totalSales || 0) - (a.totalSales || 0);
      if (sort === "name") return a.name.localeCompare(b.name, "es");
      const scoreA =
        (a.verified ? 30 : 0) +
        (a.totalSales || 0) * 4 +
        a.rating * 5 +
        ((a.storeDiscountPercent || 0) > 0 ? 15 : 0);
      const scoreB =
        (b.verified ? 30 : 0) +
        (b.totalSales || 0) * 4 +
        b.rating * 5 +
        ((b.storeDiscountPercent || 0) > 0 ? 15 : 0);
      return scoreB - scoreA;
    });
  }, [activeStores, query, category, city, sort]);

  useEffect(() => {
    setVisibleLimit(STORES_CHUNK);
  }, [query, category, city, sort, showAllRegions, delivery.countryCode, delivery.city]);

  const hasMoreStores = visibleLimit < filtered.length;
  useEffect(() => {
    if (!hasMoreStores) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((n) => Math.min(n + STORES_CHUNK, filtered.length));
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreStores, filtered.length]);

  function clearFilters() {
    setQuery("");
    setCategory("Todos");
    setCity(cities[0]);
  }

  if (!stores.length) {
    return (
      <div className="empty-state">
        <StoreIcon size={40} />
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
        <Link href="/vender" className="button primary">
          Crear mi tienda
        </Link>
      </div>
    );
  }

  return (
    <div className="stores-directory">
      <div className="stores-toolbar">
        <label className="stores-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar tiendas"
            placeholder="Buscar tienda por nombre, categoría o ciudad…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="stores-toolbar-selects">
          <label className="quick-city-select">
            <MapPin size={14} aria-hidden="true" />
            <select
              aria-label="Filtrar tiendas por ciudad"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            >
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c === cities[0] ? "Todo el país" : c}
                </option>
              ))}
            </select>
          </label>
          <label className="sort-label">
            Ordenar:{" "}
            <select
              aria-label="Ordenar tiendas"
              value={sort}
              onChange={(e) =>
                setSort(
                  e.target.value as "featured" | "rating" | "sales" | "name",
                )
              }
            >
              <option value="featured">Destacadas</option>
              <option value="rating">Mejor puntuadas</option>
              <option value="sales">Más ventas</option>
              <option value="name">Nombre (A-Z)</option>
            </select>
          </label>
        </div>
      </div>

      {availableCategories.length > 1 && (
        <div
          className="stores-category-pills"
          role="group"
          aria-label="Filtrar por categoría de tienda"
        >
          {availableCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`discovery-chip${category === cat ? " is-selected" : ""}`}
              onClick={() => setCategory(cat)}
            >
              {cat === "Todos" ? "Todas" : categoryLabel(cat)}
            </button>
          ))}
        </div>
      )}

      {showAllRegions && stores.length > regionalStores.length && (
        <div className="regional-fallback-bar" role="status">
          <span>
            Mostrando tiendas de todos los países · Algunas no realizan envíos a{" "}
            <strong>{deliveryLabel}</strong>.
          </span>
          <button
            type="button"
            className="text-link"
            onClick={() => setShowAllRegions(false)}
          >
            Filtrar solo mi zona
          </button>
        </div>
      )}

      {!showAllRegions && stores.length > 0 && !regionalStores.length ? (
        <div className="empty-state regional-empty-state">
          <MapPin size={36} />
          <h3>Aún no hay tiendas con envío a {deliveryLabel}</h3>
          <p>
            Estamos expandiendo nuestra red en la región. Puedes explorar las
            tiendas activas en otros países o cambiar tu ubicación de entrega.
          </p>
          <button
            type="button"
            className="button primary"
            onClick={() => setShowAllRegions(true)}
          >
            Ver tiendas de otros países ({stores.length})
          </button>
        </div>
      ) : null}

      {!hasFilters && topRated.length > 0 && (
        <section className="stores-spotlight-section">
          <div className="section-title">
            <div>
              <span className="eyebrow muted">RECOMENDADAS POR COMPRADORES</span>
              <h2 className="stores-section-heading">
                <Award size={20} />
                Mejor puntuadas
              </h2>
            </div>
          </div>
          <div className="store-grid-rich">
            {topRated.map((s, i) => (
              <StoreCard
                key={`top-${s.id}`}
                store={s}
                index={i}
                badge="Top valorada"
              />
            ))}
          </div>
        </section>
      )}

      {!hasFilters && featured.length > 0 && (
        <section className="stores-spotlight-section">
          <div className="section-title">
            <div>
              <span className="eyebrow muted">LO MÁS ACTIVO EN VÉNDAME</span>
              <h2 className="stores-section-heading">
                <Flame size={20} />
                Más destacadas
              </h2>
            </div>
          </div>
          <div className="store-grid-rich">
            {featured.map((s, i) => (
              <StoreCard
                key={`feat-${s.id}`}
                store={s}
                index={i + 1}
                badge={
                  (s.storeDiscountPercent || 0) > 0
                    ? "Con descuento"
                    : s.verified
                      ? "Verificada"
                      : "Destacada"
                }
              />
            ))}
          </div>
        </section>
      )}

      {(showAllRegions || regionalStores.length > 0) && (
        <section className="stores-all-section">
          <div className="section-title">
            <div>
              <span className="eyebrow muted">DIRECTORIO COMPLETO</span>
              <h2>
                {hasFilters
                  ? `Resultados (${filtered.length})`
                  : `Todas las tiendas (${activeStores.length})`}
              </h2>
            </div>
            {hasFilters && (
              <button type="button" className="text-link" onClick={clearFilters}>
                Limpiar filtros
                <X size={15} />
              </button>
            )}
          </div>
          {filtered.length ? (
            <>
              <div className="store-grid-rich">
                {filtered.slice(0, visibleLimit).map((s, i) => (
                  <StoreCard key={s.id} store={s} index={i} />
                ))}
              </div>
              {hasMoreStores && (
                <div className="load-more" ref={sentinelRef}>
                  <button
                    type="button"
                    className="button outlined"
                    onClick={() =>
                      setVisibleLimit((n) =>
                        Math.min(n + STORES_CHUNK, filtered.length),
                      )
                    }
                  >
                    Cargar más tiendas ({filtered.length - visibleLimit}{" "}
                    restantes)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <Search size={34} />
              <h3>No encontramos tiendas con esos filtros</h3>
              <p>Prueba otra categoría, ciudad o término de búsqueda.</p>
              <button
                type="button"
                className="button primary"
                onClick={clearFilters}
              >
                Ver todas las tiendas
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
