export type PublicPlan = {
  id: string;
  name: string;
  description?: string;
  price: number;
  base_price: number | null;
  discount_type: string;
  discount_value: number;
  interval_months: number;
  product_limit: number;
  variant_limit: number;
  image_limit: number;
  variant_image_limit?: number;
  currency: string;
  can_checkout: boolean;
  international_price: number | null;
  international_base_price: number | null;
  promo_label: string | null;
  promo_duration_months: number | null;
  annual_enabled: boolean;
  annual_price: number | null;
  annual_base_price: number | null;
  annual_international_price: number | null;
  annual_international_base_price: number | null;
};
export type FreeLimits = {
  product_limit: number;
  variant_limit: number;
  image_limit: number;
  variant_image_limit?: number;
};
export type PublicOffer = {
  plans: PublicPlan[];
  free_limits?: FreeLimits;
  downloads: { main: { url: string | null }; pro: { url: string | null } };
};
export function safeDownloadUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
