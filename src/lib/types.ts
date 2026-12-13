export type Store = {
  id: string;
  name: string;
  city: string;
  description: string;
  verified: boolean;
  rating: number;
  reviews: number;
  logo?: string;
  banner?: string;
  currency: string;
  ownerId?: string;
  primaryColor?: string;
  accentColor?: string;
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
};
export type Variant = {
  id: string;
  name: string;
  price: number;
  stock: number;
  colors: string[];
  image?: string;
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
  variants: Variant[];
  shipping: boolean;
  shippingCost: number;
  store: Store;
};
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
export function money(amount: number, currency = "BOB") {
  return new Intl.NumberFormat("es-BO", {
    style: "currency",
    currency,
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
