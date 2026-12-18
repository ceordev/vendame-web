"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Filter,
  Handshake,
  HeartHandshake,
  Lightbulb,
  MapPin,
  Minus,
  Package,
  PackageX,
  QrCode,
  Repeat,
  ShieldAlert,
  ShoppingBag,
  Star,
  Truck,
  Users,
  Wallet,
  XCircle,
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

type Insights = {
  funnel: {
    requests_created: number;
    requests_confirmed: number;
    requests_paid: number;
    orders_created: number;
    orders_completed: number;
  };
  cancellation_reasons: { label: string; role: string; count: number }[];
  payment_methods: { method: string; count: number }[];
  weekday_sales: { dow: number; count: number; amount: number }[];
  low_stock_products: { id: string; title: string; stock: number; price: number }[];
  stale_products: { id: string; title: string; stock: number; price: number; capital: number }[];
  claimed_products: { id: string; title: string; claim_count: number }[];
};

export type AnalyticsSection =
  | "summary"
  | "products"
  | "customers"
  | "logistics"
  | "conversion"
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

const weekdayShort = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const weekdayFull = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];
// Order Mon -> Sun for nicer chart display
const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];

function formatHours(value?: number) {
  const numeric = Number(value || 0);
  if (numeric <= 0) return "Sin datos";
  if (numeric >= 48) return `${(numeric / 24).toFixed(1)} d`;
  return `${numeric.toFixed(1)} h`;
}

function DeltaBadge({
  current,
  previous,
  invert = false,
  label = "vs. ant.",
}: {
  current: number;
  previous?: number | null;
  invert?: boolean;
  label?: string;
}) {
  if (previous === null || previous === undefined) return null;
  if (previous === 0 && current === 0) {
    return (
      <span className="ops-delta is-flat" title="Sin cambios frente al período anterior">
        <Minus size={11} aria-hidden="true" />
        0% {label}
      </span>
    );
  }
  if (previous === 0) {
    return (
      <span
        className={`ops-delta ${invert ? "is-down" : "is-up"}`}
        title="Sin registros en el período anterior"
      >
        <ArrowUpRight size={12} aria-hidden="true" />
        Nuevo
      </span>
    );
  }
  const diffPct = ((current - previous) / Math.abs(previous)) * 100;
  const rounded = Math.round(Math.abs(diffPct));
  const isUp = diffPct > 0.5;
  const isDown = diffPct < -0.5;
  const tone = !isUp && !isDown
    ? "is-flat"
    : (isUp && !invert) || (isDown && invert)
      ? "is-up"
      : "is-down";

  return (
    <span className={`ops-delta ${tone}`}>
      {isUp ? (
        <ArrowUpRight size={12} aria-hidden="true" />
      ) : isDown ? (
        <ArrowDownRight size={12} aria-hidden="true" />
      ) : (
        <Minus size={11} aria-hidden="true" />
      )}
      {isUp ? "+" : isDown ? "−" : ""}
      {rounded}% {label}
    </span>
  );
}

function BreakdownCard({
  title,
  subtitle,
  Icon,
  items,
  currency,
  showAmount = false,
  showShare = false,
  totalAmount = 0,
  emptyText = "Aún no hay datos en este período.",
}: {
  title: string;
  subtitle?: string;
  Icon: typeof Star;
  items: Breakdown[];
  currency: string;
  showAmount?: boolean;
  showShare?: boolean;
  totalAmount?: number;
  emptyText?: string;
}) {
  const rows = (items || []).slice(0, 6);
  const maxMetric = Math.max(
    1,
    ...rows.map((r) => (showAmount ? Number(r.amount || 0) : Number(r.count || 0))),
  );
  return (
    <article className="ops-v2-card">
      <div className="ops-v2-card-head">
        <div>
          <h3>
            <Icon size={17} aria-hidden="true" />
            {title}
          </h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {!rows.length ? (
        <p className="ops-empty">{emptyText}</p>
      ) : (
        <ul className="ops-v2-breakdown">
          {rows.map((row, idx) => {
            const val = showAmount ? Number(row.amount || 0) : Number(row.count || 0);
            const widthPct = Math.max(5, Math.min(100, (100 * val) / maxMetric));
            const sharePct =
              showShare && totalAmount > 0
                ? Math.round((Number(row.amount || 0) * 100) / totalAmount)
                : null;
            return (
              <li key={row.key || row.label || idx}>
                <div className="ops-v2-breakdown-row">
                  <div className="ops-v2-breakdown-label">
                    <span className="ops-rank-num">{idx + 1}</span>
                    <strong>{row.label || "Sin especificar"}</strong>
                    {sharePct !== null && (
                      <em className="ops-share-pill">{sharePct}%</em>
                    )}
                  </div>
                  <span className="ops-v2-breakdown-val">
                    {showAmount
                      ? `${money(Number(row.amount || 0), currency)} · ${row.count} uds.`
                      : `${row.count} ${row.count === 1 ? "pedido" : "pedidos"}`}
                  </span>
                </div>
                <div className="ops-v2-bar-track" aria-hidden="true">
                  <div
                    className={`ops-v2-bar-fill${idx === 0 ? " is-lead" : ""}`}
                    style={{ width: `${widthPct}%` }}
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

function getDateBounds(month: number, year: number): {
  start: string | null;
  end: string | null;
  prevPeriod: "month" | "year" | null;
  prevRefDate: string | null;
  compareLabel: string;
} {
  if (month === 0 && year === 0) {
    return { start: null, end: null, prevPeriod: null, prevRefDate: null, compareLabel: "" };
  }
  if (month === 0 && year > 0) {
    return {
      start: new Date(Date.UTC(year, 0, 1, 4, 0, 0)).toISOString(),
      end: new Date(Date.UTC(year + 1, 0, 1, 4, 0, 0)).toISOString(),
      prevPeriod: "year",
      prevRefDate: `${year - 1}-01-01`,
      compareLabel: `vs. ${year - 1}`,
    };
  }
  if (month > 0 && year > 0) {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    return {
      start: new Date(Date.UTC(year, month - 1, 1, 4, 0, 0)).toISOString(),
      end: new Date(Date.UTC(year, month, 1, 4, 0, 0)).toISOString(),
      prevPeriod: "month",
      prevRefDate: `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`,
      compareLabel: "vs. mes ant.",
    };
  }
  return { start: null, end: null, prevPeriod: null, prevRefDate: null, compareLabel: "" };
}

function paymentMethodMeta(code: string) {
  switch (code) {
    case "qr":
      return { label: "QR bancario", Icon: QrCode, tone: "violet" };
    case "bank_transfer":
      return { label: "Transferencia bancaria", Icon: CreditCard, tone: "blue" };
    case "cash":
      return { label: "Efectivo / contra entrega", Icon: Banknote, tone: "emerald" };
    default:
      return { label: code, Icon: Wallet, tone: "slate" };
  }
}

export function ProAnalytics({
  currency,
  section: rawSection = "summary",
}: {
  currency: string;
  section?: AnalyticsSection;
}) {
  const section = rawSection === "marketing" ? "conversion" : rawSection;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const prevMonthDate = new Date(currentYear, currentMonth - 2, 1);
  const prevMonthNum = prevMonthDate.getMonth() + 1;
  const prevMonthYear = prevMonthDate.getFullYear();

  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [chartMode, setChartMode] = useState<"amount" | "count">("amount");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [hoveredWeekday, setHoveredWeekday] = useState<{
    label: string;
    amount: number;
    count: number;
    x: number;
    y: number;
  } | null>(null);
  const [data, setData] = useState<Analytics | null>(null);
  const [prevData, setPrevData] = useState<Analytics | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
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
  const bounds = useMemo(
    () => getDateBounds(selectedMonth, selectedYear),
    [selectedMonth, selectedYear],
  );

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setPrevData(null);
    setError("");
    setHoveredIdx(null);
    void (async () => {
      try {
        await requirePro();
        const db = getSupabase()!;
        const [curRes, prevRes, insRes] = await Promise.all([
          db.rpc("get_seller_pro_analytics", {
            p_period: period,
            p_reference_date: referenceDate,
          }),
          bounds.prevPeriod && bounds.prevRefDate
            ? db.rpc("get_seller_pro_analytics", {
                p_period: bounds.prevPeriod,
                p_reference_date: bounds.prevRefDate,
              })
            : Promise.resolve({ data: null, error: null }),
          db.rpc("get_seller_pro_insights_v1", {
            p_start: bounds.start,
            p_end: bounds.end,
          }),
        ]);
        if (curRes.error || !curRes.data) throw new Error();
        if (!cancelled) {
          setData(curRes.data as Analytics);
          setPrevData(
            !prevRes.error && prevRes.data ? (prevRes.data as Analytics) : null,
          );
          if (!insRes.error && insRes.data) {
            setInsights(insRes.data as Insights);
          }
        }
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
  }, [period, referenceDate, bounds.start, bounds.end, bounds.prevPeriod, bounds.prevRefDate, retry]);

  const activePreset =
    selectedMonth === currentMonth && selectedYear === currentYear
      ? "this_month"
      : selectedMonth === prevMonthNum && selectedYear === prevMonthYear
        ? "prev_month"
        : selectedMonth === 0 && selectedYear === currentYear
          ? "this_year"
          : selectedMonth === 0 && selectedYear === 0
            ? "all"
            : "custom";

  // Build up to 3 automatic financial insights in plain Spanish
  const autoInsights = useMemo(() => {
    if (!data) return [];
    const list: {
      tone: "info" | "warn" | "success";
      text: string;
      href?: string;
      cta?: string;
    }[] = [];

    // 1. 80/20 product concentration
    const topProd = data.top_products?.[0];
    if (topProd && data.net_product_sales > 0 && (data.top_products?.length || 0) >= 2) {
      const share = Math.round((Number(topProd.amount || 0) * 100) / data.net_product_sales);
      if (share >= 55) {
        list.push({
          tone: "warn",
          text: `El ${share}% de tus ingresos depende de «${topProd.label}». Impulsa otros productos para reducir el riesgo.`,
          href: "/mi-tienda/productos",
          cta: "Ver catálogo",
        });
      }
    }

    // 2. Best weekday
    if (insights?.weekday_sales?.length) {
      const best = [...insights.weekday_sales].sort((a, b) => b.amount - a.amount)[0];
      if (best && best.count > 0) {
        list.push({
          tone: "success",
          text: `Tu mejor día para vender es el ${weekdayFull[best.dow]} (${money(best.amount, currency)} en ${best.count} ${best.count === 1 ? "venta" : "ventas"}). Ideal para lanzar ofertas.`,
        });
      }
    }

    // 3. Low stock alert
    const lowCount = insights?.low_stock_products?.length || 0;
    if (lowCount > 0) {
      list.push({
        tone: "warn",
        text: `Tienes ${lowCount} ${lowCount === 1 ? "producto" : "productos"} con 3 o menos unidades en stock. Revisa tu inventario antes de perder ventas.`,
        href: "/mi-tienda/productos?stock=low",
        cta: "Revisar stock",
      });
    } else if ((data.cancellation_rate || 0) >= 15) {
      list.push({
        tone: "warn",
        text: `Tu tasa de cancelación es de ${Number(data.cancellation_rate).toFixed(1)}%. Revisa los motivos en «Conversión y cobros».`,
      });
    } else if (data.sales_count > 0 && (data.success_rate || 0) >= 90) {
      list.push({
        tone: "success",
        text: `Excelente cumplimiento: ${Number(data.success_rate).toFixed(1)}% de tus ventas finalizaron con éxito en este período.`,
      });
    }

    return list.slice(0, 3);
  }, [data, insights, currency]);

  const series = data?.series || [];
  const chartValues = series.map((p) =>
    chartMode === "amount" ? Number(p.amount || 0) : Number(p.count || 0),
  );
  const chartMax = Math.max(1, ...chartValues);
  const chartAvg =
    chartValues.length > 0
      ? chartValues.reduce((a, b) => a + b, 0) / chartValues.length
      : 0;
  const chartAvgPct = Math.min(100, (chartAvg * 100) / chartMax);

  const weekdayMax = Math.max(
    1,
    ...(insights?.weekday_sales || []).map((w) => Number(w.amount || 0)),
  );
  const bestDow =
    insights?.weekday_sales && insights.weekday_sales.some((w) => w.count > 0)
      ? [...insights.weekday_sales].sort((a, b) => b.amount - a.amount)[0].dow
      : -1;

  return (
    <div className="ops-v2-wrap">
      {/* Unified Period Bar */}
      <div className="movements-period-bar ops-v2-period-bar">
        <div
          className="movements-period-presets"
          role="group"
          aria-label="Atajos de período"
        >
          {(
            [
              ["this_month", "Este mes", currentMonth, currentYear],
              ["prev_month", "Mes anterior", prevMonthNum, prevMonthYear],
              ["this_year", "Este año", 0, currentYear],
              ["all", "Todo", 0, 0],
            ] as const
          ).map(([key, label, m, y]) => (
            <button
              key={key}
              type="button"
              className={`movements-preset-btn${activePreset === key ? " is-active" : ""}`}
              onClick={() => {
                setSelectedMonth(m);
                setSelectedYear(y);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ops-v2-selects">
          <Calendar size={14} aria-hidden="true" />
          <select
            aria-label="Seleccionar mes"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
          >
            <option value={0}>Todos los meses</option>
            {months.slice(0, maxMonth).map((name, index) => (
              <option key={name} value={index + 1}>
                {name}
              </option>
            ))}
          </select>
          <span aria-hidden="true">·</span>
          <select
            aria-label="Seleccionar año"
            value={selectedYear}
            onChange={(e) => {
              const nextYear = Number(e.target.value);
              setSelectedYear(nextYear);
              if (nextYear === currentYear && selectedMonth > currentMonth) {
                setSelectedMonth(currentMonth);
              }
            }}
          >
            <option value={0}>Todos los años</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="empty-state">
          <p role="alert" className="field-error">
            {error}
          </p>
          <button
            type="button"
            className="button outlined small"
            onClick={() => setRetry((n) => n + 1)}
          >
            Reintentar
          </button>
        </div>
      ) : !data ? (
        <p role="status" className="loading">
          Consultando tus indicadores…
        </p>
      ) : section === "products" ? (
        <div className="ops-v2-stack">
          <BreakdownCard
            title="Top productos por ingresos"
            subtitle="Participación de cada artículo sobre las ventas netas del período."
            Icon={Star}
            items={data.top_products}
            currency={currency}
            showAmount
            showShare
            totalAmount={data.net_product_sales || 0}
          />

          <div className="ops-v2-radar-grid">
            <article className="ops-v2-card ops-radar-card is-rose">
              <div className="ops-v2-card-head">
                <div>
                  <h3>
                    <ShieldAlert size={17} aria-hidden="true" />
                    Con más reclamos
                  </h3>
                  <p>Revisa calidad, fotos o descripción.</p>
                </div>
              </div>
              {!(insights?.claimed_products || []).length ? (
                <p className="ops-radar-ok">
                  <CheckCircle2 size={15} /> Sin reclamos en este período.
                </p>
              ) : (
                <ul className="ops-radar-list">
                  {insights!.claimed_products.map((item) => (
                    <li key={item.id}>
                      <span>{item.title}</span>
                      <strong className="ops-radar-pill is-rose">
                        {item.claim_count}{" "}
                        {item.claim_count === 1 ? "reclamo" : "reclamos"}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="ops-v2-card ops-radar-card is-amber">
              <div className="ops-v2-card-head">
                <div>
                  <h3>
                    <AlertTriangle size={17} aria-hidden="true" />
                    Stock crítico (≤ 3)
                  </h3>
                  <p>Artículos próximos a agotarse.</p>
                </div>
                <Link href="/mi-tienda/productos?stock=low" className="text-link ops-mini-link">
                  Editar
                </Link>
              </div>
              {!(insights?.low_stock_products || []).length ? (
                <p className="ops-radar-ok">
                  <CheckCircle2 size={15} /> Todo tu stock está saludable.
                </p>
              ) : (
                <ul className="ops-radar-list">
                  {insights!.low_stock_products.map((item) => (
                    <li key={item.id}>
                      <span>{item.title}</span>
                      <strong
                        className={`ops-radar-pill ${item.stock === 0 ? "is-rose" : "is-amber"}`}
                      >
                        {item.stock === 0 ? "Agotado" : `${item.stock} uds.`}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="ops-v2-card ops-radar-card is-slate">
              <div className="ops-v2-card-head">
                <div>
                  <h3>
                    <PackageX size={17} aria-hidden="true" />
                    Sin ventas en el período
                  </h3>
                  <p>Capital inmovilizado (candidatos a oferta).</p>
                </div>
                <Link href="/mi-tienda/productos" className="text-link ops-mini-link">
                  Descontar
                </Link>
              </div>
              {!(insights?.stale_products || []).length ? (
                <p className="ops-radar-ok">
                  <CheckCircle2 size={15} /> Todos tus productos con stock tuvieron rotación.
                </p>
              ) : (
                <ul className="ops-radar-list">
                  {insights!.stale_products.map((item) => (
                    <li key={item.id}>
                      <div>
                        <span>{item.title}</span>
                        <small>{item.stock} uds. en stock</small>
                      </div>
                      <strong className="ops-radar-pill is-slate">
                        {money(item.capital, currency)}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </div>
        </div>
      ) : section === "customers" ? (
        <div className="ops-v2-stack">
          <div className="ops-v2-kpi-grid is-3">
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Clientes únicos</small>
                <span className="ops-v2-kpi-icon is-violet">
                  <Users size={16} />
                </span>
              </div>
              <strong>{data.unique_customers || 0}</strong>
              <div className="ops-v2-kpi-foot">
                <span>{data.new_customers || 0} nuevos</span>
                <DeltaBadge
                  current={data.unique_customers || 0}
                  previous={prevData?.unique_customers}
                  label={bounds.compareLabel}
                />
              </div>
            </article>
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Tasa de recompra</small>
                <span className="ops-v2-kpi-icon is-emerald">
                  <Repeat size={16} />
                </span>
              </div>
              <strong>{Number(data.repeat_customer_rate || 0).toFixed(1)}%</strong>
              <div className="ops-v2-kpi-foot">
                <span>{data.returning_customers || 0} recurrentes</span>
                <DeltaBadge
                  current={Number(data.repeat_customer_rate || 0)}
                  previous={prevData?.repeat_customer_rate}
                  label={bounds.compareLabel}
                />
              </div>
            </article>
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Valor por cliente</small>
                <span className="ops-v2-kpi-icon is-blue">
                  <HeartHandshake size={16} />
                </span>
              </div>
              <strong>{money(data.average_customer_value || 0, currency)}</strong>
              <div className="ops-v2-kpi-foot">
                <span>Promedio histórico activo</span>
              </div>
            </article>
          </div>

          {(data.unique_customers || 0) > 0 && (() => {
            const totalC = data.unique_customers || 1;
            const newPct = Math.round(((data.new_customers || 0) * 100) / totalC);
            const retPct = 100 - newPct;
            return (
              <article className="ops-v2-card">
                <div className="ops-v2-card-head">
                  <div>
                    <h3>Nuevos vs. recurrentes</h3>
                    <p>Balance entre adquisición y fidelización en el período.</p>
                  </div>
                </div>
                <div className="ops-split-bar" aria-hidden="true">
                  <span className="is-new" style={{ width: `${newPct}%` }} />
                  <span className="is-ret" style={{ width: `${retPct}%` }} />
                </div>
                <div className="ops-split-legend">
                  <span>
                    <i className="is-new" /> Nuevos: <strong>{data.new_customers || 0}</strong> ({newPct}%)
                  </span>
                  <span>
                    <i className="is-ret" /> Recurrentes: <strong>{data.returning_customers || 0}</strong> ({retPct}%)
                  </span>
                </div>
              </article>
            );
          })()}

          <BreakdownCard
            title="Clientes de mayor valor"
            subtitle="Compradores que más aportaron en el período."
            Icon={Award}
            items={data.top_customers}
            currency={currency}
            showAmount
          />
        </div>
      ) : section === "logistics" ? (
        <div className="ops-v2-stack">
          <div className="ops-v2-kpi-grid is-4">
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Preparación</small>
                <span className="ops-v2-kpi-icon is-violet">
                  <Package size={16} />
                </span>
              </div>
              <strong>{formatHours(data.average_preparation_hours)}</strong>
              <div className="ops-v2-kpi-foot">
                <span>{data.shipped_orders || 0} despachados</span>
              </div>
            </article>
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Tiempo de entrega</small>
                <span className="ops-v2-kpi-icon is-blue">
                  <Clock size={16} />
                </span>
              </div>
              <strong>{formatHours(data.average_delivery_hours)}</strong>
              <div className="ops-v2-kpi-foot">
                <span>Despacho a confirmación</span>
              </div>
            </article>
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Tasa de éxito</small>
                <span className="ops-v2-kpi-icon is-emerald">
                  <CheckCircle2 size={16} />
                </span>
              </div>
              <strong>{Number(data.success_rate || 0).toFixed(1)}%</strong>
              <div className="ops-v2-kpi-foot">
                <span>Completados sin reembolso</span>
              </div>
            </article>
            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Cancelaciones</small>
                <span className="ops-v2-kpi-icon is-rose">
                  <XCircle size={16} />
                </span>
              </div>
              <strong>{Number(data.cancellation_rate || 0).toFixed(1)}%</strong>
              <div className="ops-v2-kpi-foot">
                <span>Sobre pedidos del período</span>
                <DeltaBadge
                  current={Number(data.cancellation_rate || 0)}
                  previous={prevData?.cancellation_rate}
                  invert
                  label={bounds.compareLabel}
                />
              </div>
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
              title="Ciudades de destino"
              Icon={MapPin}
              items={data.shipping_cities}
              currency={currency}
            />
          </div>

          <article className="ops-v2-card">
            <div className="ops-v2-card-head">
              <div>
                <h3>
                  <Calendar size={17} aria-hidden="true" />
                  Ventas por día de la semana
                </h3>
                <p>
                  {bestDow >= 0
                    ? `Tu día pico es el ${weekdayFull[bestDow]}. Úsalo para promociones o lanzamientos.`
                    : "Aún no hay suficientes ventas para calcular el día pico."}
                </p>
              </div>
            </div>
            <div className="ops-weekday-chart">
              {weekdayOrder.map((dow) => {
                const row = insights?.weekday_sales?.find((w) => w.dow === dow) || {
                  dow,
                  count: 0,
                  amount: 0,
                };
                const hPct =
                  row.count > 0
                    ? Math.max(10, Math.round((row.amount * 100) / weekdayMax))
                    : 4;
                const isPeak = dow === bestDow && row.count > 0;
                return (
                  <div
                    key={dow}
                    className={`ops-weekday-col${isPeak ? " is-peak" : ""}${hoveredWeekday?.label === weekdayFull[dow] ? " is-hovered" : ""}`}
                    onMouseEnter={(e) =>
                      setHoveredWeekday({
                        label: weekdayFull[dow],
                        amount: row.amount,
                        count: row.count,
                        x: e.clientX,
                        y: e.clientY,
                      })
                    }
                    onMouseMove={(e) =>
                      setHoveredWeekday({
                        label: weekdayFull[dow],
                        amount: row.amount,
                        count: row.count,
                        x: e.clientX,
                        y: e.clientY,
                      })
                    }
                    onMouseLeave={() => setHoveredWeekday(null)}
                  >
                    <small className="ops-weekday-val">
                      {row.count > 0 ? row.count : ""}
                    </small>
                    <div className="ops-weekday-track">
                      <span style={{ height: `${hPct}%` }} />
                    </div>
                    <small>{weekdayShort[dow]}</small>
                  </div>
                );
              })}
            </div>
          </article>
        </div>
      ) : section === "conversion" ? (
        <div className="ops-v2-stack">
          <article className="ops-v2-card">
            <div className="ops-v2-card-head">
              <div>
                <h3>
                  <Filter size={17} aria-hidden="true" />
                  Embudo de conversión real
                </h3>
                <p>
                  Cuántas órdenes de compra avanzan desde la solicitud hasta el
                  pedido completado.
                </p>
              </div>
            </div>
            {(() => {
              const f = insights?.funnel || {
                requests_created: 0,
                requests_confirmed: 0,
                requests_paid: 0,
                orders_created: 0,
                orders_completed: 0,
              };
              const top = Math.max(1, f.requests_created, f.orders_created);
              const steps = [
                { label: "Órdenes creadas", value: f.requests_created, tone: "s1" },
                { label: "Confirmadas por tu tienda", value: f.requests_confirmed, tone: "s2" },
                { label: "Marcadas como pagadas", value: f.requests_paid, tone: "s3" },
                { label: "Pedidos completados", value: f.orders_completed, tone: "s4" },
              ];
              return (
                <div className="ops-funnel-list">
                  {steps.map((step, i) => {
                    const widthPct = Math.max(
                      step.value > 0 ? 12 : 4,
                      Math.round((step.value * 100) / top),
                    );
                    const prevVal = i > 0 ? steps[i - 1].value : step.value;
                    const stepPct =
                      i > 0 && prevVal > 0
                        ? Math.round((step.value * 100) / prevVal)
                        : null;
                    return (
                      <div className="ops-funnel-row" key={step.label}>
                        <div className="ops-funnel-meta">
                          <strong>{step.label}</strong>
                          <span>
                            <b>{step.value}</b>
                            {stepPct !== null && (
                              <em>{stepPct}% del paso ant.</em>
                            )}
                          </span>
                        </div>
                        <div className="ops-funnel-track">
                          <div
                            className={`ops-funnel-fill ${step.tone}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </article>

          <div className="ops-two-col">
            <article className="ops-v2-card">
              <div className="ops-v2-card-head">
                <div>
                  <h3>
                    <XCircle size={17} aria-hidden="true" />
                    Por qué se cerraron órdenes
                  </h3>
                  <p>Motivos registrados al cancelar antes de pagar.</p>
                </div>
              </div>
              {!(insights?.cancellation_reasons || []).length ? (
                <p className="ops-radar-ok">
                  <CheckCircle2 size={15} /> Sin órdenes canceladas en este período.
                </p>
              ) : (
                <ul className="ops-radar-list">
                  {insights!.cancellation_reasons.map((r, i) => (
                    <li key={`${r.label}-${i}`}>
                      <div>
                        <span>{r.label}</span>
                        <small>
                          Cerrado por{" "}
                          {r.role === "buyer"
                            ? "cliente"
                            : r.role === "seller"
                              ? "vendedor"
                              : "usuario"}
                        </small>
                      </div>
                      <strong className="ops-radar-pill is-slate">
                        {r.count}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="ops-v2-card">
              <div className="ops-v2-card-head">
                <div>
                  <h3>
                    <Wallet size={17} aria-hidden="true" />
                    Métodos de pago preferidos
                  </h3>
                  <p>Cómo eligen pagarte tus compradores.</p>
                </div>
              </div>
              {!(insights?.payment_methods || []).length ? (
                <p className="ops-empty">
                  Aún no hay pagos registrados con método en este período.
                </p>
              ) : (() => {
                const totalPm = insights!.payment_methods.reduce(
                  (a, b) => a + b.count,
                  0,
                );
                return (
                  <ul className="ops-v2-breakdown">
                    {insights!.payment_methods.map((pm) => {
                      const meta = paymentMethodMeta(pm.method);
                      const pct = Math.round((pm.count * 100) / Math.max(1, totalPm));
                      const Icon = meta.Icon;
                      return (
                        <li key={pm.method}>
                          <div className="ops-v2-breakdown-row">
                            <div className="ops-v2-breakdown-label">
                              <Icon size={15} aria-hidden="true" />
                              <strong>{meta.label}</strong>
                            </div>
                            <span className="ops-v2-breakdown-val">
                              {pm.count} ({pct}%)
                            </span>
                          </div>
                          <div className="ops-v2-bar-track" aria-hidden="true">
                            <div
                              className="ops-v2-bar-fill is-lead"
                              style={{ width: `${Math.max(8, pct)}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                );
              })()}
            </article>
          </div>
        </div>
      ) : (
        /* TAB 1: RESUMEN EJECUTIVO */
        <div className="ops-v2-stack">
          <div className="ops-v2-kpi-grid is-4">
            <article className="ops-v2-kpi is-featured">
              <div className="ops-v2-kpi-top">
                <small>Ventas netas</small>
                <span className="ops-v2-kpi-icon is-violet">
                  <Wallet size={16} />
                </span>
              </div>
              <strong>{money(data.net_product_sales || 0, currency)}</strong>
              <div className="ops-v2-kpi-foot">
                <span>{data.sales_count || 0} ventas</span>
                <DeltaBadge
                  current={Number(data.net_product_sales || 0)}
                  previous={prevData?.net_product_sales}
                  label={bounds.compareLabel}
                />
              </div>
            </article>

            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Ticket promedio</small>
                <span className="ops-v2-kpi-icon is-blue">
                  <ShoppingBag size={16} />
                </span>
              </div>
              <strong>{money(data.average_order_value || 0, currency)}</strong>
              <div className="ops-v2-kpi-foot">
                <span>Por pedido</span>
                <DeltaBadge
                  current={Number(data.average_order_value || 0)}
                  previous={prevData?.average_order_value}
                  label={bounds.compareLabel}
                />
              </div>
            </article>

            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Órdenes convertidas</small>
                <span className="ops-v2-kpi-icon is-emerald">
                  <Handshake size={16} />
                </span>
              </div>
              <strong>
                {Number(data.purchase_request_conversion_rate || 0).toFixed(1)}%
              </strong>
              <div className="ops-v2-kpi-foot">
                <span>
                  {data.converted_purchase_requests || 0} de{" "}
                  {data.purchase_requests || 0}
                </span>
                <DeltaBadge
                  current={Number(data.purchase_request_conversion_rate || 0)}
                  previous={prevData?.purchase_request_conversion_rate}
                  label={bounds.compareLabel}
                />
              </div>
            </article>

            <article className="ops-v2-kpi">
              <div className="ops-v2-kpi-top">
                <small>Recompra</small>
                <span className="ops-v2-kpi-icon is-amber">
                  <Repeat size={16} />
                </span>
              </div>
              <strong>
                {Number(data.repeat_customer_rate || 0).toFixed(1)}%
              </strong>
              <div className="ops-v2-kpi-foot">
                <span>{data.returning_customers || 0} recurrentes</span>
                <DeltaBadge
                  current={Number(data.repeat_customer_rate || 0)}
                  previous={prevData?.repeat_customer_rate}
                  label={bounds.compareLabel}
                />
              </div>
            </article>
          </div>

          {autoInsights.length > 0 && (
            <div className="ops-insights-strip" aria-label="Hallazgos automáticos">
              {autoInsights.map((ins, i) => (
                <div key={i} className={`ops-insight-pill is-${ins.tone}`}>
                  <Lightbulb size={15} aria-hidden="true" />
                  <div className="ops-insight-body">
                    <span>{ins.text}</span>
                    {ins.href && ins.cta && (
                      <Link href={ins.href} className="ops-insight-link">
                        {ins.cta} <ArrowUpRight size={13} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <article className="ops-v2-card ops-v2-chart-card">
            <div className="ops-v2-chart-head">
              <div>
                <h3>
                  Evolución ·{" "}
                  {chartMode === "amount"
                    ? money(data.net_product_sales || 0, currency)
                    : `${data.sales_count || 0} ventas`}
                </h3>
                <p>
                  Ingreso neto de productos en el período. El envío se coordina
                  aparte con el comprador.
                </p>
              </div>
              <div className="ops-v2-chart-controls">
                <div className="ops-mode-toggle" role="group" aria-label="Métrica del gráfico">
                  <button
                    type="button"
                    className={chartMode === "amount" ? "is-active" : ""}
                    onClick={() => setChartMode("amount")}
                  >
                    Ingresos
                  </button>
                  <button
                    type="button"
                    className={chartMode === "count" ? "is-active" : ""}
                    onClick={() => setChartMode("count")}
                  >
                    Pedidos
                  </button>
                </div>
              </div>
            </div>

            <div className="ops-v2-badges-row">
              <span className="ops-stat-chip is-success">
                Éxito: {Number(data.success_rate || 0).toFixed(1)}%
              </span>
              <span className="ops-stat-chip is-slate">
                Cancelaciones: {Number(data.cancellation_rate || 0).toFixed(1)}%
              </span>
              <span className="ops-stat-chip is-violet">
                Reclamos: {data.claim_count || 0}
              </span>
              {chartValues.length > 0 && (
                <span className="ops-stat-chip is-muted">
                  Promedio:{" "}
                  {chartMode === "amount"
                    ? money(chartAvg, currency)
                    : `${chartAvg.toFixed(1)}`}
                </span>
              )}
            </div>

            {series.length > 0 ? (
              <div className="ops-v2-chart-stage">
                {chartAvg > 0 && (
                  <div
                    className="ops-v2-avg-line"
                    style={{ bottom: `calc(28px + ${chartAvgPct}% * 0.82)` }}
                    aria-hidden="true"
                  >
                    <span>Prom.</span>
                  </div>
                )}
                <div
                  className="ops-v2-bars"
                  role="img"
                  aria-label="Gráfico de evolución de ventas"
                >
                  {series.map((point, i) => {
                    const val = chartValues[i];
                    const hPct = val > 0 ? Math.max(5, (val * 100) / chartMax) : 1.5;
                    const isHovered = hoveredIdx === i;
                    return (
                      <div
                        key={i}
                        className={`ops-v2-bar-col${isHovered ? " is-hovered" : ""}`}
                        onMouseEnter={(e) => {
                          setHoveredIdx(i);
                          setTooltipPos({ x: e.clientX, y: e.clientY });
                        }}
                        onMouseMove={(e) => {
                          setHoveredIdx(i);
                          setTooltipPos({ x: e.clientX, y: e.clientY });
                        }}
                        onMouseLeave={() => {
                          setHoveredIdx(null);
                          setTooltipPos(null);
                        }}
                        onFocus={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setHoveredIdx(i);
                          setTooltipPos({ x: r.left + r.width / 2, y: r.top });
                        }}
                        onBlur={() => {
                          setHoveredIdx(null);
                          setTooltipPos(null);
                        }}
                        tabIndex={0}
                      >
                        <div className="ops-v2-bar-well">
                          <span
                            className={val > 0 ? "has-val" : ""}
                            style={{ height: `${hPct}%` }}
                          />
                        </div>
                        <small>{point.label}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="ops-empty">
                Aún no hay ventas registradas en este período.
              </p>
            )}
          </article>

          <div className="ops-summary-footer">
            <p className="field-hint">
              Los importes corresponden a operaciones registradas; Véndame no
              custodia estos pagos.
            </p>
            <Link href="/mi-tienda/movimientos" className="text-link">
              Ver extracto de movimientos <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      )}
      {hoveredIdx !== null && tooltipPos && series[hoveredIdx] && (
        <div
          className="ops-v2-tooltip ops-v2-tooltip-fixed"
          role="tooltip"
          style={{
            left: `${Math.min(tooltipPos.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1200) - 180)}px`,
            top: `${Math.max(12, tooltipPos.y - 16)}px`,
          }}
        >
          <strong>{series[hoveredIdx].label}</strong>
          <span>{money(Number(series[hoveredIdx].amount || 0), currency)}</span>
          <small>
            {series[hoveredIdx].count}{" "}
            {series[hoveredIdx].count === 1 ? "venta" : "ventas"}
          </small>
        </div>
      )}
      {hoveredWeekday && (
        <div
          className="ops-v2-tooltip ops-v2-tooltip-fixed"
          role="tooltip"
          style={{
            left: `${Math.min(hoveredWeekday.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1200) - 180)}px`,
            top: `${Math.max(12, hoveredWeekday.y - 16)}px`,
          }}
        >
          <strong style={{ textTransform: "capitalize" }}>
            {hoveredWeekday.label}
          </strong>
          <span>{money(Number(hoveredWeekday.amount || 0), currency)}</span>
          <small>
            {hoveredWeekday.count}{" "}
            {hoveredWeekday.count === 1 ? "venta" : "ventas"}
          </small>
        </div>
      )}
    </div>
  );
}
