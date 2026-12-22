import type { MetadataRoute } from "next";
import { publicDatabase } from "@/lib/catalog";
import { SITE_URL } from "@/lib/seo";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/explorar`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/tiendas`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/vender`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/pro`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/como-funciona`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/ayuda`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];

  try {
    const db = publicDatabase();
    const [storesRes, productsRes] = await Promise.all([
      db
        .from("stores")
        .select("id,updated_at")
        .eq("status", "active")
        .order("updated_at", { ascending: false })
        .limit(2000)
        .abortSignal(AbortSignal.timeout(10000)),
      db
        .from("products")
        .select("id,updated_at")
        .eq("is_visible", true)
        .eq("moderation_status", "approved")
        .order("updated_at", { ascending: false })
        .limit(5000)
        .abortSignal(AbortSignal.timeout(10000)),
    ]);

    const storeEntries: MetadataRoute.Sitemap = (storesRes.data || []).map(
      (row) => ({
        url: `${SITE_URL}/tienda/${row.id}`,
        lastModified: row.updated_at ? new Date(row.updated_at) : now,
        changeFrequency: "daily",
        priority: 0.75,
      }),
    );

    const productEntries: MetadataRoute.Sitemap = (productsRes.data || []).map(
      (row) => ({
        url: `${SITE_URL}/producto/${row.id}`,
        lastModified: row.updated_at ? new Date(row.updated_at) : now,
        changeFrequency: "daily",
        priority: 0.7,
      }),
    );

    return [...staticRoutes, ...storeEntries, ...productEntries];
  } catch {
    return staticRoutes;
  }
}
