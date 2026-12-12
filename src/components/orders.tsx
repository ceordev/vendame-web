"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { orderLabels } from "@/lib/orders";
type Order = {
  id: string;
  status: string;
  total_amount: number;
  created_at: string;
  currency: string;
};
export function Orders({
  seller = false,
  workspace = false,
}: {
  seller?: boolean;
  workspace?: boolean;
}) {
  const { user, ready } = useShop();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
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
        let query = db
          .from("orders")
          .select("id,status,total_amount,created_at,currency")
          .eq(seller ? "store_id" : "buyer_id", seller ? storeId : user.id)
          .is(seller ? "seller_hidden_at" : "buyer_hidden_at", null);
        const { data, error } = await query
          .order("created_at", { ascending: false })
          .order("id")
          .range(offset, offset + 39);
        if (error) throw error;
        setOrders((current) => (offset ? [...current, ...data] : data || []));
        setMore(data?.length === 40);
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
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <h1>{seller ? "Mis ventas" : "Mis compras"}</h1>
        <p>
          {seller
            ? "Atiende pedidos, registra entregas y conversa con tus compradores."
            : "Sigue tus pedidos y los acuerdos con cada tienda."}
        </p>
      </div>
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
      ) : !orders.length ? (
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
          {orders.map((order) => (
            <article className="order-card" key={order.id}>
              <div>
                <h3>Pedido #{order.id.slice(0, 8)}</h3>
                <p>
                  {new Date(order.created_at).toLocaleDateString("es-BO")} ·{" "}
                  {orderLabels[order.status] || order.status}
                </p>
              </div>
              <strong>{money(order.total_amount, order.currency)}</strong>
              <Link
                href={
                  workspace
                    ? `/mi-tienda/ventas/${order.id}`
                    : `/compras/${order.id}`
                }
                className="button outlined"
              >
                Ver pedido
              </Link>
            </article>
          ))}
          {more && (
            <button
              className="button outlined"
              disabled={loading}
              onClick={() => void load(orders.length)}
            >
              {loading ? "Cargando…" : "Ver más pedidos"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
