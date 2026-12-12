export type PublicPlan = {
  id: string;
  name: string;
  price: number;
  base_price: number | null;
  discount_type: string;
  discount_value: number;
  interval_months: number;
  product_limit: number;
  currency: string;
  can_checkout: boolean;
  international_price: number | null;
};
export type PublicOffer = {
  plans: PublicPlan[];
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
