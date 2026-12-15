"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  Clock,
  Filter,
  Handshake,
  HeartHandshake,
  MapPin,
  Megaphone,
  Network,
  Package,
  Repeat,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  Users,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
import { money } from "@/lib/types";

type Breakdown = {
  key: string;
  label: string;
  amount: number;
  count: number;
  percentage?: number;
};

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
  shipped_orders?: number;
  average_preparation_hours: number;
  average_delivery_hours: number;
  claim_rate: number;
  cancellation_rate: number;
  success_rate: number;
  claim_count: number;
  purchase_requests?: number;
  converted_purchase_requests?: number;
  purchase_request_conversion_rate: number;
  series: { label: string; amount: number; count: number }[];
  top_products: Breakdown[];
  top_customers: Breakdown[];
  delivery_methods: Breakdown[];
  shipping_cities: Breakdown[];
};

export type AnalyticsSection =
  | "summary"
  | "products"
  | "customers"
  | "logistics"
  | "marketing";

const months = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function formatHours(value?: number) {
  const numeric = Number(value || 0);
  return numeric <= 0 ? "Sin datos" : `${numeric.toFixed(1)} h`;
}

function BreakdownCard({
  title,
  Icon,
  items,
  currency,
  showAmount = false,
}: {
  title: string;
  Icon: typeof Star;
  items: Breakdown[];
  currency: string;
  showAmount?: boolean;
}) {
  const rows = (items || []).slice(0, 5);
  const maxMetric = Math.max(
    1,
    ...rows.map((r) => (showAmount ? Number(r.amount || 0) : Number(r.count || 0))),
  );
  return (
    <article className="ops-card">
      <div className="ops-card-head">
        <Icon size={18} aria-hidden="true" />
        <h3>{title}</h3>
      </div>
      {!rows.length ? (
        <p className="ops-empty">Aún no hay datos en este período.</p>
      ) : (
        <ul className="ops-breakdown-list">
          {rows.map((row) => {
            const pct =
              typeof row.percentage === "number"
                ? Math.max(0, Math.min(100, row.percentage))
                : Math.max(
                    0,
                    Math.min(
                      100,
                      (100 *
                        (showAmount
                          ? Number(row.amount || 0)
                          : Number(row.count || 0))) /
                        maxMetric,
                    ),
                  );
            return (
              <li key={row.key || row.label}>
                <div className="ops-breakdown-row">
                  <strong>{row.label || "Sin especificar"}</strong>
                  <span>
                    {showAmount
                      ? `${money(Number(row.amount || 0), currency)} · ${row.count} uds.`
                      : `${row.count} pedido(s)`}
                  </span>
                </div>
                <div className="ops-bar-track" aria-hidden="true">
                  <div
                    className="ops-bar-fill"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

export function ProAnalytics({
  currency,
  section = "summary",
}: {
  currency: string;
  section?: AnalyticsSection;
}) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  const years = Array.from({ length: 6 }, (_, i) => currentYear - i);
  const maxMonth = selectedYear === currentYear ? currentMonth : 12;

  const period =
    selectedMonth === 0 && selectedYear === 0
      ? "all"
      : selectedMonth === 0
        ? "year"
        : selectedYear === 0
          ? "monthAcrossYears"
          : "month";

  const referenceYear = selectedYear || currentYear;
  const referenceMonth = selectedMonth || 1;
  const referenceDate = `${referenceYear}-${String(referenceMonth).padStart(2, "0")}-01`;

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError("");
    void (async () => {
      try {
        await requirePro();
        const result = await getSupabase()!.rpc("get_seller_pro_analytics", {
          p_period: period,
          p_reference_date: referenceDate,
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
  }, [period, referenceDate, retry]);

  if (section === "marketing") {
    return (
      <section className="content-card form-stack ops-section">
        <header className="ops-section-intro">
          <h2>Marketing · Próximamente</h2>
          <p>Nuevas herramientas para entender y hacer crecer tus ventas.</p>
        </header>
        <article className="ops-card ops-coming-soon">
          <div className="ops-card-head">
            <Sparkles size={18} aria-hidden="true" />
            <h3>Lo que viene</h3>
          </div>
          <ul className="ops-coming-list">
            <li>
              <Filter size={18} aria-hidden="true" />
              <span>Embudo de productos y conversión</span>
            </li>
            <li>
              <Network size={18} aria-hidden="true" />
              <span>Rendimiento por canales</span>
            </li>
            <li>
              <Megaphone size={18} aria-hidden="true" />
              <span>Campañas y retorno publicitario</span>
            </li>
          </ul>
        </article>
      </section>
    );
  }

  const heading =
    section === "products"
      ? {
          title: "Rendimiento de productos",
          subtitle:
            "Ticket promedio y ranking por unidades e ingresos del período.",
        }
      : section === "customers"
        ? {
            title: "Clientes",
            subtitle:
              "Adquisición, recompra y valor acumulado de quienes compraron en el período.",
          }
        : section === "logistics"
          ? {
              title: "Logística y cobertura",
              subtitle:
                "Velocidad de despacho, entrega, métodos utilizados y destinos.",
            }
          : {
              title: "Rendimiento comercial",
              subtitle:
                "Vista general del período con evolución de ventas e indicadores clave.",
            };

  return (
    <section className="content-card form-stack ops-section">
      <div className="ops-top-bar">
        <header className="ops-section-intro">
          <h2>{heading.title}</h2>
          <p>{heading.subtitle}</p>
        </header>
        <div className="ops-date-filters" aria-label="Filtro de período">
          <label>
            Mes
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
            >
              <option value={0}>Todos</option>
              {months.slice(0, maxMonth).map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Año
            <select
              value={selectedYear}
              onChange={(e) => {
                const nextYear = Number(e.target.value);
                setSelectedYear(nextYear);
                if (nextYear === currentYear && selectedMonth > currentMonth) {
                  setSelectedMonth(currentMonth);
                }
              }}
            >
              <option value={0}>Todos</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error ? (
        <p role="alert" className="field-error">
          {error}{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => setRetry((n) => n + 1)}
          >
            Reintentar
          </button>
        </p>
      ) : !data ? (
        <p role="status" className="loading">
          Consultando tus ventas…
        </p>
      ) : section === "products" ? (
        <div className="ops-stack">
          <article className="ops-card ops-highlight-card">
            <div className="ops-card-head">
              <ShoppingBag size={18} aria-hidden="true" />
              <h3>Ticket promedio</h3>
            </div>
            <strong className="ops-big-value">
              {money(data.average_order_value || 0, currency)}
            </strong>
            <p className="field-hint">
              Productos menos descuentos ÷ pedidos; no incluye envío ni ajustes
              posteriores.
            </p>
          </article>

          <BreakdownCard
            title="Top productos"
            Icon={Star}
            items={data.top_products}
            currency={currency}
            showAmount
          />

          <div className="ops-kpi-grid">
            <article className="ops-kpi-card">
              <Handshake size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>
                {Number(data.purchase_request_conversion_rate || 0).toFixed(1)}%
              </strong>
              <span>Órdenes de compra</span>
              <small>
                {data.converted_purchase_requests || 0} de{" "}
                {data.purchase_requests || 0} convertidas
              </small>
            </article>
          </div>
        </div>
      ) : section === "customers" ? (
        <div className="ops-stack">
          <div className="ops-kpi-grid ops-kpi-grid-3">
            <article className="ops-kpi-card">
              <Users size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>{data.unique_customers || 0}</strong>
              <span>Clientes únicos</span>
              <small>{data.new_customers || 0} nuevos</small>
            </article>
            <article className="ops-kpi-card">
              <Repeat size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>{data.returning_customers || 0}</strong>
              <span>Recurrentes</span>
              <small>
                {Number(data.repeat_customer_rate || 0).toFixed(1)}% recompra
              </small>
            </article>
            <article className="ops-kpi-card">
              <HeartHandshake
                size={20}
                className="ops-kpi-icon"
                aria-hidden="true"
              />
              <strong>{money(data.average_customer_value || 0, currency)}</strong>
              <span>Valor promedio</span>
              <small>Valor histórico por cliente activo</small>
            </article>
          </div>

          <BreakdownCard
            title="Clientes de mayor valor"
            Icon={Award}
            items={data.top_customers}
            currency={currency}
            showAmount
          />
        </div>
      ) : section === "logistics" ? (
        <div className="ops-stack">
          <div className="ops-kpi-grid">
            <article className="ops-kpi-card">
              <Package size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>{formatHours(data.average_preparation_hours)}</strong>
              <span>Preparación</span>
              <small>{data.shipped_orders || 0} despachados</small>
            </article>
            <article className="ops-kpi-card">
              <Clock size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>{formatHours(data.average_delivery_hours)}</strong>
              <span>Entrega</span>
              <small>Desde despacho a entrega</small>
            </article>
          </div>

          <div className="ops-two-col">
            <BreakdownCard
              title="Métodos de entrega"
              Icon={Truck}
              items={data.delivery_methods}
              currency={currency}
            />
            <BreakdownCard
              title="Ciudades de envío"
              Icon={MapPin}
              items={data.shipping_cities}
              currency={currency}
            />
          </div>
        </div>
      ) : (
        <div className="ops-stack">
          <div className="ops-kpi-grid ops-kpi-grid-4">
            <article className="ops-kpi-card">
              <ShoppingBag
                size={20}
                className="ops-kpi-icon"
                aria-hidden="true"
              />
              <strong>{money(data.average_order_value || 0, currency)}</strong>
              <span>Ticket promedio</span>
              <small>{data.sales_count || 0} ventas analizadas</small>
            </article>
            <article className="ops-kpi-card">
              <Repeat size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>
                {Number(data.repeat_customer_rate || 0).toFixed(1)}%
              </strong>
              <span>Recompra</span>
              <small>{data.returning_customers || 0} recurrentes</small>
            </article>
            <article className="ops-kpi-card">
              <Package size={20} className="ops-kpi-icon" aria-hidden="true" />
              <strong>{formatHours(data.average_preparation_hours)}</strong>
              <span>Preparación</span>
              <small>{data.shipped_orders || 0} despachados</small>
            </article>
            <article className="ops-kpi-card">
              <Handshake
                size={20}
                className="ops-kpi-icon"
                aria-hidden="true"
              />
              <strong>
                {Number(data.purchase_request_conversion_rate || 0).toFixed(1)}%
              </strong>
              <span>Órdenes convertidas</span>
              <small>
                {data.converted_purchase_requests || 0} de{" "}
                {data.purchase_requests || 0}
              </small>
            </article>
          </div>

          <article className="ops-card">
            <div className="ops-evolution-head">
              <div>
                <h3>
                  Evolución · {money(data.net_product_sales || 0, currency)}
                </h3>
                <p className="field-hint">
                  Ingreso neto de productos; los envíos cobrados (
                  {money(data.shipping_collected || 0, currency)}) se informan
                  aparte.
                </p>
              </div>
              <div className="ops-inline-badges">
                <span>
                  Éxito: {Number(data.success_rate || 0).toFixed(1)}%
                </span>
                <span>Reclamos: {data.claim_count || 0}</span>
              </div>
            </div>
            {(data.series || []).length ? (
              <div
                className="pro-chart"
                role="img"
                aria-label="Evolución de ventas"
              >
                {(data.series || []).map((point, i) => (
                  <div
                    key={i}
                    title={`${point.label}: ${money(point.amount, currency)} (${point.count} ventas)`}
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
            ) : (
              <p className="ops-empty">
                Aún no hay ventas registradas en este período.
              </p>
            )}
          </article>

          <div className="ops-summary-footer">
            <p className="field-hint">
              Los importes corresponden a operaciones registradas; Vendame no
              custodia estos pagos.
            </p>
            <Link href="/mi-tienda/movimientos" className="text-link">
              Ver movimientos del período <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
