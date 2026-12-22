"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  MessageCircle,
  Package,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { orderLabels } from "@/lib/orders";
import { money } from "@/lib/types";
import { Tooltip } from "./tooltip";
import { useBuyerAlerts } from "@/lib/buyer-alerts";

type RecentOrder = {
  id: string;
  status: string;
  created_at: string;
  stores?: { name: string } | { name: string }[] | null;
};

type UrgentSellerRequest = {
  id: string;
  conversation_id: string;
  total_amount: number;
  currency_code: string;
  seller_confirmed_at?: string | null;
  buyer_marked_paid_at?: string | null;
  products?: { title?: string } | { title?: string }[] | null;
};

export function ActivityBell({ seller = false }: { seller?: boolean }) {
  const { user, messageNotifications } = useShop();
  const buyerAlerts = useBuyerAlerts(!seller ? user?.id : null);
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<RecentOrder[]>([]);
  const [urgentRequests, setUrgentRequests] = useState<UrgentSellerRequest[]>(
    [],
  );
  const [pendingShipCount, setPendingShipCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cachedStoreRef = useRef<{ userId: string; storeId: string } | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const loadSellerSummary = useCallback(async () => {
    if (!seller || !user?.id) return;
    const db = getSupabase();
    if (!db) return;
    let storeId =
      cachedStoreRef.current?.userId === user.id
        ? cachedStoreRef.current.storeId
        : "";
    if (!storeId) {
      const { data: storeRow } = await db
        .from("stores")
        .select("id")
        .eq("owner_id", user.id)
        .maybeSingle();
      if (!storeRow?.id) return;
      storeId = storeRow.id;
      cachedStoreRef.current = { userId: user.id, storeId };
    }

    const [reqsRes, shipRes, ordersRes] = await Promise.all([
      db
        .from("direct_purchase_requests")
        .select(
          "id,conversation_id,total_amount,currency_code,seller_confirmed_at,buyer_marked_paid_at,products(title)",
        )
        .eq("store_id", storeId)
        .in("status", ["pending_seller", "buyer_accepted"])
        .order("updated_at", { ascending: false })
        .limit(8),
      db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .is("seller_hidden_at", null)
        .in("status", ["payment_received", "processing"]),
      db
        .from("orders")
        .select("id,status,created_at,stores!orders_store_id_fkey(name)")
        .eq("store_id", storeId)
        .is("seller_hidden_at", null)
        .order("created_at", { ascending: false })
        .limit(4),
    ]);

    if (!reqsRes.error && reqsRes.data) {
      const rows = reqsRes.data as unknown as UrgentSellerRequest[];
      setUrgentRequests(
        rows.filter((r) => r.buyer_marked_paid_at || !r.seller_confirmed_at),
      );
    }
    if (!shipRes.error) {
      setPendingShipCount(shipRes.count || 0);
    }
    if (!ordersRes.error && ordersRes.data) {
      setOrders(ordersRes.data as unknown as RecentOrder[]);
    }
  }, [seller, user?.id]);

  useEffect(() => {
    if (!seller || !user?.id) return;
    void loadSellerSummary();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void loadSellerSummary();
    }, 45000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadSellerSummary();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [seller, user?.id, loadSellerSummary]);

  useEffect(() => {
    if (!open || !user?.id) return;
    let cancelled = false;
    setLoading(true);
    if (seller) {
      void loadSellerSummary().finally(() => {
        if (!cancelled) setLoading(false);
      });
    } else {
      void Promise.resolve(
        getSupabase()
          ?.from("orders")
          .select("id,status,created_at,stores!orders_store_id_fkey(name)")
          .eq("buyer_id", user.id)
          .order("created_at", { ascending: false })
          .limit(4),
      )
        .then((res) => {
          if (!cancelled && res?.data) {
            setOrders(res.data as unknown as RecentOrder[]);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [open, user?.id, seller, loadSellerSummary]);

  if (!user) return null;
  const unread = seller
    ? messageNotifications.counts.seller
    : messageNotifications.counts.total;
  const badgeCount = seller
    ? urgentRequests.length + pendingShipCount + unread
    : unread + buyerAlerts.total;

  return (
    <div className="activity-bell-wrap" ref={wrapRef}>
      <Tooltip label="Actividad y notificaciones">
        <button
          type="button"
          className="icon-link activity-bell-btn"
          aria-label="Actividad y notificaciones"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Bell size={22} />
          {badgeCount > 0 && <b>{badgeCount > 99 ? "99+" : badgeCount}</b>}
        </button>
      </Tooltip>

      {open && (
        <div
          className="activity-bell-popover"
          role="region"
          aria-label="Actividad reciente"
        >
          <div className="activity-bell-head">
            <strong>
              {seller ? "Alertas de tu tienda" : "Actividad reciente"}
            </strong>
            <Link
              href={seller ? "/mi-tienda/ventas" : "/compras"}
              className="text-link"
              onClick={() => setOpen(false)}
            >
              {seller ? "Ver ventas" : "Ver compras"}
            </Link>
          </div>

          {!seller &&
            buyerAlerts.awaitingPaymentItems.map((req) => {
              const prod = Array.isArray(req.products)
                ? req.products[0]?.title
                : req.products?.title;
              return (
                <Link
                  key={req.id}
                  href={`/mensajes?conversacion=${encodeURIComponent(req.conversation_id)}`}
                  className="activity-bell-item is-urgent-confirm"
                  onClick={() => setOpen(false)}
                >
                  <span className="activity-bell-icon is-warn">
                    <Clock size={15} />
                  </span>
                  <div>
                    <strong>Orden confirmada · Pago pendiente</strong>
                    <small>
                      {prod || "Orden"} ·{" "}
                      {money(req.total_amount, req.currency_code)}
                    </small>
                  </div>
                </Link>
              );
            })}

          {seller &&
            urgentRequests.map((req) => {
              const isPaid = Boolean(req.buyer_marked_paid_at);
              const prod = Array.isArray(req.products)
                ? req.products[0]?.title
                : req.products?.title;
              return (
                <Link
                  key={req.id}
                  href={`/mi-tienda/mensajes?conversacion=${encodeURIComponent(req.conversation_id)}`}
                  className={`activity-bell-item ${isPaid ? "is-urgent-paid" : "is-urgent-confirm"}`}
                  onClick={() => setOpen(false)}
                >
                  <span
                    className={`activity-bell-icon ${isPaid ? "is-paid" : "is-warn"}`}
                  >
                    {isPaid ? <CheckCircle2 size={15} /> : <Clock size={15} />}
                  </span>
                  <div>
                    <strong>
                      {isPaid
                        ? "Pago enviado · Confirmar ahora"
                        : "Orden de compra por confirmar"}
                    </strong>
                    <small>
                      {prod || "Orden"} ·{" "}
                      {money(req.total_amount, req.currency_code)}
                    </small>
                  </div>
                </Link>
              );
            })}

          <Link
            href={seller ? "/mi-tienda/mensajes" : "/mensajes"}
            className="activity-bell-item"
            onClick={() => setOpen(false)}
          >
            <span className="activity-bell-icon is-msg">
              <MessageCircle size={15} />
            </span>
            <div>
              <strong>
                {unread > 0
                  ? `${unread} ${unread === 1 ? "mensaje sin leer" : "mensajes sin leer"}`
                  : "Tus conversaciones al día"}
              </strong>
              <small>Abrir bandeja de mensajes</small>
            </div>
          </Link>

          {loading ? (
            <p className="activity-bell-empty">Consultando pedidos…</p>
          ) : orders.length > 0 ? (
            orders.map((ord) => {
              const storeName = Array.isArray(ord.stores)
                ? ord.stores[0]?.name
                : ord.stores?.name;
              return (
                <Link
                  key={ord.id}
                  href={
                    seller
                      ? `/mi-tienda/ventas/${ord.id}`
                      : `/compras/${ord.id}`
                  }
                  className="activity-bell-item"
                  onClick={() => setOpen(false)}
                >
                  <span className="activity-bell-icon">
                    <Package size={15} />
                  </span>
                  <div>
                    <strong>
                      Pedido #{ord.id.slice(0, 6)} ·{" "}
                      {orderLabels[ord.status] || ord.status}
                    </strong>
                    <small>
                      {seller
                        ? ["payment_received", "processing"].includes(
                            ord.status,
                          )
                          ? "Pendiente de envío o entrega"
                          : "Ver seguimiento"
                        : storeName || "Tienda en Véndame"}
                    </small>
                  </div>
                </Link>
              );
            })
          ) : (
            <p className="activity-bell-empty">
              {seller
                ? "Aún no tienes pedidos confirmados."
                : "Aún no tienes pedidos recientes."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
