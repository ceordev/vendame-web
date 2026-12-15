"use client";
import { useState } from "react";
import { Percent } from "lucide-react";
import { getSupabase } from "@/lib/supabase";

export function StoreDiscountCard({
  storeId,
  initialPercent,
  initialKind,
  onSaved,
}: {
  storeId: string;
  initialPercent: number;
  initialKind: "discount" | "offer";
  onSaved: () => void;
}) {
  const [percent, setPercent] = useState(String(initialPercent || 0));
  const [kind, setKind] = useState<"discount" | "offer">(initialKind || "discount");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Math.max(0, Math.min(90, Math.round(Number(percent) || 0)));
    setSaving(true);
    setStatus("");
    setError("");
    try {
      const db = getSupabase();
      if (!db) throw new Error("Sin conexión con el servicio.");
      const { error: err } = await db
        .from("stores")
        .update({
          store_discount_percent: numeric,
          store_discount_kind: kind,
        })
        .eq("id", storeId);
      if (err) throw err;
      setPercent(String(numeric));
      setStatus(
        numeric > 0
          ? `Se aplicó ${numeric}% (${kind === "offer" ? "Oferta" : "Descuento"}) a los productos sin descuento propio.`
          : "Descuento global desactivado.",
      );
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar el descuento global.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="content-card store-discount-card" onSubmit={save}>
      <div className="store-discount-head">
        <div>
          <h3>
            <Percent size={16} />
            Descuento global de tienda
          </h3>
          <p className="field-hint">
            Aplica un porcentaje a todo tu catálogo (si un producto ya tiene su propio descuento, se respeta el del producto).
          </p>
        </div>
      </div>
      <div className="store-discount-fields">
        <label>
          Porcentaje (%)
          <input
            type="number"
            min="0"
            max="90"
            step="1"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </label>
        <label>
          Mostrar como
          <select
            value={kind}
            onChange={(e) =>
              setKind(e.target.value === "offer" ? "offer" : "discount")
            }
          >
            <option value="discount">Descuento (precio tachado + reputación)</option>
            <option value="offer">Oferta (precio tachado + etiqueta roja -%)</option>
          </select>
        </label>
        <button className="button primary" type="submit" disabled={saving}>
          {saving ? "Guardando…" : "Aplicar a la tienda"}
        </button>
      </div>
      {status && <p className="form-status form-ok">{status}</p>}
      {error && <p className="form-status form-error">{error}</p>}
    </form>
  );
}
