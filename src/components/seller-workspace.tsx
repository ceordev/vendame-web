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
  Settings,
  Eye,
  ChartNoAxesCombined,
  ArrowUpRight,
  Store,
  Star,
  Crown,
  Wallet,
  ChevronLeft,
  ChevronRight,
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
  seller_type?: string;
  uses_nit?: boolean;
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
  payment_methods_config?: unknown;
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
export type SellerAlerts = {
  pendingShipment: number;
  inTransit: number;
  pendingRequests: number;
  paidWaitingConfirm: number;
  paidConversationId: string | null;
  openDisputes: number;
  firstDisputeOrderId: string | null;
  ordersBadgeCount: number;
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
    variant_image_limit?: number;
  } | null;
  alerts: SellerAlerts;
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
  ["/mi-tienda/ventas", "Pedidos", ShoppingBag],
  ["/mi-tienda/mensajes", "Conversaciones", MessageCircle],
  ["/mi-tienda/calificaciones", "Calificaciones", Star],
  ["/mi-tienda/operaciones", "Operaciones", ChartNoAxesCombined],
  ["/mi-tienda/movimientos", "Movimientos", Wallet],
  ["/mi-tienda/presentacion", "Configuración", Settings],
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
    [alerts, setAlerts] = useState<SellerAlerts>({
      pendingShipment: 0,
      inTransit: 0,
      pendingRequests: 0,
      paidWaitingConfirm: 0,
      paidConversationId: null,
      openDisputes: 0,
      firstDisputeOrderId: null,
      ordersBadgeCount: 0,
    }),
    [proAccess, setProAccess] = useState<ProAccess | null>(null),
    [proLoading, setProLoading] = useState(true),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [inventoryError, setInventoryError] = useState(""),
    [open, setOpen] = useState(false),
    [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const compactMedia = window.matchMedia(
      "(min-width: 901px) and (max-width: 1200px)",
    );
    const applyResponsiveCollapse = () => {
      if (compactMedia.matches) {
        setCollapsed(true);
        return;
      }
      try {
        setCollapsed(
          window.localStorage.getItem("vendame_seller_sidebar_collapsed") ===
            "1",
        );
      } catch {
        setCollapsed(false);
      }
    };
    applyResponsiveCollapse();
    compactMedia.addEventListener("change", applyResponsiveCollapse);
    return () =>
      compactMedia.removeEventListener("change", applyResponsiveCollapse);
  }, []);
  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "vendame_seller_sidebar_collapsed",
          next ? "1" : "0",
        );
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }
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
            `${storeSelect},status,seller_type,uses_nit,payment_recipient_name,payment_qr_url,payment_qr_bank_name,payment_qr_expires_at,payment_bank_accounts,payment_methods_config,accepted_payment_methods,direct_confirmation_enabled,delivery_options`,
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
        const [
          inventory,
          cup,
          identities,
          ordersSnap,
          requestsSnap,
          disputesSnap,
        ] = await Promise.all([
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
          db
            .from("orders")
            .select("id,status,updated_at")
            .eq("store_id", ownStoreId)
            .is("seller_hidden_at", null)
            .in("status", [
              "payment_received",
              "processing",
              "shipped",
              "delivered",
            ])
            .limit(200),
          db
            .from("direct_purchase_requests")
            .select("id,conversation_id,status,buyer_marked_paid_at")
            .eq("store_id", ownStoreId)
            .in("status", ["pending_seller", "pending_buyer", "buyer_accepted"])
            .order("updated_at", { ascending: false })
            .limit(100),
          db
            .from("disputes")
            .select("id,order_id,status,orders!inner(store_id)")
            .eq("orders.store_id", ownStoreId)
            .in("status", ["chat_resolution", "escalated"])
            .limit(50),
        ]);
        if (version !== generation.current) return;
        const activeOrders = (ordersSnap.data || []) as {
          id: string;
          status: string;
          updated_at?: string;
        }[];
        const activeReqs = (requestsSnap.data || []) as {
          id: string;
          conversation_id: string;
          status: string;
          buyer_marked_paid_at?: string | null;
        }[];
        const openDisputeRows = (disputesSnap.data || []) as {
          id: string;
          order_id: string;
        }[];
        let seenAtMs = 0;
        try {
          const rawSeen = window.localStorage.getItem(
            "vendame_seller_orders_seen_at",
          );
          if (rawSeen) seenAtMs = Date.parse(rawSeen) || 0;
        } catch {
          // ignore storage errors
        }
        const pendingShipment = activeOrders.filter((o) =>
          ["payment_received", "processing"].includes(o.status),
        ).length;
        const inTransit = activeOrders.filter((o) =>
          ["shipped", "delivered"].includes(o.status),
        ).length;
        const recentlyChanged = seenAtMs
          ? activeOrders.filter(
              (o) => o.updated_at && Date.parse(o.updated_at) > seenAtMs,
            ).length
          : 0;
        const paidReqs = activeReqs.filter(
          (r) =>
            ["pending_seller", "buyer_accepted"].includes(r.status) &&
            Boolean(r.buyer_marked_paid_at),
        );
        setAlerts({
          pendingShipment,
          inTransit,
          pendingRequests: activeReqs.length,
          paidWaitingConfirm: paidReqs.length,
          paidConversationId: paidReqs[0]?.conversation_id || null,
          openDisputes: openDisputeRows.length,
          firstDisputeOrderId: openDisputeRows[0]?.order_id || null,
          ordersBadgeCount:
            Math.max(pendingShipment, recentlyChanged) +
            paidReqs.length +
            openDisputeRows.length,
        });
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
    const onSeen = () =>
      setAlerts((prev) => ({
        ...prev,
        ordersBadgeCount: prev.pendingShipment + prev.paidWaitingConfirm,
      }));
    window.addEventListener("vendame:toggle-seller-menu", onToggle);
    window.addEventListener("vendame:seller-orders-seen", onSeen);
    return () => {
      window.removeEventListener("vendame:toggle-seller-menu", onToggle);
      window.removeEventListener("vendame:seller-orders-seen", onSeen);
    };
  }, []);
  useEffect(() => {
    if (!store?.id || !user?.id) return;
    const pollAlerts = async () => {
      if (document.visibilityState !== "visible") return;
      const db = getSupabase();
      if (!db) return;
      const [ordersSnap, requestsSnap, disputesSnap] = await Promise.all([
        db
          .from("orders")
          .select("id,status,updated_at")
          .eq("store_id", store.id)
          .is("seller_hidden_at", null)
          .in("status", [
            "payment_received",
            "processing",
            "shipped",
            "delivered",
          ])
          .limit(200),
        db
          .from("direct_purchase_requests")
          .select("id,conversation_id,status,buyer_marked_paid_at")
          .eq("store_id", store.id)
          .in("status", ["pending_seller", "pending_buyer", "buyer_accepted"])
          .order("updated_at", { ascending: false })
          .limit(100),
        db
          .from("disputes")
          .select("id,order_id,status,orders!inner(store_id)")
          .eq("orders.store_id", store.id)
          .in("status", ["chat_resolution", "escalated"])
          .limit(50),
      ]);
      if (ordersSnap.error || requestsSnap.error) return;
      const activeOrders = (ordersSnap.data || []) as {
        id: string;
        status: string;
        updated_at?: string;
      }[];
      const activeReqs = (requestsSnap.data || []) as {
        id: string;
        conversation_id: string;
        status: string;
        buyer_marked_paid_at?: string | null;
      }[];
      const openDisputeRows = (disputesSnap.data || []) as {
        id: string;
        order_id: string;
      }[];
      const pendingShipment = activeOrders.filter((o) =>
        ["payment_received", "processing"].includes(o.status),
      ).length;
      const inTransit = activeOrders.filter((o) =>
        ["shipped", "delivered"].includes(o.status),
      ).length;
      const paidReqs = activeReqs.filter(
        (r) =>
          ["pending_seller", "buyer_accepted"].includes(r.status) &&
          Boolean(r.buyer_marked_paid_at),
      );
      setAlerts({
        pendingShipment,
        inTransit,
        pendingRequests: activeReqs.length,
        paidWaitingConfirm: paidReqs.length,
        paidConversationId: paidReqs[0]?.conversation_id || null,
        openDisputes: openDisputeRows.length,
        firstDisputeOrderId: openDisputeRows[0]?.order_id || null,
        ordersBadgeCount:
          pendingShipment + paidReqs.length + openDisputeRows.length,
      });
    };
    const timer = setInterval(() => void pollAlerts(), 20000);
    const onVisible = () => void pollAlerts();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [store?.id, user?.id]);
  const own = store?.owner_id === user?.id ? store : null;
  const activePro = own ? proIsActive(proAccess) : false;
  const value = {
    store: own,
    products: own ? products : [],
    quota: own ? quota : null,
    alerts,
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
        <div
          className={`seller-workspace${collapsed ? " is-collapsed" : ""}`}
        >
          {open && (
            <button
              type="button"
              className="seller-sidebar-backdrop"
              aria-label="Cerrar menú de tienda"
              onClick={() => setOpen(false)}
            />
          )}
          <div className="seller-sidebar-shell">
            <aside
              id="seller-sidebar"
              className={`seller-sidebar ${open ? "is-open" : ""}`}
            >
              <div className="seller-identity">
                <span title={collapsed ? own.name : undefined}>
                  <Store size={22} />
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
                    title={collapsed ? label : undefined}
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
                    <span className="seller-nav-label">{label}</span>
                    {href === "/mi-tienda/ventas" && (
                      <UnreadBadge count={alerts.ordersBadgeCount} />
                    )}
                    {href === "/mi-tienda/mensajes" && (
                      <UnreadBadge count={messageNotifications.counts.seller} />
                    )}
                  </Link>
                ))}
              </nav>
              <div className="seller-sidebar-bottom">
                <Link
                  href="/explorar"
                  title={collapsed ? "Cambiar a comprador" : undefined}
                >
                  <ArrowUpRight size={17} />
                  <span className="seller-nav-label">Cambiar a comprador</span>
                </Link>
                <Link
                  href="/cuenta"
                  title={collapsed ? "Mi cuenta personal" : undefined}
                  className="seller-nav-label"
                >
                  Mi cuenta personal
                </Link>
              </div>
            </aside>
            <button
              type="button"
              className="seller-sidebar-edge-tab"
              aria-label={
                collapsed
                  ? "Expandir barra lateral"
                  : "Contraer barra lateral"
              }
              title={collapsed ? "Expandir menú" : "Contraer menú"}
              onClick={toggleCollapsed}
            >
              {collapsed ? (
                <ChevronRight size={15} aria-hidden="true" />
              ) : (
                <ChevronLeft size={15} aria-hidden="true" />
              )}
            </button>
          </div>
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
