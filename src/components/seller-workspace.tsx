"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  MessageCircle,
  Share2,
  Palette,
  Eye,
  ChartNoAxesCombined,
  ArrowUpRight,
  Store,
  Crown,
  Wallet,
} from "lucide-react";
import { useShop } from "./providers";
import { UnreadBadge } from "./message-indicator";
import { getSupabase } from "@/lib/supabase";
import { mapProduct, productSelect, storeSelect } from "@/lib/product-mapper";
import { proIsActive, type ProAccess } from "@/lib/pro-access";
import type { Product } from "@/lib/types";
export type OwnStore = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  city: string;
  currency_code: string;
  status: string;
  public_status?: string;
  business_mode?: string;
  physical_address?: string;
  latitude?: number;
  longitude?: number;
  payment_recipient_name?: string;
  payment_recipient_verified?: boolean;
  payment_qr_url?: string | null;
  payment_qr_bank_name?: string | null;
  payment_qr_expires_at?: string | null;
  payment_bank_accounts?: unknown;
  accepted_payment_methods?: string[];
  direct_confirmation_enabled?: boolean;
  delivery_options?: string[];
  instagram_url?: string;
  facebook_url?: string;
  tiktok_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  logo_url?: string;
  banner_url?: string;
  brand_primary_color?: string;
  brand_accent_color?: string;
  brand_emphasis_color?: string;
  banner_position_y?: number;
  logo_position_x?: number;
  logo_position_y?: number;
  public_display_name?: string;
  legal_byline?: string;
  [key: string]: unknown;
};
type Workspace = {
  store: OwnStore | null;
  products: Product[];
  quota: {
    limit: number;
    used: number;
    remaining: number;
    variant_limit?: number;
    image_limit?: number;
  } | null;
  proAccess: ProAccess | null;
  isPro: boolean;
  proLoading: boolean;
  loading: boolean;
  error: string;
  inventoryError: string;
  refresh: () => Promise<void>;
};
const Context = createContext<Workspace | null>(null);
export function useSellerWorkspace() {
  const context = useContext(Context);
  if (!context) throw Error("Seller workspace required");
  return context;
}
const navigation = [
  ["/mi-tienda", "Resumen", LayoutDashboard],
  ["/mi-tienda/productos", "Productos", Package],
  ["/mi-tienda/ventas", "Ventas y pedidos", ShoppingBag],
  ["/mi-tienda/mensajes", "Conversaciones", MessageCircle],
  ["/mi-tienda/operaciones", "Operaciones", ChartNoAxesCombined],
  ["/mi-tienda/movimientos", "Movimientos", Wallet],
  ["/mi-tienda/presentacion", "Presentación", Palette],
  ["/mi-tienda/vista-previa", "Vista previa", Eye],
  ["/mi-tienda/compartir", "Compartir tienda", Share2],
  ["/mi-tienda/pro", "Herramientas Pro", ChartNoAxesCombined],
  ["/mi-tienda/suscripcion", "Mi suscripción", Crown],
] as const;
export function SellerWorkspace({ children }: { children: React.ReactNode }) {
  const { user, ready, messageNotifications } = useShop();
  const pathname = usePathname();
  const [store, setStore] = useState<OwnStore | null>(null),
    [products, setProducts] = useState<Product[]>([]),
    [quota, setQuota] = useState<Workspace["quota"]>(null),
    [proAccess, setProAccess] = useState<ProAccess | null>(null),
    [proLoading, setProLoading] = useState(true),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [inventoryError, setInventoryError] = useState(""),
    [open, setOpen] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++generation.current;
    setError("");
    setInventoryError("");
    if (!user) {
      setStore(null);
      setProducts([]);
      setQuota(null);
      setProAccess(null);
      setProLoading(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setProLoading(true);
    try {
      const db = getSupabase()!;
      const [result, proResult] = await Promise.all([
        db
          .from("stores")
          .select(
            `${storeSelect},status,payment_recipient_name,payment_qr_url,payment_qr_bank_name,payment_qr_expires_at,payment_bank_accounts,accepted_payment_methods,direct_confirmation_enabled,delivery_options`,
          )
          .eq("owner_id", user.id)
          .maybeSingle(),
        db.rpc("get_my_seller_pro_access"),
      ]);
      if (result.error) throw result.error;
      if (version !== generation.current) return;
      setStore(result.data as OwnStore | null);
      setProAccess(proResult.error ? null : (proResult.data as ProAccess | null));
      setProLoading(false);
      setProducts([]);
      setQuota(null);
      if (result.data) {
        const ownStoreId = result.data.id;
        const [inventory, cup, identities] = await Promise.all([
          db
            .from("products")
            .select(productSelect)
            .eq("store_id", ownStoreId)
            .order("created_at", { ascending: false })
            .limit(1000),
          db.rpc("get_my_product_quota"),
          db.rpc("get_public_store_identities", {
            p_store_ids: [ownStoreId],
          }),
        ]);
        if (version !== generation.current) return;
        const identity = Array.isArray(identities.data)
          ? identities.data.find(
              (row: { store_id?: string }) => row.store_id === ownStoreId,
            )
          : null;
        if (identity) {
          setStore((current) =>
            current
              ? {
                  ...current,
                  public_display_name:
                    identity.public_display_name || current.public_display_name,
                  legal_byline: identity.legal_byline || current.legal_byline,
                }
              : current,
          );
        }
        if (inventory.error || cup.error)
          setInventoryError(
            "No se pudo actualizar el inventario. Vuelve a consultar antes de publicar.",
          );
        if (!inventory.error)
          setProducts(
            (inventory.data || []).map((row) =>
              mapProduct(row as unknown as Record<string, unknown>),
            ),
          );
        if (!cup.error) setQuota(cup.data);
      }
    } catch {
      if (version === generation.current) {
        setProAccess(null);
        setProLoading(false);
        setError("No se pudo cargar tu espacio de tienda. Intenta nuevamente.");
      }
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [user]);
  useEffect(() => {
    if (!proAccess?.ends_at) return;
    const delay = Math.min(
      Math.max(0, Date.parse(proAccess.ends_at) - Date.now()),
      2147483647,
    );
    const timer = setTimeout(() => setProAccess(null), delay);
    return () => clearTimeout(timer);
  }, [proAccess]);
  useEffect(() => {
    if (ready) void refresh();
    return () => {
      generation.current++;
    };
  }, [ready, refresh]);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener("vendame:toggle-seller-menu", onToggle);
    return () =>
      window.removeEventListener("vendame:toggle-seller-menu", onToggle);
  }, []);
  const own = store?.owner_id === user?.id ? store : null;
  const activePro = own ? proIsActive(proAccess) : false;
  const value = {
    store: own,
    products: own ? products : [],
    quota: own ? quota : null,
    proAccess: own ? proAccess : null,
    isPro: activePro,
    proLoading: !ready || proLoading,
    loading: !ready || loading,
    error,
    inventoryError,
    refresh,
  };
  return (
    <Context.Provider value={value}>
      {own ? (
        <div className="seller-workspace">
          {open && (
            <button
              type="button"
              className="seller-sidebar-backdrop"
              aria-label="Cerrar menú de tienda"
              onClick={() => setOpen(false)}
            />
          )}
          <aside
            id="seller-sidebar"
            className={`seller-sidebar ${open ? "is-open" : ""}`}
          >
            <div className="seller-identity">
              <span>
                <Store size={25} />
              </span>
              <div>
                <div className="seller-identity-eyebrow">
                  <small>MI ESPACIO DE VENTA</small>
                  {activePro && (
                    <span className="pro-pill">
                      <Crown size={11} aria-hidden="true" />
                      Pro
                    </span>
                  )}
                </div>
                <strong>{own.name}</strong>
                <p>{own.city}</p>
                <p>Moneda del catálogo: {own.currency_code}</p>
              </div>
            </div>
            <nav aria-label="Panel de tienda">
              {navigation.map(([href, label, Icon]) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={
                    (
                      href === "/mi-tienda"
                        ? pathname === href
                        : pathname.startsWith(href)
                    )
                      ? "page"
                      : undefined
                  }
                >
                  <Icon size={18} />
                  {label}
                  {href === "/mi-tienda/mensajes" && (
                    <UnreadBadge count={messageNotifications.counts.seller} />
                  )}
                </Link>
              ))}
            </nav>
            <div className="seller-sidebar-bottom">
              <Link href="/explorar">
                <ArrowUpRight size={17} /> Cambiar a comprador
              </Link>
              <Link href="/cuenta">Mi cuenta personal</Link>
            </div>
          </aside>
          <div className="seller-workspace-main">
            {own.status !== "active" && (
              <div className="seller-status-notice" role="status">
                <strong>
                  {own.status === "pending"
                    ? "Tu tienda está pendiente de habilitación"
                    : "Tu tienda está suspendida"}
                </strong>
                <p>
                  Puedes revisar tu información y preparar tu catálogo.{" "}
                  {own.status === "pending"
                    ? "Tu enlace público mostrará que estás preparando la apertura."
                    : "La tienda no está disponible para compradores."}
                </p>
              </div>
            )}
            {error && (
              <p role="alert" className="form-status form-error">
                {error}
                <button onClick={() => void refresh()} className="text-link">
                  Reintentar
                </button>
              </p>
            )}
            {children}
          </div>
        </div>
      ) : pathname === "/mi-tienda" ? (
        children
      ) : loading ? (
        <p className="container loading">Abriendo tu espacio de tienda…</p>
      ) : (
        <div className="container page-shell empty-state">
          <Store size={40} />
          <h1>Primero crea tu tienda</h1>
          <p>
            Ingresa y completa los datos de tu negocio para acceder al panel.
          </p>
          <Link className="button primary" href="/mi-tienda">
            Crear o acceder a mi tienda
          </Link>
        </div>
      )}
    </Context.Provider>
  );
}
