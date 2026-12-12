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
  Menu,
  X,
  Store,
  Crown,
  Wallet,
  RefreshCw,
} from "lucide-react";
import { useShop } from "./providers";
import { Tooltip } from "./tooltip";
import { UnreadBadge } from "./message-indicator";
import { getSupabase } from "@/lib/supabase";
import { mapProduct, productSelect, storeSelect } from "@/lib/product-mapper";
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
  payment_recipient_verified?: boolean;
  instagram_url?: string;
  facebook_url?: string;
  tiktok_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  [key: string]: unknown;
};
type Workspace = {
  store: OwnStore | null;
  products: Product[];
  quota: { limit: number; used: number; remaining: number } | null;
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
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const db = getSupabase()!;
      const result = await db
        .from("stores")
        .select(
          `${storeSelect},status,public_status,business_mode,physical_address,latitude,longitude,instagram_url,facebook_url,tiktok_url,whatsapp_url,website_url`,
        )
        .eq("owner_id", user.id)
        .maybeSingle();
      if (result.error) throw result.error;
      if (version !== generation.current) return;
      setStore(result.data as OwnStore | null);
      setProducts([]);
      setQuota(null);
      if (result.data) {
        const [inventory, cup] = await Promise.all([
          db
            .from("products")
            .select(productSelect)
            .eq("store_id", result.data.id)
            .order("created_at", { ascending: false })
            .limit(1000),
          db.rpc("get_my_product_quota"),
        ]);
        if (version !== generation.current) return;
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
      if (version === generation.current)
        setError("No se pudo cargar tu espacio de tienda. Intenta nuevamente.");
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [user]);
  useEffect(() => {
    if (ready) void refresh();
    return () => {
      generation.current++;
    };
  }, [ready, refresh]);
  useEffect(() => setOpen(false), [pathname]);
  const own = store?.owner_id === user?.id ? store : null;
  const value = {
    store: own,
    products: own ? products : [],
    quota: own ? quota : null,
    loading: !ready || loading,
    error,
    inventoryError,
    refresh,
  };
  const section =
    navigation.find(([href]) =>
      href === "/mi-tienda" ? pathname === href : pathname.startsWith(href),
    )?.[1] || "Mi tienda";
  return (
    <Context.Provider value={value}>
      {own ? (
        <div className="seller-workspace">
          <div className="seller-mobile-bar">
            <span>{section}</span>
            <button
              type="button"
              className="button outlined"
              aria-label={
                open ? "Cerrar menú de tienda" : "Abrir menú de tienda"
              }
              aria-expanded={open}
              aria-controls="seller-sidebar"
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X size={18} /> : <Menu size={18} />}Menú de tienda
            </button>
          </div>
          <aside
            id="seller-sidebar"
            className={`seller-sidebar ${open ? "is-open" : ""}`}
          >
            <div className="seller-identity">
              <span>
                <Store size={25} />
              </span>
              <div>
                <small>MI ESPACIO DE VENTA</small>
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
            <div className="seller-workspace-top">
              <div>
                <small>PANEL DE TIENDA</small>
                <span>{section}</span>
              </div>
              <div className="seller-workspace-actions">
                <Tooltip label="Actualizar panel">
                  <button
                    type="button"
                    className="button outlined"
                    aria-label="Actualizar panel"
                    disabled={loading}
                    onClick={() => void refresh()}
                  >
                    <RefreshCw size={16} />
                  </button>
                </Tooltip>
                <Link
                  href="/mi-tienda/productos/nuevo"
                  className="button primary"
                >
                  <Package size={16} />
                  Crear producto
                </Link>
              </div>
            </div>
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
