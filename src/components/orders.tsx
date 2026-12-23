"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ShoppingBag,
  Truck,
  MapPin,
  Store,
  Handshake,
  Search,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  Package,
  AlertTriangle,
} from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { first, orderLabels } from "@/lib/orders";
import { markBuyerOrdersSeen, useBuyerAlerts } from "@/lib/buyer-alerts";
import { PaymentProofTrigger } from "./protected-image";

type OrderItemSummary = {
  id: string;
  quantity: number;
  products?: { title?: string } | { title?: string }[] | null;
};

type PendingRequestRow = {
  id: string;
  conversation_id: string;
  total_amount: number;
  currency_code: string;
  status: string;
  created_at: string;
  seller_confirmed_at?: string | null;
  buyer_marked_paid_at?: string | null;
  buyer_payment_method?: string | null;
  buyer_payment_reference?: string | null;
  buyer_payment_proof_url?: string | null;
  products?: { title?: string } | { title?: string }[] | null;
};

type OrderDisputeSummary = {
  id: string;
  status: string;
};

type Order = {
  id: string;
  status: string;
  total_amount: number;
  created_at: string;
  updated_at?: string;
  currency: string;
  delivery_method?: string;
  local_delivery_mode?: string;
  order_items?: OrderItemSummary[];
  disputes?: OrderDisputeSummary[] | OrderDisputeSummary | null;
};

function hasOpenDispute(order: Order): boolean {
  const list = Array.isArray(order.disputes)
    ? order.disputes
    : order.disputes
      ? [order.disputes]
      : [];
  return list.some((d) => ["chat_resolution", "escalated"].includes(d.status));
}

type OrderFilter =
  | "all"
  | "pending_ship"
  | "disputed"
  | "in_transit"
  | "completed"
  | "cancelled";

const validFilters = new Set<OrderFilter>([
  "all",
  "pending_ship",
  "disputed",
  "in_transit",
  "completed",
  "cancelled",
]);

function matchesFilter(order: Order, filter: OrderFilter) {
  const openDispute = hasOpenDispute(order);
  if (filter === "all") return true;
  if (filter === "disputed") return openDispute;
  if (filter === "pending_ship")
    return (
      !openDispute &&
      ["payment_received", "processing"].includes(order.status)
    );
  if (filter === "in_transit")
    return !openDispute && ["shipped", "delivered"].includes(order.status);
  if (filter === "completed") return order.status === "completed";
  if (filter === "cancelled")
    return ["cancelled", "refunded"].includes(order.status);
  return true;
}

function statusMeta(status: string, seller: boolean, openDispute = false) {
  if (openDispute) {
    return {
      tone: "danger",
      label: "Reclamo abierto",
      hint: seller
        ? "Acción pendiente: responder reclamo y adjuntar comprobantes"
        : "Reclamo en curso con la tienda",
      Icon: AlertTriangle,
    };
  }
  switch (status) {
    case "payment_received":
    case "processing":
      return {
        tone: "warning",
        label: orderLabels[status] || "Por enviar",
        hint: seller
          ? "Acción pendiente: registrar envío o entrega"
          : "La tienda está preparando tu pedido",
        Icon: Clock,
      };
    case "shipped":
    case "delivered":
      return {
        tone: "info",
        label: orderLabels[status] || "En camino",
        hint: seller
          ? "Esperando confirmación de recepción del cliente"
          : "Cuando lo recibas, confirma la recepción",
        Icon: Truck,
      };
    case "completed":
      return {
        tone: "success",
        label: orderLabels[status] || "Finalizado",
        hint: "Pedido completado",
        Icon: CheckCircle2,
      };
    case "cancelled":
    case "refunded":
      return {
        tone: "muted",
        label: orderLabels[status] || "Cancelado",
        hint: "Pedido cerrado",
        Icon: XCircle,
      };
    default:
      return {
        tone: "muted",
        label: orderLabels[status] || status,
        hint: "",
        Icon: Package,
      };
  }
}

function deliveryMeta(method?: string, localMode?: string) {
  if (method === "carrier") return { label: "Envío nacional", Icon: Truck };
  if (method === "pickup")
    return { label: "Encuentro en persona", Icon: Handshake };
  if (localMode === "store_pickup")
    return { label: "Recojo en tienda", Icon: Store };
  return { label: "Delivery local", Icon: MapPin };
}

export function Orders({
  seller = false,
  workspace = false,
}: {
  seller?: boolean;
  workspace?: boolean;
}) {
  const { user, ready } = useShop();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const initialParam = searchParams.get("filtro") as OrderFilter | null;
  const [activeTab, setActiveTab] = useState<"orders" | "requests">(
    seller && initialTabParam === "requests" ? "requests" : "orders",
  );
  const [filter, setFilter] = useState<OrderFilter>(
    initialParam && validFilters.has(initialParam) ? initialParam : "all",
  );
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequestRow[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (seller && initialTabParam === "requests") {
      setActiveTab("requests");
    } else if (initialTabParam === "orders") {
      setActiveTab("orders");
    }
  }, [seller, initialTabParam]);

  useEffect(() => {
    if (initialParam && validFilters.has(initialParam)) {
      setFilter(initialParam);
    }
  }, [initialParam]);

  const buyerAlerts = useBuyerAlerts(!seller ? user?.id : null);

  useEffect(() => {
    if (!user) return;
    if (!seller) {
      markBuyerOrdersSeen(user.id);
      return;
    }
    try {
      window.localStorage.setItem(
        "vendame_seller_orders_seen_at",
        new Date().toISOString(),
      );
      window.dispatchEvent(new CustomEvent("vendame:seller-orders-seen"));
    } catch {
      // ignore storage errors
    }
  }, [seller, user, orders.length]);

  const load = useCallback(
    async (offset = 0) => {
      if (!user) return;
      setLoading(true);
      setError("");
      try {
        const db = getSupabase()!;
        let storeId: string | undefined;
        if (seller) {
          const { data, error } = await db
            .from("stores")
            .select("id")
            .eq("owner_id", user.id)
            .maybeSingle();
          if (error) throw error;
          if (!data) {
            setOrders([]);
            setMore(false);
            return;
          }
          storeId = data.id;
        }
        const [ordersRes, reqsRes] = await Promise.all([
          db
            .from("orders")
            .select(
              "id,status,total_amount,created_at,updated_at,currency,delivery_method,local_delivery_mode,order_items(id,quantity,products(title)),disputes(id,status)",
            )
            .eq(seller ? "store_id" : "buyer_id", seller ? storeId : user.id)
            .is(seller ? "seller_hidden_at" : "buyer_hidden_at", null)
            .order("created_at", { ascending: false })
            .order("id")
            .range(offset, offset + 59),
          seller && offset === 0 && storeId
            ? db
                .from("direct_purchase_requests")
                .select(
                  "id,conversation_id,total_amount,currency_code,status,created_at,seller_confirmed_at,buyer_marked_paid_at,buyer_payment_method,buyer_payment_reference,buyer_payment_proof_url,products(title)",
                )
                .eq("store_id", storeId)
                .in("status", ["pending_seller", "buyer_accepted"])
                .order("buyer_marked_paid_at", {
                  ascending: false,
                  nullsFirst: false,
                })
                .order("updated_at", { ascending: false })
                .limit(20)
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (ordersRes.error) throw ordersRes.error;
        const rows = (ordersRes.data || []) as unknown as Order[];
        setOrders((current) => (offset ? [...current, ...rows] : rows));
        setMore(rows.length === 60);
        if (seller && offset === 0 && !reqsRes.error && reqsRes.data) {
          setPendingRequests(reqsRes.data as unknown as PendingRequestRow[]);
        }
      } catch {
        setError("No se pudieron cargar los pedidos. Intenta nuevamente.");
      } finally {
        setLoading(false);
      }
    },
    [user, seller],
  );

  useEffect(() => {
    if (user) void load();
    else if (ready) setLoading(false);
  }, [user, ready, load]);

  const counts = useMemo(() => {
    return {
      all: orders.length,
      pending_ship: orders.filter((o) => matchesFilter(o, "pending_ship"))
        .length,
      disputed: orders.filter((o) => matchesFilter(o, "disputed")).length,
      in_transit: orders.filter((o) => matchesFilter(o, "in_transit")).length,
      completed: orders.filter((o) => matchesFilter(o, "completed")).length,
      cancelled: orders.filter((o) => matchesFilter(o, "cancelled")).length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (!matchesFilter(order, filter)) return false;
      if (!q) return true;
      if (order.id.toLowerCase().includes(q)) return true;
      const titles = (order.order_items || [])
        .map((it) => first(it.products)?.title || "")
        .join(" ")
        .toLowerCase();
      return titles.includes(q);
    });
  }, [orders, filter, query]);

  return (
    <div className="container page-shell">
      <div className="orders-page-head">
        <div>
          <h1>{seller ? "Pedidos" : "Mis compras"}</h1>
          <p>
            {seller
              ? "Atiende pedidos, registra envíos y controla el estado de cada entrega."
              : "Sigue tus pedidos y los acuerdos con cada tienda."}
          </p>
        </div>
        {user && (
          <button
            type="button"
            className="button outlined small"
            disabled={loading}
            onClick={() => void load(0)}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Actualizar
          </button>
        )}
      </div>

      {!seller && buyerAlerts.awaitingPaymentItems.length > 0 && (
        <section
          className="buyer-awaiting-payment-banner"
          aria-label="Órdenes confirmadas pendientes de pago"
        >
          <div className="buyer-awaiting-head">
            <span className="buyer-awaiting-icon" aria-hidden="true">
              <Clock size={18} />
            </span>
            <div>
              <strong>
                Tienes {buyerAlerts.awaitingPayment}{" "}
                {buyerAlerts.awaitingPayment === 1
                  ? "orden confirmada pendiente de pago"
                  : "órdenes confirmadas pendientes de pago"}
              </strong>
              <p>
                La tienda confirmó disponibilidad. Abre el chat para ver los
                datos de pago y enviar tu comprobante.
              </p>
            </div>
          </div>
          <div className="buyer-awaiting-list">
            {buyerAlerts.awaitingPaymentItems.map((req) => {
              const title = first(req.products)?.title || "Orden de compra";
              return (
                <Link
                  key={req.id}
                  href={`/mensajes?conversacion=${encodeURIComponent(req.conversation_id)}`}
                  className="buyer-awaiting-row"
                >
                  <span>
                    <strong>{title}</strong>
                    <small>{money(req.total_amount, req.currency_code)}</small>
                  </span>
                  <span className="button primary small">Ir a pagar</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {!ready || (loading && !orders.length) ? (
        <p className="loading">Cargando pedidos…</p>
      ) : !user ? (
        <div className="empty-state" data-empty-kind="orders">
          <ShoppingBag size={42} />
          <h3>
            {seller
              ? "Tus ventas, siempre a mano"
              : "Tus compras, siempre a mano"}
          </h3>
          <p>Ingresa para consultar los pedidos de tu cuenta de Vendame.</p>
          <Link
            href={`/cuenta?next=${seller ? "/ventas" : "/compras"}`}
            className="button primary"
          >
            Ingresar a mi cuenta
          </Link>
        </div>
      ) : error ? (
        <div className="empty-state" data-empty-kind="orders">
          <p role="alert">{error}</p>
          <button className="button outlined" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      ) : !orders.length && (!seller || !pendingRequests.length) ? (
        <div className="empty-state" data-empty-kind="orders">
          <ShoppingBag size={42} />
          <h3>
            {seller
              ? "Todavía no tienes pedidos de venta"
              : "Todavía no tienes pedidos de compra"}
          </h3>
          <p>
            El pedido aparece cuando el vendedor confirma el acuerdo y que
            recibió el pago directo. Las solicitudes pendientes siguen en el
            chat.
          </p>
          <Link
            href={workspace ? "/mi-tienda/mensajes" : "/mensajes"}
            className="button outlined"
          >
            Ir a mis mensajes
          </Link>
        </div>
      ) : (
        <>
          {seller && (
            <div
              className="orders-primary-tabs"
              role="tablist"
              aria-label="Secciones de pedidos"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "orders"}
                className={`orders-primary-tab${activeTab === "orders" ? " is-active" : ""}`}
                onClick={() => setActiveTab("orders")}
              >
                <Package size={16} aria-hidden="true" />
                <span>Pedidos</span>
                <b>{orders.length}</b>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "requests"}
                className={`orders-primary-tab${activeTab === "requests" ? " is-active" : ""}${pendingRequests.some((r) => r.buyer_marked_paid_at) ? " has-paid" : pendingRequests.length > 0 ? " has-alert" : ""}`}
                onClick={() => setActiveTab("requests")}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>Órdenes y confirmaciones</span>
                <b>{pendingRequests.length}</b>
              </button>
            </div>
          )}

          {seller && activeTab === "requests" ? (
            pendingRequests.length === 0 ? (
              <div className="content-card orders-filtered-empty">
                <p>
                  No tienes pagos por verificar ni órdenes de compra pendientes
                  de confirmación en este momento.
                </p>
                <Link
                  href={workspace ? "/mi-tienda/mensajes" : "/mensajes"}
                  className="text-link"
                >
                  Ir a conversaciones
                </Link>
              </div>
            ) : (
              <section
                className="orders-urgent-requests is-tab-view"
                aria-label="Órdenes y confirmaciones pendientes"
              >
                <div className="orders-urgent-requests-head">
                  <h2>Órdenes y pagos pendientes ({pendingRequests.length})</h2>
                  <p>
                    Confirma la disponibilidad o verifica el comprobante de pago
                    en el chat para crear el pedido.
                  </p>
                </div>
                <div className="orders-cards-list">
                  {pendingRequests.map((req) => {
                    const isPaid = Boolean(req.buyer_marked_paid_at);
                    const title =
                      first(req.products)?.title || "Orden de compra";
                    const payLabel =
                      (
                        {
                          qr: "QR bancario",
                          bank_transfer: "Transferencia / depósito",
                          cash: "Efectivo / contra entrega",
                          other: "Coordinado en chat",
                        } as Record<string, string>
                      )[req.buyer_payment_method || ""] || "Pago directo";
                    return (
                      <article
                        key={req.id}
                        className={`order-card-rich ${isPaid ? "is-success" : "is-warning"}`}
                      >
                        <div className="order-card-rich-main">
                          <div className="order-card-rich-badges">
                            <span
                              className={`order-status-pill ${isPaid ? "is-success" : "is-warning"}`}
                            >
                              {isPaid ? (
                                <>
                                  <CheckCircle2 size={13} aria-hidden="true" />
                                  Pago enviado · Verificar ahora
                                </>
                              ) : req.seller_confirmed_at ? (
                                <>
                                  <Clock size={13} aria-hidden="true" />
                                  Confirmada · Esperando pago
                                </>
                              ) : (
                                <>
                                  <Clock size={13} aria-hidden="true" />
                                  Orden por confirmar disponibilidad
                                </>
                              )}
                            </span>
                            <span className="order-date-label">
                              {new Date(req.created_at).toLocaleDateString(
                                "es-419",
                                { day: "numeric", month: "short" },
                              )}
                            </span>
                          </div>
                          <div className="order-card-rich-title">
                            <h3>{title}</h3>
                            <p className="order-card-rich-hint">
                              {isPaid
                                ? `El cliente indicó que pagó vía ${payLabel}${req.buyer_payment_reference ? ` · Ref: ${req.buyer_payment_reference}` : ""}.`
                                : req.seller_confirmed_at
                                  ? "El cliente ya tiene habilitados tus datos de cobro."
                                  : "Confirma si tienes stock disponible para habilitar el pago."}
                            </p>
                          </div>
                          {req.buyer_payment_proof_url && (
                            <PaymentProofTrigger
                              url={req.buyer_payment_proof_url}
                              label="Ver comprobante de pago adjunto"
                              style={{ fontSize: 12.5, width: "fit-content" }}
                            />
                          )}
                        </div>
                        <div className="order-card-rich-side">
                          <strong className="order-card-rich-total">
                            {money(req.total_amount, req.currency_code)}
                          </strong>
                          <Link
                            href={`${workspace ? "/mi-tienda/mensajes" : "/mensajes"}?conversacion=${encodeURIComponent(req.conversation_id)}`}
                            className={
                              isPaid
                                ? "button primary small"
                                : "button outlined small"
                            }
                          >
                            {isPaid
                              ? "Confirmar pago en chat"
                              : "Revisar en chat"}
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )
          ) : !orders.length ? (
            <div className="empty-state" data-empty-kind="orders">
              <ShoppingBag size={42} />
              <h3>
                {seller
                  ? "Todavía no tienes pedidos confirmados"
                  : "Todavía no tienes pedidos de compra"}
              </h3>
              <p>
                El pedido aparece cuando se confirma el pago directo. Puedes
                revisar las órdenes pendientes en la pestaña «Órdenes y
                confirmaciones».
              </p>
            </div>
          ) : (
            <>
              <div className="orders-toolbar">
            <div
              className="orders-filter-tabs"
              role="tablist"
              aria-label="Filtrar pedidos por estado"
            >
              {(
                [
                  ["all", "Todos"],
                  ["pending_ship", seller ? "Por enviar" : "En preparación"],
                  ["disputed", "Reclamos abiertos"],
                  ["in_transit", "En camino"],
                  ["completed", "Finalizados"],
                  ["cancelled", "Cancelados"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`orders-filter-tab${filter === key ? " is-active" : ""}${(key === "pending_ship" && counts.pending_ship > 0) || (key === "disputed" && counts.disputed > 0) ? " has-alert" : ""}`}
                  onClick={() => setFilter(key)}
                >
                  <span>{label}</span>
                  <b>{counts[key]}</b>
                </button>
              ))}
            </div>
            <label className="orders-search-box">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar # pedido o producto…"
                aria-label="Buscar pedido"
              />
            </label>
          </div>

          {!filteredOrders.length ? (
            <div className="content-card orders-filtered-empty">
              <p>No hay pedidos en esta categoría o búsqueda.</p>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setFilter("all");
                  setQuery("");
                }}
              >
                Ver todos los pedidos
              </button>
            </div>
          ) : (
            <div className="orders-cards-list">
              {filteredOrders.map((order) => {
                const openDispute = hasOpenDispute(order);
                const meta = statusMeta(order.status, seller, openDispute);
                const delivery = deliveryMeta(
                  order.delivery_method,
                  order.local_delivery_mode,
                );
                const StatusIcon = meta.Icon;
                const DeliveryIcon = delivery.Icon;
                const items = order.order_items || [];
                const firstTitle =
                  first(items[0]?.products)?.title || "Producto del pedido";
                const totalUnits = items.reduce(
                  (sum, it) => sum + (it.quantity || 1),
                  0,
                );
                const needsSellerAction =
                  seller &&
                  !openDispute &&
                  ["payment_received", "processing"].includes(order.status);
                const href = seller
                  ? `/mi-tienda/ventas/${order.id}`
                  : `/compras/${order.id}`;

                return (
                  <article
                    className={`order-card-rich is-${meta.tone}`}
                    key={order.id}
                  >
                    <div className="order-card-rich-main">
                      <div className="order-card-rich-badges">
                        <span className={`order-status-pill is-${meta.tone}`}>
                          <StatusIcon size={13} aria-hidden="true" />
                          {meta.label}
                        </span>
                        <span className="order-delivery-pill">
                          <DeliveryIcon size={12} aria-hidden="true" />
                          {delivery.label}
                        </span>
                        <span className="order-date-label">
                          {new Date(order.created_at).toLocaleDateString(
                            "es-419",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            },
                          )}
                        </span>
                      </div>

                      <div className="order-card-rich-title">
                        <h3>Pedido #{order.id.slice(0, 8)}</h3>
                        {items.length > 0 && (
                          <p className="order-card-rich-items">
                            {firstTitle}
                            {items.length > 1
                              ? ` + ${items.length - 1} producto(s) más`
                              : ""}{" "}
                            · {totalUnits}{" "}
                            {totalUnits === 1 ? "unidad" : "unidades"}
                          </p>
                        )}
                      </div>

                      {meta.hint && (
                        <p className="order-card-rich-hint">{meta.hint}</p>
                      )}
                    </div>

                    <div className="order-card-rich-side">
                      <strong className="order-card-rich-total">
                        {money(order.total_amount, order.currency)}
                      </strong>
                      <Link
                        href={href}
                        className={
                          needsSellerAction
                            ? "button primary small"
                            : "button outlined small"
                        }
                      >
                        {needsSellerAction ? "Atender envío" : "Ver pedido"}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {more && (
            <div style={{ marginTop: 14 }}>
              <button
                className="button outlined"
                disabled={loading}
                onClick={() => void load(orders.length)}
              >
                {loading ? "Cargando…" : "Ver más pedidos"}
              </button>
            </div>
          )}
            </>
          )}
        </>
      )}
    </div>
  );
}
