import { countries as registrationCountries } from "./registration";

export type StorePickupPoint = {
  id: string;
  name: string;
  city: string;
  address: string;
  latitude?: number;
  longitude?: number;
  instructions?: string;
};
export type Store = {
  id: string;
  name: string;
  legalByline?: string;
  category?: string;
  city: string;
  description: string;
  verified: boolean;
  rating: number;
  reviews: number;
  totalSales?: number;
  logo?: string;
  banner?: string;
  currency: string;
  ownerId?: string;
  primaryColor?: string;
  accentColor?: string;
  emphasisColor?: string;
  bannerPosition?: number;
  logoPositionX?: number;
  logoPositionY?: number;
  publicStatus?: string;
  businessMode?: "virtual" | "physical" | "hybrid" | string;
  physicalAddress?: string;
  latitude?: number;
  longitude?: number;
  instagramUrl?: string;
  facebookUrl?: string;
  tiktokUrl?: string;
  whatsappUrl?: string;
  websiteUrl?: string;
  countryCode?: string;
  shippingScope?: "local" | "national" | "international";
  shippingCountries?: string[];
  acceptedPaymentMethods?: string[];
  storeDiscountPercent?: number;
  storeDiscountKind?: "discount" | "offer";
};
export type Variant = {
  id: string;
  name: string;
  price: number;
  stock: number;
  colors: string[];
  image?: string;
  images?: string[];
  description?: string;
};
export type Product = {
  id: string;
  title: string;
  description: string;
  price: number;
  category: string;
  condition: string;
  stock: number;
  visible?: boolean;
  moderation?: string;
  unique?: boolean;
  images: string[];
  colors: string[];
  tags?: string[];
  variants: Variant[];
  shipping: boolean;
  shippingCost: number;
  discountPercent?: number;
  discountKind?: "discount" | "offer";
  rating?: number;
  reviews?: number;
  soldCount?: number;
  store: Store;
};
export type ProductReviewItem = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  sellerReply?: string;
  sellerRepliedAt?: string;
  reviewerFirstName?: string;
  reviewerAvatarUrl?: string;
};
export type EffectiveDiscount = {
  percent: number;
  kind: "discount" | "offer";
  originalPrice: number;
  finalPrice: number;
  fromStore: boolean;
};
export function getEffectiveDiscount(
  product: Pick<Product, "price" | "variants" | "discountPercent" | "discountKind" | "store">,
  basePrice?: number,
): EffectiveDiscount | null {
  const rawPrice =
    basePrice !== undefined
      ? basePrice
      : product.variants.length
        ? Math.min(...product.variants.map((v) => v.price))
        : product.price;
  const prodPct = Math.max(0, Math.min(90, Math.round(Number(product.discountPercent || 0))));
  const storePct = Math.max(
    0,
    Math.min(90, Math.round(Number(product.store?.storeDiscountPercent || 0))),
  );
  const percent = prodPct > 0 ? prodPct : storePct;
  if (percent <= 0 || !Number.isFinite(rawPrice) || rawPrice <= 0) return null;
  const kind: "discount" | "offer" =
    prodPct > 0
      ? product.discountKind === "offer"
        ? "offer"
        : "discount"
      : product.store?.storeDiscountKind === "offer"
        ? "offer"
        : "discount";
  const finalPrice = Math.max(0.01, Math.round(rawPrice * (1 - percent / 100) * 100) / 100);
  return {
    percent,
    kind,
    originalPrice: rawPrice,
    finalPrice,
    fromStore: prodPct === 0 && storePct > 0,
  };
}
export type AndeanCountry = {
  code: string;
  name: string;
  cities: string[];
};
export const andeanCountries: AndeanCountry[] = (
  Object.entries(registrationCountries) as Array<
    [keyof typeof registrationCountries, (typeof registrationCountries)[keyof typeof registrationCountries]]
  >
).map(([code, data]) => ({
  code,
  name: data.name,
  cities: ["Todas las ciudades", ...data.cities],
}));
export type Catalog = {
  products: Product[];
  mode: "live";
  stores?: Store[];
  total?: number;
  error?: string;
  errorCode?:
    "CONFIGURATION_MISSING" | "CONFIGURATION_INVALID" | "CATALOG_QUERY_FAILED";
};
export type CartItem = {
  key: string;
  product: Product;
  variant?: Variant;
  color?: string;
  quantity: number;
  unavailable?: boolean;
};
export const categories = [
  "Todos",
  "Tecnología",
  "Celulares",
  "Laptops y PC",
  "Moda y Calzado",
  "Hogar y Muebles",
  "Vehículos",
  "Artesanía y Hecho en Bolivia",
];
export function categoryLabel(category: string) {
  return category === "Artesanía y Hecho en Bolivia"
    ? "Artesanía y diseño local"
    : category;
}
export const cities = [
  "Todas las ciudades",
  "La Paz / El Alto",
  "Santa Cruz",
  "Cochabamba",
  "Tarija",
  "Oruro",
  "Sucre",
  "Potosí",
  "Beni",
  "Pando",
];
const CURRENCY_LOCALES: Record<string, string> = {
  BOB: "es-BO",
  PEN: "es-PE",
  CLP: "es-CL",
  ARS: "es-AR",
  COP: "es-CO",
  PYG: "es-PY",
  UYU: "es-UY",
  VES: "es-VE",
  BRL: "pt-BR",
  MXN: "es-MX",
  USD: "es-419",
};
export function money(amount: number, currency = "BOB") {
  const code = String(currency || "BOB").toUpperCase();
  const locale = CURRENCY_LOCALES[code] || "es-419";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    maximumFractionDigits: 2,
  }).format(amount);
}
export function currencyName(code: string) {
  try {
    return new Intl.DisplayNames(["es"], { type: "currency" }).of(code) || code;
  } catch {
    return code;
  }
}
