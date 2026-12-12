"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { useShop } from "./providers";
type Movement = {
  id: string;
  order_id: string;
  title: string;
  product_title: string;
  occurred_at: string;
  amount?: number;
  product_amount?: number;
  shipping_amount: number;
  detail: string;
};
type Summary = {
  sales_count: number;
  merchandise_sales: number;
  shipping_collected: number;
  completed_sales: number;
  in_progress_sales: number;
  refunded_sales: number;
  has_more: boolean;
  movements: Movement[];
};
export function CommercialMovements() {
  const workspace = usePathname().startsWith("/mi-tienda");
  const { user, ready } = useShop();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [currency, setCurrency] = useState("BOB");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(
    async (before?: Movement) => {
      if (!user) return;
      setLoading(true);
      setError("");
      try {
        const db = getSupabase()!;
        const store = await db
          .from("stores")
          .select("currency_code")
          .eq("owner_id", user.id)
          .maybeSingle();
        if (store.error || !store.data) throw new Error();
        setCurrency(store.data.currency_code);
        const { data, error } = await db.rpc(
          "get_seller_commercial_summary_page",
          {
            p_limit: 40,
            p_force: false,
            p_before: before?.occurred_at || null,
            p_before_id: before?.id || null,
          },
        );
        if (error) throw error;
        setSummary((current) =>
          before && current
            ? { ...data, movements: [...current.movements, ...data.movements] }
            : data,
        );
      } catch {
        setError(
          "No se pudieron cargar los movimientos. Comprueba que tu cuenta tenga una tienda activa e intenta nuevamente.",
        );
      } finally {
        setLoading(false);
      }
    },
    [user],
  );
  useEffect(() => {
    if (user) void load();
    else if (ready) setLoading(false);
  }, [user, ready, load]);
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <Link href="/mi-tienda" className="text-link">
          Mi tienda
        </Link>
        <h1>Movimientos comerciales</h1>
        <p>
          Resumen de las ventas registradas en Vendame. Son registros de pagos
          directos; no representan dinero bajo custodia de la plataforma.
        </p>
      </div>
      {!ready || (loading && !summary) ? (
        <p className="loading">Cargando movimientos…</p>
      ) : !user ? (
        <div className="empty-state" data-empty-kind="generic">
          <h2>Ingresa para consultar tus movimientos</h2>
          <Link href="/cuenta?next=/movimientos" className="button primary">
            Ingresar
          </Link>
        </div>
      ) : error ? (
        <div className="empty-state" data-empty-kind="generic">
          <p role="alert">{error}</p>
          <button className="button outlined" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      ) : (
        summary && (
          <>
            <div className="commercial-stats">
              {[
                ["Productos vendidos", summary.merchandise_sales],
                ["Envíos cobrados", summary.shipping_collected],
                ["Ventas completadas", summary.completed_sales],
                ["Reembolsos", summary.refunded_sales],
              ].map(([label, value]) => (
                <div className="content-card" key={label}>
                  <span>{label}</span>
                  <strong>{money(Number(value), currency)}</strong>
                </div>
              ))}
            </div>
            {!summary.movements.length ? (
              <div className="empty-state" data-empty-kind="generic">
                <h2>Aún no hay movimientos</h2>
                <p>Cuando registres ventas, aparecerán aquí.</p>
              </div>
            ) : (
              summary.movements.map((m) => (
                <article className="order-card" key={m.id}>
                  <div>
                    <h3>{m.title}</h3>
                    <p>
                      {m.product_title} ·{" "}
                      {new Date(m.occurred_at).toLocaleString("es-BO")}
                    </p>
                    <p>{m.detail}</p>
                    <p>
                      Productos:{" "}
                      {money(m.product_amount ?? m.amount ?? 0, currency)} ·
                      Envío: {money(m.shipping_amount, currency)}
                    </p>
                  </div>
                  <Link
                    className="button outlined"
                    href={`${workspace ? "/mi-tienda/ventas" : "/compras"}/${m.order_id}`}
                  >
                    Ver pedido
                  </Link>
                </article>
              ))
            )}
            {summary.has_more && (
              <button
                className="button outlined"
                disabled={loading}
                onClick={() => void load(summary.movements.at(-1))}
              >
                {loading ? "Cargando…" : "Ver más movimientos"}
              </button>
            )}
          </>
        )
      )}
    </div>
  );
}
