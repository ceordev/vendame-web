"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock3,
  Crown,
  Download,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { proIsActive, type ProAccess } from "@/lib/pro-access";
import { money } from "@/lib/types";
import { useShop } from "./providers";

type Movement = {
  id: string;
  order_id: string;
  type?: string;
  title: string;
  product_title: string;
  occurred_at: string;
  amount?: number | null;
  product_amount?: number | null;
  shipping_amount?: number | null;
  detail: string;
};

type Summary = {
  sales_count: number;
  has_more: boolean;
  movements: Movement[];
};

type MovementFilter =
  | "all"
  | "completed"
  | "pending"
  | "cancelled"
  | "claim_closed"
  | "claim_open"
  | "return"
  | "refund";

type PeriodPreset = "today" | "7d" | "30d" | "month" | "year" | "all";

function pctLabel(part: number, total: number): string {
  if (!total || total <= 0) return "0%";
  const value = (part * 100) / total;
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

function currencySymbol(code: string): string {
  if (code === "BOB") return "Bs";
  if (code === "PEN") return "S/";
  if (code === "USD") return "$";
  if (code === "CLP" || code === "COP" || code === "ARS") return "$";
  return code;
}

function matchesDateFilter(
  occurredAt: string,
  preset: PeriodPreset,
  customFrom: string,
  customTo: string,
): boolean {
  const date = new Date(occurredAt);
  if (Number.isNaN(date.getTime())) return true;
  if (customFrom || customTo) {
    if (customFrom) {
      const start = new Date(`${customFrom}T00:00:00`);
      if (!Number.isNaN(start.getTime()) && date < start) return false;
    }
    if (customTo) {
      const end = new Date(`${customTo}T23:59:59.999`);
      if (!Number.isNaN(end.getTime()) && date > end) return false;
    }
    return true;
  }
  if (preset === "all") return true;
  const now = new Date();
  if (preset === "today") {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }
  if (preset === "7d") {
    return now.getTime() - date.getTime() <= 7 * 24 * 60 * 60 * 1000;
  }
  if (preset === "30d") {
    return now.getTime() - date.getTime() <= 30 * 24 * 60 * 60 * 1000;
  }
  if (preset === "month") {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth()
    );
  }
  return date.getFullYear() === now.getFullYear();
}

function classifyMovement(m: Movement): {
  kind: Exclude<MovementFilter, "all">;
  tone: "success" | "pending" | "cancelled" | "resolved" | "alert" | "refund";
  badge: string;
  prefix: string;
  hasAmount: boolean;
  signedAmount: number;
} {
  const type = m.type || "";
  const title = (m.title || "").toLowerCase();
  const amt = Number(m.amount ?? 0);
  const hasMonetaryValue = m.amount !== null && m.amount !== undefined && amt > 0;

  if (type === "claim_opened" || (!type && title.includes("reclamo abierto"))) {
    return {
      kind: "claim_open",
      tone: "alert",
      badge: "En disputa",
      prefix: "",
      hasAmount: false,
      signedAmount: 0,
    };
  }
  if (type === "claim_closed" || (!type && title.includes("reclamo cerrado"))) {
    return {
      kind: "claim_closed",
      tone: "resolved",
      badge: "Resuelto",
      prefix: "",
      hasAmount: false,
      signedAmount: 0,
    };
  }
  if (type === "return_registered" || (!type && title.includes("devolución"))) {
    return {
      kind: "return",
      tone: "resolved",
      badge: "Devolución",
      prefix: "",
      hasAmount: false,
      signedAmount: 0,
    };
  }
  if (
    type === "sale_refunded" ||
    type === "refund_partial" ||
    (!type && title.includes("reembols"))
  ) {
    return {
      kind: "refund",
      tone: "refund",
      badge: type === "refund_partial" ? "Reembolso parcial" : "Reembolso",
      prefix: "−",
      hasAmount: hasMonetaryValue,
      signedAmount: hasMonetaryValue ? -amt : 0,
    };
  }
  if (type === "sale_cancelled" || (!type && title.includes("cancel"))) {
    return {
      kind: "cancelled",
      tone: "cancelled",
      badge: "Cancelado",
      prefix: "",
      hasAmount: false,
      signedAmount: 0,
    };
  }
  if (type === "sale_completed" || (!type && title.includes("completad"))) {
    return {
      kind: "completed",
      tone: "success",
      badge: "Completado",
      prefix: "+",
      hasAmount: m.amount !== null && m.amount !== undefined,
      signedAmount: amt,
    };
  }
  return {
    kind: "pending",
    tone: "pending",
    badge: "En proceso",
    prefix: "",
    hasAmount: m.amount !== null && m.amount !== undefined,
    signedAmount: amt,
  };
}

function csvEscape(value: unknown): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function CommercialMovements() {
  const workspace = usePathname().startsWith("/mi-tienda");
  const { user, ready } = useShop();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [proAccess, setProAccess] = useState<ProAccess | null>(null);
  const [currency, setCurrency] = useState("BOB");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [period, setPeriod] = useState<PeriodPreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(
    async (before?: Movement, force = false) => {
      if (!user) return;
      setLoading(true);
      setError("");
      try {
        const db = getSupabase()!;
        const [store, proRes] = await Promise.all([
          db
            .from("stores")
            .select("currency_code")
            .eq("owner_id", user.id)
            .maybeSingle(),
          before ? Promise.resolve({ data: null, error: null }) : db.rpc("get_my_seller_pro_access"),
        ]);
        if (store.error || !store.data) throw new Error();
        setCurrency(store.data.currency_code);
        if (!before && !proRes.error && proRes.data) {
          setProAccess(proRes.data as ProAccess);
        }
        const { data, error } = await db.rpc(
          "get_seller_commercial_summary_page",
          {
            p_limit: 100,
            p_force: force,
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

  const hasCustomRange = Boolean(customFrom || customTo);

  const periodMovements = useMemo(() => {
    const list = summary?.movements || [];
    return list.filter((m) =>
      matchesDateFilter(m.occurred_at, period, customFrom, customTo),
    );
  }, [summary?.movements, period, customFrom, customTo]);

  const counts = useMemo(() => {
    const acc = {
      all: periodMovements.length,
      completed: 0,
      pending: 0,
      cancelled: 0,
      claim_closed: 0,
      claim_open: 0,
      return: 0,
      refund: 0,
    };
    for (const m of periodMovements) {
      acc[classifyMovement(m).kind] += 1;
    }
    return acc;
  }, [periodMovements]);

  const finance = useMemo(() => {
    let grossSales = 0;
    let fullRefundAmount = 0;
    let fullRefundCount = 0;
    let partialRefundAmount = 0;
    let partialRefundCount = 0;
    const fullRefundOrderIds = new Set<string>();
    const closedClaimOrderIds = new Set<string>();
    let openClaims = 0;
    let closedClaims = 0;
    let returnsCount = 0;

    for (const m of periodMovements) {
      const type = m.type || "";
      const prodVal = Number(m.product_amount ?? m.amount ?? 0);
      const amt = Number(m.amount ?? 0);
      if (
        type === "sale_completed" ||
        type === "sale_in_progress" ||
        type === "sale_refunded"
      ) {
        grossSales += prodVal;
      }
      if (type === "sale_refunded") {
        fullRefundAmount += amt > 0 ? amt : prodVal;
        fullRefundCount += 1;
        if (m.order_id) fullRefundOrderIds.add(m.order_id);
      } else if (type === "refund_partial") {
        partialRefundAmount += amt;
        partialRefundCount += 1;
      } else if (type === "claim_opened") {
        openClaims += 1;
      } else if (type === "claim_closed") {
        closedClaims += 1;
        if (m.order_id) closedClaimOrderIds.add(m.order_id);
      } else if (type === "return_registered") {
        returnsCount += 1;
      }
    }

    const totalRefunds = fullRefundAmount + partialRefundAmount;
    const netIncome = Math.max(0, grossSales - totalRefunds);
    const retentionPct = grossSales > 0 ? (netIncome * 100) / grossSales : null;
    const refundPct = grossSales > 0 ? (totalRefunds * 100) / grossSales : 0;

    const totalClaims = openClaims + closedClaims;
    let savedClaims = 0;
    for (const oid of closedClaimOrderIds) {
      if (!fullRefundOrderIds.has(oid)) savedClaims += 1;
    }

    return {
      grossSales,
      netIncome,
      totalRefunds,
      fullRefundCount,
      partialRefundCount,
      retentionPct,
      refundPct,
      openClaims,
      closedClaims,
      totalClaims,
      savedClaims,
      returnsCount,
    };
  }, [periodMovements]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return periodMovements.filter((m) => {
      if (filter !== "all" && classifyMovement(m).kind !== filter) return false;
      if (!q) return true;
      return (
        (m.title || "").toLowerCase().includes(q) ||
        (m.product_title || "").toLowerCase().includes(q) ||
        (m.detail || "").toLowerCase().includes(q) ||
        (m.order_id || "").toLowerCase().includes(q)
      );
    });
  }, [periodMovements, filter, query]);

  const filteredBalance = useMemo(() => {
    let hasMoney = false;
    let sum = 0;
    for (const m of filtered) {
      const meta = classifyMovement(m);
      if (meta.hasAmount) {
        hasMoney = true;
        sum += meta.signedAmount;
      }
    }
    return { hasMoney, sum };
  }, [filtered]);

  function exportCsv() {
    if (!filtered.length) return;
    const headers = [
      "Fecha",
      "Pedido",
      "Estado",
      "Movimiento",
      "Productos",
      "Detalle",
      "Monto",
      "Moneda",
    ];
    const rows = filtered.map((m) => {
      const meta = classifyMovement(m);
      const fecha = new Date(m.occurred_at).toLocaleString("es-419");
      const monto = meta.hasAmount ? meta.signedAmount.toFixed(2) : "";
      return [
        fecha,
        m.order_id ? `#${m.order_id.slice(0, 8)}` : "",
        meta.badge,
        m.title,
        m.product_title,
        m.detail,
        monto,
        meta.hasAmount ? currency : "",
      ]
        .map(csvEscape)
        .join(",");
    });
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `movimientos-vendame-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const retentionTone =
    finance.retentionPct === null
      ? "neutral"
      : finance.retentionPct >= 90
        ? "success"
        : finance.retentionPct >= 75
          ? "pending"
          : "refund";

  const isPro = proIsActive(proAccess);
  const sym = currencySymbol(currency);

  return (
    <div className="container page-shell movements-page">
      <div className="orders-page-head">
        <div>
          {!workspace && (
            <Link href="/mi-tienda" className="text-link order-back-link">
              <ArrowLeft size={15} aria-hidden="true" />
              Mi tienda
            </Link>
          )}
          <span className="eyebrow muted">EXTRACTO COMERCIAL</span>
          <h1>Movimientos comerciales</h1>
          <p>
            Entradas, salidas por reembolsos e ingreso neto real de tus ventas
            directas. El envío se coordina aparte y Véndame no custodia fondos.
          </p>
        </div>
        {user && (
          <div className="movements-head-actions">
            {summary && filtered.length > 0 && (
              <button
                type="button"
                className="button outlined small"
                onClick={exportCsv}
              >
                <Download size={15} aria-hidden="true" />
                Exportar CSV
              </button>
            )}
            <button
              type="button"
              className="button outlined small"
              disabled={loading}
              onClick={() => void load(undefined, true)}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Actualizar
            </button>
          </div>
        )}
      </div>

      {!ready || (loading && !summary) ? (
        <p className="loading">Cargando movimientos…</p>
      ) : !user ? (
        <div className="empty-state" data-empty-kind="generic">
          <h2>Ingresa para consultar tus movimientos</h2>
          <Link
            href={`/cuenta?next=${encodeURIComponent(workspace ? "/mi-tienda/movimientos" : "/movimientos")}`}
            className="button primary"
          >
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
            {/* 1. Prominent Period Bar (controls all financial KPIs & list) */}
            <div className="movements-period-bar">
              <div
                className="movements-period-presets"
                role="group"
                aria-label="Período de consulta"
              >
                {(
                  [
                    ["today", "Hoy"],
                    ["7d", "7 días"],
                    ["30d", "30 días"],
                    ["month", "Este mes"],
                    ["year", "Este año"],
                    ["all", "Todo"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`movements-preset-btn${!hasCustomRange && period === key ? " is-active" : ""}`}
                    onClick={() => {
                      setPeriod(key);
                      setCustomFrom("");
                      setCustomTo("");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="movements-date-range">
                <Calendar size={14} aria-hidden="true" />
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Fecha desde"
                />
                <span aria-hidden="true">—</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Fecha hasta"
                />
                {hasCustomRange && (
                  <button
                    type="button"
                    className="movements-date-clear"
                    aria-label="Limpiar rango de fechas"
                    onClick={() => {
                      setCustomFrom("");
                      setCustomTo("");
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* 2. Financial Health Strip (Pro-only, recalculated live for selected period) */}
            {isPro ? (
              <section
                className="movements-finance-grid"
                aria-label="Indicadores financieros del período"
              >
              <article className="movement-fin-card is-primary">
                <div className="movement-fin-head">
                  <small>Ingreso neto del período</small>
                  <span className="movement-kpi-icon is-primary" aria-hidden="true">
                    <Wallet size={17} />
                  </span>
                </div>
                <strong>{money(finance.netIncome, currency)}</strong>
                <span className="movement-kpi-sub">
                  Bruto {money(finance.grossSales, currency)} · Salidas −
                  {money(finance.totalRefunds, currency)}
                </span>
              </article>

              <article className={`movement-fin-card is-${retentionTone}`}>
                <div className="movement-fin-head">
                  <small>Tasa de retención</small>
                  <span
                    className={`movement-kpi-icon is-${retentionTone}`}
                    aria-hidden="true"
                  >
                    <TrendingUp size={17} />
                  </span>
                </div>
                <strong>
                  {finance.retentionPct === null
                    ? "—"
                    : `${finance.retentionPct.toFixed(1)}%`}
                </strong>
                <span className="movement-kpi-sub">
                  {finance.retentionPct === null
                    ? "Sin ventas en este período"
                    : `De cada ${sym} 100 conservas ${sym} ${Math.round(finance.retentionPct)}`}
                </span>
              </article>

              <article className="movement-fin-card is-refund">
                <div className="movement-fin-head">
                  <small>Fuga por reembolsos</small>
                  <span className="movement-kpi-icon is-refund" aria-hidden="true">
                    <TrendingDown size={17} />
                  </span>
                </div>
                <div className="movement-fin-value-row">
                  <strong>{money(finance.totalRefunds, currency)}</strong>
                  {finance.grossSales > 0 && finance.totalRefunds > 0 && (
                    <span className="movement-fin-pct is-refund">
                      {finance.refundPct.toFixed(1)}%
                    </span>
                  )}
                </div>
                <span className="movement-kpi-sub">
                  {finance.fullRefundCount}{" "}
                  {finance.fullRefundCount === 1 ? "total" : "totales"} ·{" "}
                  {finance.partialRefundCount}{" "}
                  {finance.partialRefundCount === 1 ? "parcial" : "parciales"}
                </span>
              </article>

              <article
                className={`movement-fin-card${finance.openClaims > 0 ? " is-alert" : " is-resolved"}`}
              >
                <div className="movement-fin-head">
                  <small>Salud de reclamos</small>
                  <span
                    className={`movement-kpi-icon ${finance.openClaims > 0 ? "is-alert" : "is-resolved"}`}
                    aria-hidden="true"
                  >
                    {finance.openClaims > 0 ? (
                      <AlertTriangle size={17} />
                    ) : (
                      <ShieldCheck size={17} />
                    )}
                  </span>
                </div>
                <strong>
                  {finance.totalClaims === 0
                    ? "Sin reclamos"
                    : finance.closedClaims > 0
                      ? pctLabel(finance.savedClaims, finance.closedClaims)
                      : "0%"}
                </strong>
                <span className="movement-kpi-sub">
                  {finance.totalClaims === 0
                    ? "0 abiertos en este período"
                    : `Sin pérdida total · ${finance.openClaims} ${finance.openClaims === 1 ? "abierto" : "abiertos"} · ${finance.returnsCount} ${finance.returnsCount === 1 ? "devolución" : "devoluciones"}`}
                </span>
              </article>
            </section>
            ) : (
              <section
                className="movements-pro-gate"
                aria-label="Indicadores financieros exclusivos de Véndame Pro"
              >
                <div className="movements-pro-gate-copy">
                  <span className="movements-pro-pill">
                    <Crown size={13} aria-hidden="true" />
                    EXCLUSIVO PRO
                  </span>
                  <h2>Mide la salud financiera de cada período</h2>
                  <p>
                    Activa Véndame Pro para desbloquear tu{" "}
                    <strong>ingreso neto</strong>,{" "}
                    <strong>tasa de retención</strong>,{" "}
                    <strong>fuga por reembolsos</strong> y{" "}
                    <strong>salud de reclamos</strong> recalculados en vivo.
                  </p>
                </div>
                <Link
                  href={workspace ? "/mi-tienda/suscripcion" : "/pro"}
                  className="button promo-gold small"
                >
                  <Crown size={15} aria-hidden="true" />
                  Conoce Véndame Pro
                </Link>
              </section>
            )}

            {/* 3. Type Filter Pills + Search */}
            {summary.movements.length > 0 && (
              <div className="orders-toolbar movements-toolbar">
                <div
                  className="orders-filter-tabs"
                  role="tablist"
                  aria-label="Filtrar movimientos por tipo"
                >
                  {(
                    [
                      ["all", "Todos", counts.all],
                      ["completed", "Completados", counts.completed],
                      ...(counts.pending > 0
                        ? ([["pending", "En proceso", counts.pending]] as const)
                        : []),
                      ["refund", "Reembolsos", counts.refund],
                      ["claim_closed", "Reclamos cerrados", counts.claim_closed],
                      ["claim_open", "Reclamos abiertos", counts.claim_open],
                      ...(counts.return > 0
                        ? ([["return", "Devoluciones", counts.return]] as const)
                        : []),
                      ["cancelled", "Cancelados", counts.cancelled],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={filter === key}
                      className={`orders-filter-tab${filter === key ? " is-active" : ""}${key === "claim_open" && count > 0 ? " has-alert" : ""}`}
                      onClick={() => setFilter(key)}
                    >
                      <span>{label}</span>
                      <b>{count}</b>
                    </button>
                  ))}
                </div>
                <label className="orders-search-box">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar producto o # pedido…"
                    aria-label="Buscar en movimientos"
                  />
                </label>
              </div>
            )}

            {/* 4. Filter Balance Line */}
            {filtered.length > 0 && (
              <div className="movements-balance-strip">
                <span>
                  Mostrando <strong>{filtered.length}</strong>{" "}
                  {filtered.length === 1 ? "movimiento" : "movimientos"}
                </span>
                {filteredBalance.hasMoney && (
                  <span>
                    Balance del filtro:{" "}
                    <strong
                      className={
                        filteredBalance.sum < 0
                          ? "is-neg"
                          : filteredBalance.sum > 0
                            ? "is-pos"
                            : ""
                      }
                    >
                      {filteredBalance.sum > 0
                        ? "+"
                        : filteredBalance.sum < 0
                          ? "−"
                          : ""}
                      {money(Math.abs(filteredBalance.sum), currency)}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* 5. Ledger List */}
            {!summary.movements.length ? (
              <div className="empty-state" data-empty-kind="generic">
                <Wallet size={40} />
                <h2>Aún no hay movimientos</h2>
                <p>
                  Cuando confirmes pagos o completes ventas, aparecerán aquí.
                </p>
              </div>
            ) : !filtered.length ? (
              <div className="empty-state" data-empty-kind="generic">
                <h3>Sin resultados para este filtro</h3>
                <p>Prueba otro período, categoría o limpia la búsqueda.</p>
                <button
                  type="button"
                  className="button outlined small"
                  onClick={() => {
                    setFilter("all");
                    setPeriod("all");
                    setCustomFrom("");
                    setCustomTo("");
                    setQuery("");
                  }}
                >
                  Mostrar todos
                </button>
              </div>
            ) : (
              <div className="movements-list">
                {filtered.map((m) => {
                  const meta = classifyMovement(m);
                  const Icon =
                    m.type === "return_registered"
                      ? Package
                      : meta.kind === "refund"
                        ? RotateCcw
                        : meta.kind === "completed"
                          ? CheckCircle2
                          : meta.kind === "cancelled"
                            ? XCircle
                            : meta.kind === "claim_open"
                              ? AlertTriangle
                              : meta.kind === "claim_closed"
                                ? ShieldCheck
                                : Clock3;
                  const amountValue = Number(m.amount ?? 0);
                  return (
                    <article
                      className={`movement-row-card is-${meta.tone}`}
                      key={m.id}
                    >
                      <span
                        className={`movement-row-icon is-${meta.tone}`}
                        aria-hidden="true"
                      >
                        <Icon size={18} />
                      </span>
                      <div className="movement-row-main">
                        <div className="movement-row-head">
                          <span className={`movement-pill is-${meta.tone}`}>
                            {meta.badge}
                          </span>
                          <time dateTime={m.occurred_at}>
                            {new Date(m.occurred_at).toLocaleString("es-419", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </time>
                          {m.order_id && (
                            <span className="movement-order-id">
                              #{m.order_id.slice(0, 8)}
                            </span>
                          )}
                        </div>
                        <h3>{m.title}</h3>
                        <p className="movement-row-product">
                          {m.product_title}
                        </p>
                        {m.detail && (
                          <p className="movement-row-detail">{m.detail}</p>
                        )}
                      </div>
                      <div className="movement-row-side">
                        {meta.hasAmount && (
                          <strong
                            className={`movement-amount is-${meta.tone}`}
                          >
                            {meta.prefix}
                            {money(amountValue, currency)}
                          </strong>
                        )}
                        <Link
                          className="button outlined small movement-row-link"
                          href={`/mi-tienda/ventas/${m.order_id}`}
                        >
                          Ver pedido
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {summary.has_more && (
              <div className="movements-load-more">
                <button
                  type="button"
                  className="button outlined"
                  disabled={loading}
                  onClick={() => void load(summary.movements.at(-1))}
                >
                  {loading ? "Cargando…" : "Cargar movimientos anteriores"}
                </button>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
