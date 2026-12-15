"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, MessageCircle, Package } from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { orderLabels } from "@/lib/orders";
import { Tooltip } from "./tooltip";

type RecentOrder = {
  id: string;
  status: string;
  created_at: string;
  stores?: { name: string } | { name: string }[] | null;
};

export function ActivityBell() {
  const { user, messageNotifications } = useShop();
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<RecentOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!open || !user?.id) return;
    let cancelled = false;
    setLoading(true);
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
    return () => {
      cancelled = true;
    };
  }, [open, user?.id]);

  if (!user) return null;
  const unread = messageNotifications.counts.total;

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
          {unread > 0 && <b>{unread > 99 ? "99+" : unread}</b>}
        </button>
      </Tooltip>

      {open && (
        <div
          className="activity-bell-popover"
          role="region"
          aria-label="Actividad reciente"
        >
          <div className="activity-bell-head">
            <strong>Actividad reciente</strong>
            <Link
              href="/compras"
              className="text-link"
              onClick={() => setOpen(false)}
            >
              Ver compras
            </Link>
          </div>

          <Link
            href="/mensajes"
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
            <p className="activity-bell-empty">Consultando tus pedidos…</p>
          ) : orders.length > 0 ? (
            orders.map((ord) => {
              const storeName = Array.isArray(ord.stores)
                ? ord.stores[0]?.name
                : ord.stores?.name;
              return (
                <Link
                  key={ord.id}
                  href={`/compras/${ord.id}`}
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
                    <small>{storeName || "Tienda en Véndame"}</small>
                  </div>
                </Link>
              );
            })
          ) : (
            <p className="activity-bell-empty">
              Aún no tienes pedidos recientes.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
