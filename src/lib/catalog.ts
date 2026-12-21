import { createServerSupabaseClient } from "./supabase-server";
import { SupabaseConfigurationError } from "./env";
import { unstable_cache } from "next/cache";
import type {
  Catalog,
  Product,
  ProductReviewItem,
  Store,
  StorePickupPoint,
} from "./types";
import {
  mapProduct,
  mapStore,
  productSelect,
  storeSelect,
} from "./product-mapper";
export const publicDatabase = createServerSupabaseClient;
export async function enrichStores(stores: Record<string, unknown>[]) {
  const ids = [...new Set(stores.map((s) => s.id).filter(Boolean))];
  if (!ids.length) return;
  const db = publicDatabase();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data } = await db
      .rpc("get_public_store_identities", {
        p_store_ids: ids.slice(offset, offset + 100),
      })
      .abortSignal(AbortSignal.timeout(8000));
    for (const store of stores) {
      const identity = data?.find(
        (row: { store_id: unknown }) => row.store_id === store.id,
      );
      if (identity) {
        if (identity.public_display_name)
          store.public_display_name = identity.public_display_name;
        if (identity.legal_byline) store.legal_byline = identity.legal_byline;
      }
    }
  }
}
export type CatalogFilters = {
  category?: string;
  city?: string;
  condition?: string;
  q?: string;
  max?: number;
  sort?: string;
  offset?: number;
  storeId?: string;
};
export async function queryCatalog(
  filters: CatalogFilters = {},
  token?: string,
): Promise<Catalog> {
  try {
    const db = publicDatabase(token);
    let query = db
      .from("products")
      .select(
        productSelect.replace(
          "!products_store_id_fkey(",
          "!products_store_id_fkey!inner(",
        ),
        { count: "exact" },
      )
      .eq("is_visible", true)
      .eq("moderation_status", "approved");
    if (filters.category && filters.category !== "Todos")
      query = query.eq("category", filters.category);
    if (filters.city && filters.city !== "Todas las ciudades")
      query = query.eq("stores.city", filters.city);
    if (filters.condition && filters.condition !== "Todos")
      query = query.eq(
        "condition",
        (
          {
            Nuevo: "new",
            Usado: "used",
            "Como nuevo": "refurbished",
          } as Record<string, string>
        )[filters.condition] || filters.condition,
      );
    if (filters.q) {
      const safe = filters.q.replace(/[%_,(){}"]/g, "").slice(0, 120).trim();
      if (safe) {
        const tagToken = safe.toLowerCase();
        query = query.or(
          `title.ilike.%${safe}%,description.ilike.%${safe}%,category.ilike.%${safe}%,tags.cs.{${tagToken}}`,
        );
      }
    }
    if (filters.max !== undefined && Number.isFinite(filters.max))
      query = query.lte("price", Math.max(0, filters.max));
    if (filters.storeId) query = query.eq("store_id", filters.storeId);
    query =
      filters.sort === "low" || filters.sort === "high"
        ? query
            .order("price", { ascending: filters.sort === "low" })
            .order("id")
        : query.order("created_at", { ascending: false }).order("id");
    const offset = Math.max(0, filters.offset || 0);
    const { data, error, count } = await query
      .range(offset, offset + 39)
      .abortSignal(AbortSignal.timeout(12000));
    if (error) throw error;
    const records = (data || []) as unknown as Record<string, unknown>[];
    await enrichStores(
      records
        .map((row) => row.stores as Record<string, unknown>)
        .filter(Boolean),
    );
    return {
      products: (data || []).map((row) =>
        mapProduct(row as unknown as Record<string, unknown>),
      ),
      total: count || 0,
      mode: "live",
    };
  } catch (error) {
    const errorCode =
      error instanceof SupabaseConfigurationError
        ? error.code
        : "CATALOG_QUERY_FAILED";
    // Log categories only: never provider messages, keys, tokens, URLs or user filters.
    const upstreamCode =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string" &&
      /^(PGRST\d{3}|[A-Z0-9]{5})$/.test(error.code)
        ? error.code
        : undefined;
    console.error("catalog_request_failed", {
      code: errorCode,
      ...(upstreamCode ? { upstreamCode } : {}),
    });
    return {
      products: [],
      total: 0,
      mode: "live",
      error:
        "No se pudo cargar el catálogo. Comprueba tu conexión y vuelve a intentarlo.",
      errorCode,
    };
  }
}
export async function queryStores(): Promise<Store[]> {
  const { data, error } = await publicDatabase()
    .from("stores")
    .select(storeSelect)
    .eq("status", "active")
    .order("name")
    .limit(1000)
    .abortSignal(AbortSignal.timeout(12000));
  if (error) throw error;
  await enrichStores(data || []);
  return (data || []).map(mapStore);
}
export const getCatalog = unstable_cache(
  async (): Promise<Catalog> => {
    const catalog = await queryCatalog();
    try {
      return { ...catalog, stores: await queryStores() };
    } catch {
      return catalog;
    }
  },
  ["vendame-live-catalog-v2"],
  { revalidate: 30 },
);
export async function getProduct(id: string): Promise<Product | null> {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null;
  const { data, error } = await publicDatabase()
    .from("products")
    .select(productSelect)
    .eq("id", id)
    .eq("is_visible", true)
    .eq("moderation_status", "approved")
    .abortSignal(AbortSignal.timeout(12000))
    .maybeSingle();
  if (error) throw error;
  if (!data?.stores) return null;
  await enrichStores([data.stores as unknown as Record<string, unknown>]);
  return mapProduct(data as unknown as Record<string, unknown>);
}
export async function getProductReviews(
  productId: string,
): Promise<ProductReviewItem[]> {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(productId)) return [];
  try {
    const { data, error } = await publicDatabase()
      .rpc("get_product_reviews_public", {
        p_product_id: productId,
        p_limit: 20,
      })
      .abortSignal(AbortSignal.timeout(8000));
    if (error || !Array.isArray(data)) return [];
    return data.map((row: Record<string, unknown>) => ({
      id: String(row.id),
      rating: Number(row.rating || 0),
      comment: String(row.comment || "").trim(),
      createdAt: String(row.created_at || ""),
      sellerReply: row.seller_reply ? String(row.seller_reply).trim() : undefined,
      sellerRepliedAt: row.seller_replied_at
        ? String(row.seller_replied_at)
        : undefined,
      reviewerFirstName: row.reviewer_first_name
        ? String(row.reviewer_first_name).trim()
        : undefined,
      reviewerAvatarUrl: row.reviewer_avatar_url
        ? String(row.reviewer_avatar_url).trim()
        : undefined,
    }));
  } catch {
    return [];
  }
}
export async function getStore(id: string): Promise<Store | null> {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null;
  const { data, error } = await publicDatabase()
    .from("stores")
    .select(storeSelect)
    .eq("id", id)
    .eq("status", "active")
    .abortSignal(AbortSignal.timeout(12000))
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  await enrichStores([data]);
  return mapStore(data);
}
export async function getStorefrontAvailability(
  id: string,
): Promise<{ status: "pending" | "active"; name: string } | null> {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null;
  const { data, error } = await publicDatabase()
    .rpc("get_storefront_availability", { p_store_id: id })
    .abortSignal(AbortSignal.timeout(10000));
  if (error) throw error;
  return data &&
    ["pending", "active"].includes(data.status) &&
    typeof data.name === "string"
    ? { status: data.status, name: data.name }
    : null;
}
export async function getStorePickupPoints(
  storeId: string,
): Promise<StorePickupPoint[]> {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(storeId)) return [];
  try {
    const { data, error } = await publicDatabase()
      .from("store_pickup_points")
      .select("id,name,city,address,latitude,longitude,instructions")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("created_at")
      .abortSignal(AbortSignal.timeout(8000));
    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({
      id: String(row.id),
      name: String(row.name || ""),
      city: String(row.city || ""),
      address: String(row.address || ""),
      latitude: Number.isFinite(Number(row.latitude))
        ? Number(row.latitude)
        : undefined,
      longitude: Number.isFinite(Number(row.longitude))
        ? Number(row.longitude)
        : undefined,
      instructions: String(row.instructions || "").trim() || undefined,
    }));
  } catch {
    return [];
  }
}
