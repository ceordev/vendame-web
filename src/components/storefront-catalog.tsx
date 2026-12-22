"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import type { Product } from "@/lib/types";
import { getFreshAccessToken } from "@/lib/supabase";
import { ProductCard } from "./product-card";
import { useShop } from "./providers";

const PREVIEW_CHUNK = 24;
const STOREFRONT_CACHE_TTL_MS = 60_000;
const storefrontClientCache = new Map<
  string,
  { products: Product[]; total: number; expiresAt: number }
>();

function readStorefrontCache(key: string) {
  const entry = storefrontClientCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    storefrontClientCache.delete(key);
    return null;
  }
  return entry;
}

function writeStorefrontCache(
  key: string,
  products: Product[],
  total: number,
) {
  if (storefrontClientCache.size >= 40) {
    const oldest = storefrontClientCache.keys().next().value;
    if (oldest) storefrontClientCache.delete(oldest);
  }
  storefrontClientCache.set(key, {
    products,
    total,
    expiresAt: Date.now() + STOREFRONT_CACHE_TTL_MS,
  });
}

export function StorefrontCatalog({
  storeId,
  storeName,
  initialProducts,
  initialTotal,
  initialError,
  preview = false,
}: {
  storeId: string;
  storeName: string;
  initialProducts: Product[];
  initialTotal: number;
  initialError?: string;
  preview?: boolean;
}) {
  const { user } = useShop();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [total, setTotal] = useState(initialTotal);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [category, setCategory] = useState("Todos");
  const [condition, setCondition] = useState("Todos");
  const [sort, setSort] = useState("recent");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(initialError || "");
  const [previewLimit, setPreviewLimit] = useState(PREVIEW_CHUNK);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const hasInteracted = useRef(false);

  const categories = useMemo(() => {
    const unique = new Set<string>();
    for (const p of initialProducts) {
      if (p.category) unique.add(p.category);
    }
    for (const p of products) {
      if (p.category) unique.add(p.category);
    }
    return [...unique].sort((a, b) => a.localeCompare(b, "es"));
  }, [initialProducts, products]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchLive = useCallback(
    async (offset: number, append: boolean, signal?: AbortSignal) => {
      const params = new URLSearchParams({
        store: storeId,
        offset: String(offset),
      });
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (category !== "Todos") params.set("category", category);
      if (condition !== "Todos") params.set("condition", condition);
      if (sort !== "recent") params.set("sort", sort);

      const queryStr = params.toString();
      const cacheKey = `${user?.id || "anon"}:${queryStr}`;
      if (!append) {
        const cached = readStorefrontCache(cacheKey);
        if (cached) {
          setProducts(cached.products);
          setTotal(cached.total);
          setError("");
          setLoading(false);
          return;
        }
      }

      const id = ++requestId.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const headers: Record<string, string> = {};
        const token = await getFreshAccessToken();
        if (token) headers.Authorization = `Bearer ${token}`;

        const response = await fetch(`/api/catalog?${queryStr}`, {
          headers,
          signal,
        });
        const payload = (await response.json()) as {
          products?: Product[];
          total?: number;
          error?: string;
        };
        if (id !== requestId.current || signal?.aborted) return;
        if (!response.ok || payload.error) {
          throw new Error(payload.error || "No se pudo consultar el catálogo.");
        }
        const nextRows = payload.products || [];
        const nextTotal = Number(payload.total ?? nextRows.length);
        if (!append) {
          writeStorefrontCache(cacheKey, nextRows, nextTotal);
        }
        setProducts((current) =>
          append
            ? [
                ...current,
                ...nextRows.filter(
                  (row) => !current.some((item) => item.id === row.id),
                ),
              ]
            : nextRows,
        );
        setTotal(nextTotal);
      } catch {
        if (id === requestId.current && !signal?.aborted) {
          setError("No se pudieron cargar más productos. Intenta nuevamente.");
        }
      } finally {
        if (id === requestId.current && !signal?.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [storeId, debouncedQuery, category, condition, sort, user?.id],
  );

  useEffect(() => {
    if (preview) return;
    if (!hasInteracted.current) {
      if (
        !debouncedQuery &&
        category === "Todos" &&
        condition === "Todos" &&
        sort === "recent"
      ) {
        return;
      }
      hasInteracted.current = true;
    }
    const controller = new AbortController();
    void fetchLive(0, false, controller.signal);
    return () => controller.abort();
  }, [preview, debouncedQuery, category, condition, sort, fetchLive]);

  const previewFiltered = useMemo(() => {
    if (!preview) return [];
    const term = query.trim().toLowerCase();
    const list = initialProducts.filter((p) => {
      if (
        term &&
        !p.title.toLowerCase().includes(term) &&
        !p.category.toLowerCase().includes(term)
      ) {
        return false;
      }
      if (category !== "Todos" && p.category !== category) return false;
      if (condition !== "Todos" && p.condition !== condition) return false;
      return true;
    });
    if (sort === "low") return [...list].sort((a, b) => a.price - b.price);
    if (sort === "high") return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [preview, initialProducts, query, category, condition, sort]);

  useEffect(() => {
    if (preview) setPreviewLimit(PREVIEW_CHUNK);
  }, [preview, query, category, condition, sort]);

  const visibleProducts = preview
    ? previewFiltered.slice(0, previewLimit)
    : products;
  const visibleTotal = preview ? previewFiltered.length : total;
  const hasMore = preview
    ? previewLimit < previewFiltered.length
    : products.length < total;

  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (preview) {
          setPreviewLimit((n) => n + PREVIEW_CHUNK);
        } else {
          void fetchLive(products.length, true);
        }
      },
      { rootMargin: "260px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, preview, fetchLive, products.length]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    category !== "Todos" ||
    condition !== "Todos" ||
    sort !== "recent";

  function clearFilters() {
    hasInteracted.current = true;
    setQuery("");
    setDebouncedQuery("");
    setCategory("Todos");
    setCondition("Todos");
    setSort("recent");
  }

  return (
    <section className="storefront-catalog" aria-label="Catálogo de la tienda">
      {(initialProducts.length > 0 || hasActiveFilters) && (() => {
        const activeFilterCount = [
          category !== "Todos",
          condition !== "Todos",
          sort !== "recent",
        ].filter(Boolean).length;
        return (
        <div
          className="storefront-filter-bar"
          role="search"
          aria-label={`Filtrar productos de ${storeName}`}
        >
          <div className="storefront-filter-top">
            <label className="storefront-search-input">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                placeholder={`Buscar en ${storeName}…`}
                aria-label={`Buscar productos en ${storeName}`}
                value={query}
                onChange={(e) => {
                  hasInteracted.current = true;
                  setQuery(e.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className={`button filter-button storefront-filter-toggle${filtersOpen || activeFilterCount > 0 ? " filter-active" : ""}`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              Filtros
              {activeFilterCount > 0 && <b>{activeFilterCount}</b>}
            </button>
          </div>
          {filtersOpen && (
            <div className="storefront-filter-selects">
              {categories.length > 1 && (
                <select
                  aria-label="Filtrar por categoría"
                  value={category}
                  onChange={(e) => {
                    hasInteracted.current = true;
                    setCategory(e.target.value);
                  }}
                >
                  <option value="Todos">Todas las categorías</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Filtrar por condición"
                value={condition}
                onChange={(e) => {
                  hasInteracted.current = true;
                  setCondition(e.target.value);
                }}
              >
                <option value="Todos">Cualquier condición</option>
                <option value="Nuevo">Nuevo</option>
                <option value="Como nuevo">Como nuevo</option>
                <option value="Usado">Usado</option>
              </select>
              <select
                aria-label="Ordenar productos"
                value={sort}
                onChange={(e) => {
                  hasInteracted.current = true;
                  setSort(e.target.value);
                }}
              >
                <option value="recent">Más recientes</option>
                <option value="low">Menor precio</option>
                <option value="high">Mayor precio</option>
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="storefront-clear-filters"
                  onClick={clearFilters}
                >
                  <X size={14} aria-hidden="true" /> Limpiar
                </button>
              )}
            </div>
          )}
        </div>
        );
      })()}

      {error && (
        <p className="form-status form-error" role="alert">
          {error}{" "}
          {!preview && (
            <button
              type="button"
              className="text-link"
              onClick={() => void fetchLive(0, false)}
            >
              Reintentar
            </button>
          )}
        </p>
      )}

      {loading ? (
        <p role="status" className="loading">
          Filtrando productos…
        </p>
      ) : visibleProducts.length ? (
        <>
          <div className="product-grid">
            {visibleProducts.map((product) =>
              preview ? (
                <div className="seller-preview-card-wrap" key={product.id}>
                  <ProductCard product={product} />
                  {(!product.visible || product.moderation !== "approved") && (
                    <span className="seller-preview-mod-badge">
                      {!product.visible
                        ? "Oculto"
                        : product.moderation === "rejected"
                          ? "Rechazado"
                          : "En revisión · Solo vista previa"}
                    </span>
                  )}
                </div>
              ) : (
                <ProductCard product={product} key={product.id} />
              ),
            )}
          </div>
          {hasMore && (
            <div className="storefront-load-more" ref={sentinelRef}>
              <button
                type="button"
                className="button outlined"
                disabled={loadingMore}
                onClick={() =>
                  preview
                    ? setPreviewLimit((n) => n + PREVIEW_CHUNK)
                    : void fetchLive(products.length, true)
                }
              >
                {loadingMore
                  ? "Cargando más productos…"
                  : `Cargar más productos (${visibleTotal - visibleProducts.length} restantes)`}
              </button>
            </div>
          )}
        </>
      ) : hasActiveFilters ? (
        <div className="empty-state">
          <SlidersHorizontal size={32} aria-hidden="true" />
          <h2>No encontramos coincidencias</h2>
          <p>Prueba cambiando la búsqueda o quitando alguno de los filtros.</p>
          <button
            type="button"
            className="button outlined"
            onClick={clearFilters}
          >
            Limpiar filtros
          </button>
        </div>
      ) : !error ? (
        <div className="empty-state">
          <h2>
            {preview
              ? "Tu tienda ya tiene un lugar, ahora añade tus productos"
              : "Esta tienda aún no tiene productos publicados"}
          </h2>
          <p>
            {preview
              ? "Cada producto que publiques aparecerá de inmediato en tu catálogo público."
              : "Vuelve pronto para conocer sus novedades."}
          </p>
        </div>
      ) : null}
    </section>
  );
}
