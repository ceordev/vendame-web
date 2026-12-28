"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  Headphones,
  Smartphone,
  Laptop,
  Shirt,
  Armchair,
  Car,
  Palette,
  LayoutGrid,
  SlidersHorizontal,
  X,
  MapPin,
  MessageCircle,
  Store,
  ChevronLeft,
  ChevronRight,
  Search,
  Compass,
} from "lucide-react";
import { categories, cities, categoryLabel, type Catalog } from "@/lib/types";
import { HomeCarousel } from "./home-carousel";
import { ProductCard } from "./product-card";
import { StoreCard } from "./store-card";
import { useDeliveryLocation } from "./delivery-location";
import {
  countryNameByCode,
  evaluateShippingCoverage,
} from "@/lib/shipping-coverage";
import { getFreshAccessToken } from "@/lib/supabase";
import { useShop } from "./providers";

const PAGE_STEP = 12;
const CATALOG_CACHE_TTL_MS = 60_000;
const CATALOG_CACHE_MAX = 30;
const catalogClientCache = new Map<
  string,
  { data: Catalog; expiresAt: number }
>();

function readCatalogCache(key: string): Catalog | null {
  const entry = catalogClientCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    catalogClientCache.delete(key);
    return null;
  }
  return entry.data;
}

function writeCatalogCache(key: string, data: Catalog) {
  if (data.error) return;
  if (catalogClientCache.size >= CATALOG_CACHE_MAX) {
    const oldest = catalogClientCache.keys().next().value;
    if (oldest) catalogClientCache.delete(oldest);
  }
  catalogClientCache.set(key, {
    data,
    expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
  });
}
const icons = [
  LayoutGrid,
  Headphones,
  Smartphone,
  Laptop,
  Shirt,
  Armchair,
  Car,
  Palette,
];
const shortNames = [
  "Para ti",
  "Tecnología",
  "Celulares",
  "Laptops y PC",
  "Moda y calzado",
  "Hogar y muebles",
  "Vehículos",
  "Artesanía y diseño",
];
const quickDiscovery: Array<{
  label: string;
  category?: string;
  condition?: string;
}> = [
  { label: "Laptops y PC", category: "Laptops y PC" },
  { label: "Celulares", category: "Celulares" },
  { label: "Moda y calzado", category: "Moda y Calzado" },
  { label: "Hogar", category: "Hogar y Muebles" },
  { label: "Solo nuevos", condition: "Nuevo" },
  { label: "Artesanía", category: "Artesanía y Hecho en Bolivia" },
];
export function Marketplace(props: { catalog: Catalog; explore?: boolean }) {
  return (
    <Suspense
      fallback={
        <div className="container loading">
          Preparando tus próximos favoritos…
        </div>
      }
    >
      <CatalogView {...props} />
    </Suspense>
  );
}
function CatalogView({
  catalog,
  explore = false,
}: {
  catalog: Catalog;
  explore?: boolean;
}) {
  const params = useSearchParams();
  const { user } = useShop();
  const { location: delivery, setDeliveryLocation } = useDeliveryLocation();
  async function authHeaders() {
    const token = await getFreshAccessToken();
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }
  const [category, setCategory] = useState(params.get("category") || "Todos");
  const [city, setCity] = useState("Todas las ciudades");
  useEffect(() => {
    if (delivery.countryCode === "BO" && cities.includes(delivery.city)) {
      setCity(delivery.city);
    } else {
      setCity("Todas las ciudades");
    }
  }, [delivery.countryCode, delivery.city]);
  const [condition, setCondition] = useState(
    params.get("condition") || "Todos",
  );
  const [sort, setSort] = useState("recent");
  const [price, setPrice] = useState("");
  const [filters, setFilters] = useState(params.get("filters") === "1");
  const [limit, setLimit] = useState(PAGE_STEP);
  const [showAllRegions, setShowAllRegions] = useState(false);
  useEffect(() => {
    setShowAllRegions(false);
  }, [delivery.countryCode, delivery.city]);
  const query = params.get("q") || "";
  const [live, setLive] = useState(catalog);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const categoryListRef = useRef<HTMLDivElement>(null);
  const [catScroll, setCatScroll] = useState({
    overflowing: false,
    left: false,
    right: false,
  });
  const defaultQueryKey =
    "category=Todos&city=Todas+las+ciudades&condition=Todos&sort=recent&q=&max=";

  useEffect(() => {
    if (!catalog.error) {
      writeCatalogCache(`anon:${defaultQueryKey}`, catalog);
    }
  }, [catalog]);

  useEffect(() => {
    setCategory(params.get("category") || "Todos");
    setCondition(params.get("condition") || "Todos");
    setLimit(PAGE_STEP);
    if (params.get("filters") === "1") setFilters(true);
  }, [params]);

  const queryString = useCallback(
    (offset = 0) =>
      new URLSearchParams({
        category,
        city,
        condition,
        sort,
        q: query,
        max: price,
        offset: String(offset),
      }).toString(),
    [category, city, condition, sort, query, price],
  );

  useEffect(() => {
    const baseQuery = new URLSearchParams({
      category,
      city,
      condition,
      sort,
      q: query,
      max: price,
    }).toString();
    const isDefaultSsrQuery = baseQuery === defaultQueryKey;
    const cacheKey = `${user?.id || "anon"}:${baseQuery}`;

    setLimit(PAGE_STEP);

    if (retry === 0) {
      if (isDefaultSsrQuery && !user?.id && !catalog.error) {
        setLive(catalog);
        setLoading(false);
        return;
      }
      const cached = readCatalogCache(cacheKey);
      if (cached) {
        setLive(cached);
        setLoading(false);
        return;
      }
    }

    const controller = new AbortController();
    setLoading(true);
    const delay = query || price ? 250 : 0;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/catalog?${baseQuery}`, {
          signal: controller.signal,
          headers: await authHeaders(),
        });
        const result: Catalog = await response.json();
        if (!controller.signal.aborted) {
          setLive(result);
          if (response.ok && !result.error) {
            writeCatalogCache(cacheKey, result);
          }
        }
      } catch {
        if (!controller.signal.aborted)
          setLive({
            products: [],
            total: 0,
            mode: "live",
            error: "No se pudo cargar el catálogo. Intenta nuevamente.",
          });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [category, city, condition, price, query, sort, retry, user?.id, catalog]);

  const products = live.products;
  const regionalProducts = useMemo(
    () =>
      products.filter(
        (p) => evaluateShippingCoverage(p.store, delivery, p.shipping).covered,
      ),
    [products, delivery],
  );
  const visibleProducts = showAllRegions ? products : regionalProducts;
  const presentCategories = useMemo(() => {
    const baseList =
      catalog.products.length > 0 ? catalog.products : products;
    const scoped = showAllRegions
      ? baseList
      : baseList.filter(
          (p) => evaluateShippingCoverage(p.store, delivery, p.shipping).covered,
        );
    return new Set(scoped.map((p) => p.category).filter(Boolean));
  }, [catalog.products, products, showAllRegions, delivery]);
  const availableCategoryItems = useMemo(
    () =>
      categories
        .map((cat, index) => ({ cat, index }))
        .filter(
          ({ cat }) =>
            cat === "Todos" || cat === category || presentCategories.has(cat),
        ),
    [presentCategories, category],
  );
  const visibleQuickDiscovery = useMemo(
    () =>
      quickDiscovery.filter(
        (item) => !item.category || presentCategories.has(item.category),
      ),
    [presentCategories],
  );
  const updateCategoryScroll = useCallback(() => {
    const el = categoryListRef.current;
    if (!el) return;
    const overflowing = el.scrollWidth - el.clientWidth > 4;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setCatScroll((prev) =>
      prev.overflowing === overflowing &&
      prev.left === left &&
      prev.right === right
        ? prev
        : { overflowing, left, right },
    );
  }, []);
  useEffect(() => {
    const el = categoryListRef.current;
    if (!el) return;
    updateCategoryScroll();
    el.addEventListener("scroll", updateCategoryScroll, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateCategoryScroll);
      observer.observe(el);
    }
    window.addEventListener("resize", updateCategoryScroll);
    return () => {
      el.removeEventListener("scroll", updateCategoryScroll);
      observer?.disconnect();
      window.removeEventListener("resize", updateCategoryScroll);
    };
  }, [availableCategoryItems.length, updateCategoryScroll]);
  function scrollCategories(direction: -1 | 1) {
    const el = categoryListRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(220, Math.round(el.clientWidth * 0.65)),
      behavior: "smooth",
    });
  }
  const deliveryLabel =
    delivery.city && delivery.city !== "Todas las ciudades"
      ? `${delivery.city}, ${countryNameByCode(delivery.countryCode)}`
      : countryNameByCode(delivery.countryCode);
  const hasFilters =
    !!query ||
    category !== "Todos" ||
    city !== cities[0] ||
    condition !== "Todos" ||
    !!price;
  const hasMoreServer = (live.total ?? products.length) > products.length;
  const hasMoreLocal = visibleProducts.length > limit;
  const hasMore = hasMoreLocal || hasMoreServer;

  const loadMore = useCallback(async () => {
    if (loading || loadingMore) return;
    if (limit < visibleProducts.length) {
      setLimit((current) => Math.min(current + PAGE_STEP, visibleProducts.length));
      return;
    }
    if (!hasMoreServer) return;
    setLoadingMore(true);
    try {
      const response = await fetch(
        `/api/catalog?${queryString(products.length)}`,
        { headers: await authHeaders() },
      );
      const result: Catalog = await response.json();
      if (!response.ok || result.error) throw new Error();
      setLive((current) => ({
        ...result,
        products: [
          ...current.products,
          ...result.products.filter(
            (p) => !current.products.some((existing) => existing.id === p.id),
          ),
        ],
      }));
      setLimit((current) => current + PAGE_STEP);
    } catch {
      setLive((current) => ({
        ...current,
        error: "No se pudieron cargar más productos. Vuelve a intentarlo.",
      }));
    } finally {
      setLoadingMore(false);
    }
  }, [
    loading,
    loadingMore,
    limit,
    visibleProducts.length,
    hasMoreServer,
    products.length,
    queryString,
  ]);

  useEffect(() => {
    if (!hasMore || loading || loadingMore || live.error) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, live.error, loadMore]);

  const allStores = useMemo(
    () => [
      ...(catalog.stores || [
        ...new Map(catalog.products.map((p) => [p.store.id, p.store])).values(),
      ]),
    ],
    [catalog.stores, catalog.products],
  );
  const regionalStores = useMemo(
    () => allStores.filter((s) => evaluateShippingCoverage(s, delivery).covered),
    [allStores, delivery],
  );
  const stores = useMemo(
    () => (showAllRegions ? allStores : regionalStores).slice(0, 4),
    [showAllRegions, allStores, regionalStores],
  );
  function reset() {
    setCategory("Todos");
    setCity("Todas las ciudades");
    setCondition("Todos");
    setPrice("");
  }
  return (
    <>
      <div className="container">
        {!explore && <HomeCarousel />}
        {availableCategoryItems.length > 1 && (
          <section className="categories-section">
            <div className="section-title">
              <div>
                <span className="eyebrow muted">ENCUENTRA TU MUNDO</span>
                <h2>
                  {explore
                    ? "Explora el marketplace"
                    : "¿Qué te gustaría descubrir?"}
                </h2>
              </div>
            </div>
            <div className="category-carousel-wrap">
              {catScroll.left && (
                <button
                  type="button"
                  className="category-carousel-arrow is-left"
                  aria-label="Ver categorías anteriores"
                  onClick={() => scrollCategories(-1)}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
              )}
              <div
                ref={categoryListRef}
                className={`category-list${catScroll.overflowing ? " is-carousel" : ""}`}
              >
                {availableCategoryItems.map(({ cat, index: i }) => {
                  const Icon = icons[i];
                  return (
                    <button
                      key={cat}
                      className={`category ${category === cat ? "selected" : ""}`}
                      onClick={() => {
                        setCategory(cat);
                        setLimit(12);
                      }}
                      aria-pressed={category === cat}
                    >
                      <span className={`category-icon category-color-${i}`}>
                        <Icon size={27} strokeWidth={1.6} />
                      </span>
                      <span>{shortNames[i]}</span>
                    </button>
                  );
                })}
              </div>
              {catScroll.right && (
                <button
                  type="button"
                  className="category-carousel-arrow is-right"
                  aria-label="Ver más categorías"
                  onClick={() => scrollCategories(1)}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              )}
            </div>
          </section>
        )}
        <section className="catalog-section" id="catalogo">
          <div className="section-title catalog-compact-title">
            <div>
              <h2>
                {query
                  ? `Resultados para “${query}”`
                  : category === "Todos"
                    ? "Encuentra algo muy tú"
                    : categoryLabel(category)}
              </h2>
              {explore && (
                <p className="section-description">
                  {live.total ?? products.length} productos para descubrir
                </p>
              )}
            </div>
            <button
              className={`button filter-button ${filters ? "filter-active" : ""}`}
              onClick={() => setFilters(!filters)}
              aria-expanded={filters}
            >
              <SlidersHorizontal size={16} />
              Filtros
              {[city !== cities[0], condition !== "Todos", !!price].filter(
                Boolean,
              ).length > 0 && (
                <b>
                  {
                    [city !== cities[0], condition !== "Todos", !!price].filter(
                      Boolean,
                    ).length
                  }
                </b>
              )}
            </button>
          </div>
          <div className="catalog-toolbar">
            <div className="catalog-toolbar-controls">
              <label className="quick-city-select">
                <MapPin size={14} aria-hidden="true" />
                <select
                  aria-label="Filtrar por ciudad"
                  value={city}
                  onChange={(e) => {
                    const nextCity = e.target.value;
                    setCity(nextCity);
                    setDeliveryLocation({
                      countryCode: delivery.countryCode,
                      city: nextCity,
                    });
                  }}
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
                  aria-label="Ordenar productos"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="recent">Más recientes</option>
                  <option value="low">Menor precio</option>
                  <option value="high">Mayor precio</option>
                </select>
              </label>
            </div>
            {hasFilters && (
              <button type="button" className="text-link" onClick={reset}>
                Limpiar filtros
                <X size={14} />
              </button>
            )}
          </div>
          {!explore &&
            !query &&
            category === "Todos" &&
            condition === "Todos" &&
            visibleQuickDiscovery.length > 0 && (
              <div
                className="discovery-chips"
                aria-label="Accesos rápidos para explorar"
              >
                <span className="discovery-chips-label">
                  <Compass size={13} aria-hidden="true" />
                  Explora rápido:
                </span>
                {visibleQuickDiscovery.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="discovery-chip"
                    onClick={() => {
                      if (item.category) setCategory(item.category);
                      if (item.condition) setCondition(item.condition);
                      setLimit(12);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          {filters && (
            <div className="filter-panel">
              <label>
                Ciudad
                <select
                  aria-label="Ciudad"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                >
                  {cities.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Estado
                <select
                  aria-label="Estado"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                >
                  {["Todos", "Nuevo", "Como nuevo", "Usado"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Precio máximo
                <input
                  type="number"
                  min="0"
                  placeholder="Sin límite"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
              <button className="text-link" onClick={reset}>
                Limpiar filtros
                <X size={15} />
              </button>
            </div>
          )}
          {live.error && (
            <div role="alert" className="form-status form-error">
              {live.error}{" "}
              <button className="text-link" onClick={() => setRetry(retry + 1)}>
                Reintentar
              </button>
            </div>
          )}
          {showAllRegions && products.length > regionalProducts.length && (
            <div className="regional-fallback-bar" role="status">
              <span>
                Mostrando productos de todos los países · Algunos no realizan
                envíos a <strong>{deliveryLabel}</strong>.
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
          {live.error && !products.length ? (
            <div className="empty-state" data-empty-kind="catalog">
              <h3>No pudimos cargar las publicaciones</h3>
              <p>Vuelve a intentarlo para consultar el catálogo.</p>
            </div>
          ) : loading && !products.length ? (
            <div className="product-grid" role="status" aria-label="Cargando productos">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div className="product-skeleton-card" key={idx}>
                  <div className="skeleton-photo" />
                  <div className="skeleton-body">
                    <span className="skeleton-line w-45" />
                    <span className="skeleton-line w-90" />
                    <span className="skeleton-line w-65" />
                  </div>
                </div>
              ))}
            </div>
          ) : !showAllRegions && products.length > 0 && !regionalProducts.length ? (
            <div className="empty-state regional-empty-state">
              <MapPin size={36} />
              <h3>Aún no hay envíos disponibles a {deliveryLabel}</h3>
              <p>
                Estamos sumando nuevas tiendas en tu región. Puedes explorar los
                productos disponibles en otros países o cambiar tu ubicación de
                entrega.
              </p>
              <button
                type="button"
                className="button primary"
                onClick={() => setShowAllRegions(true)}
              >
                Ver productos de otros países ({products.length})
              </button>
            </div>
          ) : visibleProducts.length ? (
            <div className="product-grid">
              {visibleProducts.slice(0, limit).map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <div className="empty-state" data-empty-kind="catalog">
              <Search size={38} />
              <h3>
                {!query &&
                category === "Todos" &&
                city === cities[0] &&
                condition === "Todos" &&
                !price
                  ? "Todavía no hay publicaciones disponibles"
                  : "No encontramos productos con esos filtros"}
              </h3>
              <p>
                {!query && category === "Todos"
                  ? "Aún no hay productos disponibles aquí. Las tiendas publican libremente en su propio catálogo y en la tienda general destacamos los mejor puntuados."
                  : "Prueba otra ciudad, categoría o un precio diferente."}
              </p>
              {hasFilters ? (
                <button className="button primary" onClick={reset}>
                  Limpiar filtros
                </button>
              ) : (
                <Link href="/mi-tienda" className="button primary">
                  Crear mi tienda
                </Link>
              )}
              {query && (
                <Link href="/explorar" className="text-link">
                  Ver todos los productos
                </Link>
              )}
            </div>
          )}
          {hasMore ? (
            <div className="load-more" ref={sentinelRef}>
              <button
                className="button outlined"
                disabled={loading || loadingMore}
                onClick={() => void loadMore()}
              >
                {loading || loadingMore
                  ? "Cargando más productos…"
                  : "Descubrir más productos"}
              </button>
            </div>
          ) : (
            !explore &&
            products.length > 0 && (
              <div className="load-more">
                <Link className="button outlined" href="/explorar">
                  Explorar todos los productos
                </Link>
              </div>
            )
          )}
        </section>
        {!explore && (
          <>
            {stores.length > 0 && (
              <section className="stores-section">
                <div className="section-title">
                  <div>
                    <span className="eyebrow muted">
                      DETRÁS DE CADA HALLAZGO, UNA PERSONA
                    </span>
                    <h2>Tiendas para tener en tu radar</h2>
                  </div>
                  <Link href="/tiendas" className="text-link">
                    Conocer todas
                    <ChevronRight size={16} />
                  </Link>
                </div>
                <div className="store-grid-rich">
                  {stores.map((s, i) => (
                    <StoreCard key={s.id} store={s} index={i} />
                  ))}
                </div>
              </section>
            )}
            <div className="benefits benefits-trust">
              <div>
                <span className="benefit-icon">
                  <MapPin />
                </span>
                <p>
                  <strong>Descubre cerca de ti</strong>
                  <span>Encuentra tiendas y productos en tu ciudad</span>
                </p>
              </div>
              <div>
                <span className="benefit-icon">
                  <MessageCircle />
                </span>
                <p>
                  <strong>Habla con quien vende</strong>
                  <span>Pregunta, conversa y acuerda tu compra</span>
                </p>
              </div>
              <div>
                <span className="benefit-icon">
                  <Store />
                </span>
                <p>
                  <strong>Apoya lo nuestro</strong>
                  <span>Tiendas y emprendimientos que crecen contigo</span>
                </p>
              </div>
            </div>
            <section className="seller-banner">
              <div>
                <span className="eyebrow muted">
                  TU PRÓXIMO CLIENTE ESTÁ AQUÍ
                </span>
                <h2>Eso que vendes merece encontrarse.</h2>
                <p>
                  Dale un lugar a tu negocio y conecta con nuevos compradores.
                </p>
              </div>
              <Link href="/vender" className="button primary">
                <Store size={18} />
                Empieza a vender
              </Link>
            </section>
          </>
        )}
      </div>
    </>
  );
}
