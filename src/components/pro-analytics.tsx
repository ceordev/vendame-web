"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
import { money } from "@/lib/types";
type Breakdown = { key: string; label: string; amount: number; count: number };
type Analytics = {
  sales_count: number;
  net_product_sales: number;
  shipping_collected: number;
  average_order_value: number;
  unique_customers: number;
  new_customers: number;
  returning_customers: number;
  repeat_customer_rate: number;
  average_customer_value: number;
  average_preparation_hours: number;
  average_delivery_hours: number;
  claim_rate: number;
  cancellation_rate: number;
  success_rate: number;
  top_customers: Breakdown[];
  claim_count: number;
  purchase_request_conversion_rate: number;
  series: { label: string; amount: number; count: number }[];
  top_products: Breakdown[];
  delivery_methods: Breakdown[];
  shipping_cities: Breakdown[];
};
export type AnalyticsSection =
  "summary" | "products" | "customers" | "logistics" | "marketing";
export function ProAnalytics({
  currency,
  section = "summary",
}: {
  currency: string;
  section?: AnalyticsSection;
}) {
  const [period, setPeriod] = useState("month"),
    [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<Analytics | null>(null),
    [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError("");
    void (async () => {
      try {
        await requirePro();
        const result = await getSupabase()!.rpc("get_seller_pro_analytics", {
          p_period: period,
          p_reference_date: date,
        });
        if (result.error || !result.data) throw new Error();
        if (!cancelled) setData(result.data);
      } catch {
        if (!cancelled)
          setError(
            "No se pudo consultar la analítica. Comprueba que tu suscripción siga vigente e intenta nuevamente.",
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [period, date, retry]);
  return (
    <section className="content-card form-stack">
      <h2>
        {section === "products"
          ? "Rendimiento de productos"
          : section === "customers"
            ? "Clientes"
            : section === "logistics"
              ? "Logística y cobertura"
              : section === "marketing"
                ? "Marketing"
                : "Rendimiento comercial"}
      </h2>
      <div className="pro-form-grid">
        <label>
          Período
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {[
              ["month", "Mes"],
              ["year", "Año"],
              ["all", "Todo el historial"],
              ["monthAcrossYears", "Mismo mes en distintos años"],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fecha de referencia
          <input
            type="date"
            required
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        </label>
      </div>
      {error ? (
        <p role="alert">
          {error}
          <button className="text-link" onClick={() => setRetry((n) => n + 1)}>
            Reintentar
          </button>
        </p>
      ) : !data ? (
        <p role="status">Consultando tus ventas…</p>
      ) : (
        <>
          <div className="pro-stats">
            {[
              ["Ventas", data.sales_count],
              [
                "Ventas netas de productos",
                money(data.net_product_sales || 0, currency),
              ],
              [
                "Envíos cobrados",
                money(data.shipping_collected || 0, currency),
              ],
              [
                "Ticket promedio",
                money(data.average_order_value || 0, currency),
              ],
              ["Clientes", data.unique_customers || 0],
              ["Clientes nuevos", data.new_customers || 0],
              ["Clientes recurrentes", data.returning_customers || 0],
              [
                "Tasa de recompra",
                `${Number(data.repeat_customer_rate || 0).toFixed(1)}%`,
              ],
              [
                "Valor promedio por cliente",
                money(data.average_customer_value || 0, currency),
              ],
              [
                "Preparación promedio",
                `${Number(data.average_preparation_hours || 0).toFixed(1)} h`,
              ],
              [
                "Entrega promedio",
                `${Number(data.average_delivery_hours || 0).toFixed(1)} h`,
              ],
              [
                "Tasa de éxito",
                `${Number(data.success_rate || 0).toFixed(1)}%`,
              ],
              [
                "Tasa de reclamos",
                `${Number(data.claim_rate || 0).toFixed(1)}%`,
              ],
              [
                "Tasa de cancelación",
                `${Number(data.cancellation_rate || 0).toFixed(1)}%`,
              ],
              ["Reclamos", data.claim_count || 0],
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p>
            Conversión de solicitudes de compra:{" "}
            {Number(data.purchase_request_conversion_rate || 0).toFixed(1)}%.
            Los importes corresponden a operaciones registradas; Vendame no
            custodia estos pagos.
          </p>
          <div
            className="pro-chart"
            role="img"
            aria-label="Evolución de ventas"
          >
            {(data.series || []).map((point, i) => (
              <div
                key={i}
                title={`${point.label}: ${money(point.amount, currency)}`}
              >
                <span
                  style={{
                    height: `${Math.max(2, (100 * point.amount) / Math.max(1, ...data.series.map((p) => p.amount)))}%`,
                  }}
                />
                <small>{point.label}</small>
              </div>
            ))}
          </div>
          <div className="pro-form-grid">
            {[
              ["Productos más vendidos", data.top_products],
              ["Clientes destacados", data.top_customers],
              ["Modalidades de entrega", data.delivery_methods],
              ["Ciudades de envío", data.shipping_cities],
            ].map(([title, rows]) => (
              <section key={String(title)}>
                <h3>{String(title)}</h3>
                {((rows as Breakdown[]) || []).length ? (
                  <ul>
                    {(rows as Breakdown[]).map((row) => (
                      <li key={row.key}>
                        {row.label}: {row.count} · {money(row.amount, currency)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Aún no hay datos para este período.</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
