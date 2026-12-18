import type { Product, Store } from "./types";
export const storeSelect =
  "id,owner_id,name,category,description,city,payment_recipient_verified,rating,total_reviews,total_sales,currency_code,logo_url,banner_url,brand_primary_color,brand_accent_color,brand_emphasis_color,banner_position_y,logo_position_x,logo_position_y,public_status,business_mode,physical_address,latitude,longitude,instagram_url,facebook_url,tiktok_url,whatsapp_url,website_url,country_code,shipping_scope,shipping_countries,accepted_payment_methods,store_discount_percent,store_discount_kind";
export const productSelect = `id,title,description,price,category,condition,stock,is_visible,moderation_status,is_unique_item,available_colors,tags,shipping_cost,allows_national_shipping,discount_percent,discount_kind,rating,total_reviews,total_sales,stores!products_store_id_fkey(${storeSelect}),product_images(url,position,is_primary),product_variants(id,name,description,price,stock,available_colors,image_url,image_urls,is_active,position)`;
export function mapStore(s: Record<string, unknown>): Store {
  return {
    id: String(s.id),
    ownerId: s.owner_id as string | undefined,
    name: String(s.public_display_name || s.name || "Tienda"),
    legalByline: String(s.legal_byline || "").trim() || undefined,
    category: String(s.category || "").trim() || undefined,
    city: String(s.city || ""),
    description: String(s.description || ""),
    verified: s.payment_recipient_verified === true,
    rating: Number(s.rating || 0),
    reviews: Number(s.total_reviews || 0),
    totalSales: Number(s.total_sales || 0),
    currency: String(s.currency_code || "BOB"),
    logo: s.logo_url as string | undefined,
    banner: s.banner_url as string | undefined,
    primaryColor: /^#[0-9a-f]{6}$/i.test(String(s.brand_primary_color))
      ? String(s.brand_primary_color)
      : undefined,
    accentColor: /^#[0-9a-f]{6}$/i.test(String(s.brand_accent_color))
      ? String(s.brand_accent_color)
      : undefined,
    emphasisColor: /^#[0-9a-f]{6}$/i.test(String(s.brand_emphasis_color))
      ? String(s.brand_emphasis_color)
      : undefined,
    bannerPosition: Number(s.banner_position_y || 0),
    logoPositionX: Number(s.logo_position_x || 0),
    logoPositionY: Number(s.logo_position_y || 0),
    publicStatus: String(s.public_status || "").trim() || undefined,
    businessMode: String(s.business_mode || "virtual"),
    physicalAddress: String(s.physical_address || "").trim() || undefined,
    latitude: Number.isFinite(Number(s.latitude))
      ? Number(s.latitude)
      : undefined,
    longitude: Number.isFinite(Number(s.longitude))
      ? Number(s.longitude)
      : undefined,
    instagramUrl: String(s.instagram_url || "").trim() || undefined,
    facebookUrl: String(s.facebook_url || "").trim() || undefined,
    tiktokUrl: String(s.tiktok_url || "").trim() || undefined,
    whatsappUrl: String(s.whatsapp_url || "").trim() || undefined,
    websiteUrl: String(s.website_url || "").trim() || undefined,
    countryCode: String(s.country_code || "BO").toUpperCase(),
    shippingScope:
      s.shipping_scope === "local" || s.shipping_scope === "international"
        ? s.shipping_scope
        : "national",
    shippingCountries: Array.isArray(s.shipping_countries)
      ? (s.shipping_countries as string[]).map((c) => String(c).toUpperCase())
      : [String(s.country_code || "BO").toUpperCase()],
    acceptedPaymentMethods: Array.isArray(s.accepted_payment_methods)
      ? (s.accepted_payment_methods as string[]).map(String)
      : [],
    storeDiscountPercent: Math.max(0, Math.min(90, Number(s.store_discount_percent || 0))),
    storeDiscountKind: s.store_discount_kind === "offer" ? "offer" : "discount",
  };
}
// Select only public storefront fields; never expose identity documents or payment details.
export function mapProduct(row: Record<string, unknown>): Product {
  const relation = row.stores;
  const s =
    ((Array.isArray(relation) ? relation[0] : relation) as Record<
      string,
      unknown
    >) || {};
  const store = mapStore(s);
  const images = [
    ...((row.product_images as { url: string; position: number }[]) || []),
  ]
    .sort((a, b) => a.position - b.position)
    .map((i) => i.url);
  const variants = (
    (row.product_variants as {
      id: string;
      name: string;
      description?: string;
      price: number;
      stock: number;
      available_colors: string[];
      image_url: string;
      image_urls?: string[] | null;
      is_active: boolean;
      position: number;
    }[]) || []
  )
    .filter((v) => v.is_active)
    .sort((a, b) => a.position - b.position)
    .map((v) => {
      const fromArray = Array.isArray(v.image_urls)
        ? v.image_urls.map((u) => String(u || "").trim()).filter(Boolean)
        : [];
      const fallback = String(v.image_url || "").trim();
      const resolvedImages = fromArray.length
        ? [...new Set(fromArray)]
        : fallback
          ? [fallback]
          : [];
      return {
        id: v.id,
        name: v.name,
        price: Number(v.price),
        stock: v.stock,
        colors: v.available_colors || [],
        image: resolvedImages[0],
        images: resolvedImages,
        description: v.description,
      };
    });
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description || ""),
    price: Number(row.price),
    category: String(row.category),
    condition:
      (
        { new: "Nuevo", used: "Usado", refurbished: "Como nuevo" } as Record<
          string,
          string
        >
      )[String(row.condition)] || String(row.condition),
    stock: Number(row.stock),
    visible: row.is_visible === true,
    moderation: String(row.moderation_status || "pending"),
    unique: row.is_unique_item === true,
    colors: (row.available_colors as string[]) || [],
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    shipping: row.allows_national_shipping === true,
    shippingCost: Number(row.shipping_cost || 0),
    discountPercent: Math.max(0, Math.min(90, Number(row.discount_percent || 0))),
    discountKind: row.discount_kind === "offer" ? "offer" : "discount",
    rating: Number(row.rating || 0),
    reviews: Number(row.total_reviews || 0),
    soldCount: Number(row.total_sales || 0),
    images,
    variants,
    store,
  };
}
