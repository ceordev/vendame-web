"use client";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
type Point = {
  id: string;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  instructions: string;
  is_active: boolean;
};
export function ProPickupPoints({ storeId }: { storeId: string }) {
  const [points, setPoints] = useState<Point[]>([]),
    [editing, setEditing] = useState<Point | null>(null);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await requirePro();
      const result = await getSupabase()!
        .from("store_pickup_points")
        .select(
          "id,name,city,address,latitude,longitude,instructions,is_active",
        )
        .eq("store_id", storeId)
        .order("created_at");
      if (result.error) throw result.error;
      setPoints(result.data || []);
    } catch {
      setError(
        "No se pudieron cargar los puntos. Comprueba tu membresía e intenta nuevamente.",
      );
    } finally {
      setLoading(false);
    }
  }, [storeId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    try {
      await requirePro();
      const result = await getSupabase()!
        .from("store_pickup_points")
        .upsert(
          {
            id: editing?.id || crypto.randomUUID(),
            store_id: storeId,
            name: String(form.get("name")).trim(),
            city: String(form.get("city")).trim(),
            address: String(form.get("address")).trim(),
            latitude: Number(form.get("latitude")),
            longitude: Number(form.get("longitude")),
            instructions: String(form.get("instructions") || "").trim() || null,
            is_active: form.has("is_active"),
          },
          { onConflict: "id" },
        );
      if (result.error) throw result.error;
      setEditing(null);
      formElement.reset();
      await load();
    } catch {
      setError(
        "No se pudo guardar. Revisa los datos, el límite de 10 puntos y tu suscripción.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="content-card form-stack">
      <h2>Puntos de recojo</h2>
      <p>Hasta 10 ubicaciones para que tus clientes coordinen la entrega.</p>
      {error && (
        <p role="alert" className="field-error">
          {error}
          <button onClick={() => void load()} className="text-link">
            Reintentar
          </button>
        </p>
      )}
      {loading ? (
        <p role="status">Cargando puntos…</p>
      ) : (
        points.map((p) => (
          <article className="pickup-row" key={p.id}>
            <div>
              <strong>{p.name}</strong>
              <p>
                {p.city} · {p.address} · {p.is_active ? "Activo" : "Inactivo"}
              </p>
            </div>
            <button
              className="text-link"
              disabled={busy}
              onClick={() => setEditing(p)}
            >
              Editar
            </button>
            <button
              className="text-link danger-text"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await requirePro();
                  const result = await getSupabase()!
                    .from("store_pickup_points")
                    .delete()
                    .eq("id", p.id)
                    .eq("store_id", storeId);
                  if (result.error) throw result.error;
                  await load();
                } catch {
                  setError("No se pudo eliminar el punto.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Eliminar
            </button>
          </article>
        ))
      )}
      <form key={editing?.id || "new"} className="form-stack" onSubmit={save}>
        <h3>{editing ? "Editar punto" : "Añadir punto"}</h3>
        <fieldset
          disabled={busy || loading || (!editing && points.length >= 10)}
          className="pro-form-grid"
        >
          {[
            ["name", "Nombre", editing?.name, 2, 90],
            ["city", "Ciudad", editing?.city, 2, 90],
            ["address", "Dirección", editing?.address, 3, 180],
          ].map(([name, label, value, min, max]) => (
            <label key={String(name)}>
              {label}
              <input
                name={String(name)}
                defaultValue={(value as string) || ""}
                required
                minLength={Number(min)}
                maxLength={Number(max)}
              />
            </label>
          ))}
          <label>
            Latitud
            <input
              name="latitude"
              type="number"
              step="any"
              min={-90}
              max={90}
              required
              defaultValue={editing?.latitude}
            />
          </label>
          <label>
            Longitud
            <input
              name="longitude"
              type="number"
              step="any"
              min={-180}
              max={180}
              required
              defaultValue={editing?.longitude}
            />
          </label>
          <label>
            Instrucciones
            <input
              name="instructions"
              defaultValue={editing?.instructions || ""}
              maxLength={280}
            />
          </label>
          <label className="check-label">
            <input
              name="is_active"
              type="checkbox"
              defaultChecked={editing?.is_active ?? true}
            />
            Punto activo
          </label>
          <button className="button primary">
            {busy ? "Guardando…" : "Guardar punto"}
          </button>
        </fieldset>
        {editing && (
          <button
            type="button"
            className="text-link"
            onClick={() => setEditing(null)}
          >
            Cancelar edición
          </button>
        )}
      </form>
    </section>
  );
}
