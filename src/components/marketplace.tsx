"use client";
import { useEffect, useState } from "react";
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
  ChevronRight,
  Search,
  BadgeCheck,
  ShoppingBag,
} from "lucide-react";
import { categories, cities, categoryLabel, type Catalog } from "@/lib/types";
import { ProductCard } from "./product-card";
import { getSupabase } from "@/lib/supabase";
import { useShop } from "./providers";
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
  async function authHeaders() {
    const session = await getSupabase()?.auth.getSession();
    return session?.data.session
      ? { Authorization: `Bearer ${session.data.session.access_token}` }
      : undefined;
  }
  const [category, setCategory] = useState(params.get("category") || "Todos");
  const [city, setCity] = useState("Todas las ciudades");
  const [condition, setCondition] = useState(
    params.get("condition") || "Todos",
  );
  const [sort, setSort] = useState("recent");
  const [price, setPrice] = useState("");
  const [filters, setFilters] = useState(params.get("filters") === "1");
  const [limit, setLimit] = useState(12);
  const query = params.get("q") || "";
  const [live, setLive] = useState(catalog);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setCategory(params.get("category") || "Todos");
    setCondition(params.get("condition") || "Todos");
    setLimit(12);
    if (params.get("filters") === "1") setFilters(true);
  }, [params]);
  function queryString(offset = 0) {
    return new URLSearchParams({
      category,
      city,
      condition,
      sort,
      q: query,
      max: price,
      offset: String(offset),
    }).toString();
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLimit(12);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/catalog?${new URLSearchParams({ category, city, condition, sort, q: query, max: price }).toString()}`,
          { signal: controller.signal, headers: await authHeaders() },
        );
        const result = await response.json();
        if (!controller.signal.aborted) setLive(result);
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
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [category, city, condition, price, query, sort, retry, user?.id]);
  const products = live.products;
  const hasFilters =
    !!query ||
    category !== "Todos" ||
    city !== cities[0] ||
    condition !== "Todos" ||
    !!price;
  async function loadMore() {
    if (limit < products.length) {
      setLimit(Math.min(limit + 12, products.length));
      return;
    }
    setLoading(true);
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
      setLimit(limit + 12);
    } catch {
      setLive((current) => ({
        ...current,
        error: "No se pudieron cargar más productos. Vuelve a intentarlo.",
      }));
    } finally {
      setLoading(false);
    }
  }
  const stores = [
    ...(catalog.stores || [
      ...new Map(catalog.products.map((p) => [p.store.id, p.store])).values(),
    ]),
  ].slice(0, 4);
  function reset() {
    setCategory("Todos");
    setCity("Todas las ciudades");
    setCondition("Todos");
    setPrice("");
  }
  return (
    <>
      <div className="container">
        {!explore && (
          <section className="hero">
            <div className="hero-copy">
              <span className="eyebrow">
                <span className="tiny-star">✦</span> UN MUNDO DE HALLAZGOS,
                CERCA DE TI
              </span>
              <h1>
                Eso que buscas.
                <br />
                <span>Más cerca de ti.</span>
              </h1>
              <p>
                Descubre cosas que te encantan y conecta con
                <br className="desktop-break" /> quienes las venden. Todo, en un
                mismo lugar.
              </p>
              <div className="hero-buttons">
                <Link className="button primary" href="/explorar">
                  Encuentra tu próximo favorito
                </Link>
                <Link className="hero-secondary" href="/vender">
                  Yo quiero vender
                </Link>
              </div>
              <div className="hero-footnote">
                <Store size={20} />
                <span>Personas, tiendas y cosas con historia.</span>
              </div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <span className="hero-spark spark-one">✦</span>
              <span className="hero-spark spark-two">✳</span>
              <div className="floating-note">
                <span>✦</span> Tu próximo gran hallazgo
              </div>
              <div className="hero-photo hero-photo-one hero-brand-card">
                <ShoppingBag size={85} strokeWidth={1.2} />
                <strong>Encuentra.</strong>
                <p>Descubre tiendas y emprendimientos.</p>
              </div>
              <div className="hero-photo hero-photo-two hero-brand-card">
                <MessageCircle size={72} strokeWidth={1.2} />
                <strong>Conversa.</strong>
                <p>Acuerda tu compra directamente.</p>
              </div>
              <span className="local-sticker">
                <MapPin size={16} />
                Conecta con tiendas
              </span>
            </div>
          </section>
        )}
        {!explore && (
          <div className="benefits">
            <div>
              <span className="benefit-icon">
                <MapPin />
              </span>
              <p>
                <strong>Descubre cerca de ti</strong>
                <span>Encuentra tiendas y productos cerca de ti</span>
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
                <span>Tiendas y emprendimientos que crecen</span>
              </p>
            </div>
          </div>
        )}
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
            <Link href="/explorar" className="text-link">
              Todas las categorías
              <ChevronRight size={17} />
            </Link>
          </div>
          <div className="category-list">
            {categories.map((cat, i) => {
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
        </section>
        <section className="catalog-section" id="catalogo">
          <div className="section-title">
            <div>
              <span className="eyebrow muted">
                COSAS QUE VALEN EL ENCUENTRO
              </span>
              <h2>
                {query
                  ? `Resultados para “${query}”`
                  : category === "Todos"
                    ? "Encuentra algo muy tú"
                    : categoryLabel(category)}
              </h2>
              <p className="section-description">
                {explore
                  ? `${live.total ?? products.length} productos para descubrir`
                  : "Una selección para inspirarte. El siguiente hallazgo puede ser tuyo."}
              </p>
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
            <div className="catalog-tabs">
              <button
                onClick={reset}
                aria-pressed={condition === "Todos"}
                className={condition === "Todos" ? "active" : ""}
              >
                Para descubrir
              </button>
              <button
                onClick={() => setCondition("Nuevo")}
                aria-pressed={condition === "Nuevo"}
                className={condition === "Nuevo" ? "active" : ""}
              >
                Nuevos
              </button>
              <button
                onClick={() => setCondition("Como nuevo")}
                aria-pressed={condition === "Como nuevo"}
                className={condition === "Como nuevo" ? "active" : ""}
              >
                Como nuevos
              </button>
            </div>
            <label className="sort-label">
              Ordenar por:{" "}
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
                Precio máximo (Bs)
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
          {live.error && !products.length ? (
            <div className="empty-state" data-empty-kind="catalog">
              <h3>No pudimos cargar las publicaciones</h3>
              <p>Vuelve a intentarlo para consultar el catálogo.</p>
            </div>
          ) : loading && !products.length ? (
            <p className="loading" role="status">
              Buscando publicaciones…
            </p>
          ) : products.length ? (
            <div className="product-grid">
              {products.slice(0, limit).map((p) => (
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
                  ? "Las publicaciones aparecerán cuando las tiendas las publiquen y sean aprobadas."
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
          {(live.total ?? products.length) > limit ? (
            <div className="load-more">
              <button
                className="button outlined"
                disabled={loading}
                onClick={() => void loadMore()}
              >
                {loading ? "Cargando…" : "Descubrir más productos"}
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
            <section className="local-banner">
              <div className="local-banner-icon">
                <Palette size={44} strokeWidth={1.4} />
                <span>✦</span>
              </div>
              <div>
                <span className="eyebrow">HECHO AQUÍ. HECHO CON HISTORIA.</span>
                <h2>Diseño local que se lleva contigo.</h2>
                <p>
                  Descubre piezas únicas y a las personas detrás de cada
                  creación.
                </p>
              </div>
              <Link
                className="button white"
                href="/explorar?category=Artesan%C3%ADa+y+Hecho+en+Bolivia"
              >
                Descubre lo local
              </Link>
            </section>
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
                <div className="store-grid">
                  {stores.map((s, i) => (
                    <Link
                      href={`/tienda/${s.id}`}
                      key={s.id}
                      className="store-card"
                    >
                      <span className={`store-avatar avatar-${i}`}>
                        {s.logo ? (
                          <img src={s.logo} alt="" />
                        ) : (
                          <Store size={28} />
                        )}
                      </span>
                      <div>
                        <h3>
                          {s.name}
                          {s.verified && <BadgeCheck size={16} />}
                        </h3>
                        <p>
                          <MapPin size={12} />
                          {s.city}
                        </p>
                        <small>
                          {s.reviews
                            ? `${s.rating.toFixed(1)} · ${s.reviews} calificaciones`
                            : "Conoce su catálogo"}
                        </small>
                      </div>
                      <ChevronRight size={18} />
                    </Link>
                  ))}
                </div>
              </section>
            )}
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
