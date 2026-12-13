"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  RefreshCw,
  RotateCcw,
  Truck,
  Wallet,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";

type Summary = {
  sales_count: number;
  gross_sales: number;
  shipping_collected: number;
  completed_sales: number;
  in_progress_sales: number;
  refunded_sales: number;
  claim_count: number;
  claim_rate: number;
};

const emptySummary: Summary = {
  sales_count: 0,
  gross_sales: 0,
  shipping_collected: 0,
  completed_sales: 0,
  in_progress_sales: 0,
  refunded_sales: 0,
  claim_count: 0,
  claim_rate: 0,
};

export function SellerOperationSummary({ currency }: { currency: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    const db = getSupabase();
    if (!db) return;
    setError(false);
    const { data, error: requestError } = await db.rpc(
      "get_seller_commercial_summary_page",
      { p_limit: 1, p_force: false, p_before: null, p_before_id: null },
    );
    if (requestError || !data) {
      setError(true);
      return;
    }
    setSummary({ ...emptySummary, ...(data as Partial<Summary>) });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!summary && !error) {
    return (
      <section className="seller-operation-summary" aria-busy="true">
        <p className="loading">Cargando resumen de operación…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="seller-operation-summary content-card">
        <h2>Resumen de operación</h2>
        <p className="form-status form-error">
          No pudimos consultar tus ventas en este momento.
          <button className="text-link" onClick={() => void load()}>
            Reintentar
          </button>
        </p>
      </section>
    );
  }

  const data = summary!;
  const metrics = [
    [Wallet, "Total de ventas", money(data.gross_sales, currency), "primary"],
    [
      CheckCircle2,
      "Completadas",
      money(data.completed_sales, currency),
      "success",
    ],
    [Clock3, "En proceso", money(data.in_progress_sales, currency), "pending"],
    [RotateCcw, "Reembolsadas", money(data.refunded_sales, currency), "refund"],
    [
      Truck,
      "Envíos cobrados",
      money(data.shipping_collected, currency),
      "shipping",
    ],
  ] as const;

  return (
    <section
      className="seller-operation-summary"
      aria-labelledby="operation-summary-title"
    >
      <div className="seller-operation-heading">
        <div>
          <span className="eyebrow muted">ACTIVIDAD COMERCIAL</span>
          <h2 id="operation-summary-title">Resumen de operación</h2>
          <p>
            Una vista general de tus ventas registradas. No representa un saldo
            disponible para retirar.
          </p>
        </div>
        <button
          type="button"
          className="button outlined seller-operation-refresh"
          onClick={() => void load()}
          aria-label="Actualizar resumen de operación"
        >
          <RefreshCw size={16} /> Actualizar
        </button>
      </div>
      <div className="seller-operation-metrics">
        {metrics.map(([Icon, label, value, tone]) => (
          <div className={`seller-operation-metric ${tone}`} key={label}>
            <Icon size={18} aria-hidden="true" />
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="seller-operation-footnote">
        <span>{data.sales_count} venta(s) registradas</span>
        <span>
          Reclamos: {data.claim_count} ·{" "}
          {Number(data.claim_rate || 0).toFixed(1)}%
        </span>
      </div>
    </section>
  );
}
