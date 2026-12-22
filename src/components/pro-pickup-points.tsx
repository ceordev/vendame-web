"use client";
import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
import { useShop } from "./providers";
import {
  StoreLocationPicker,
  type StoreLocation,
} from "./store-location-picker";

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
  const { user } = useShop();
  const [points, setPoints] = useState<Point[]>([]),
    [editing, setEditing] = useState<Point | null>(null),
    [formOpen, setFormOpen] = useState(false);
  const [pointLocation, setPointLocation] = useState<StoreLocation | null>(
    null,
  );
  const [latText, setLatText] = useState(""),
    [lngText, setLngText] = useState("");
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");

  useEffect(() => {
    if (editing) {
      setPointLocation({
        latitude: editing.latitude,
        longitude: editing.longitude,
      });
      setLatText(String(editing.latitude));
      setLngText(String(editing.longitude));
    } else {
      setPointLocation(null);
      setLatText("");
      setLngText("");
    }
  }, [editing]);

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

  function handleCoordinateChange(nextLat: string, nextLng: string) {
    setLatText(nextLat);
    setLngText(nextLng);
    const lat = Number(nextLat),
      lng = Number(nextLng);
    if (
      nextLat.trim() &&
      nextLng.trim() &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      setPointLocation({ latitude: lat, longitude: lng });
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const latitude = Number(latText);
    const longitude = Number(lngText);
    if (
      !latText.trim() ||
      !lngText.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      setError("Marca el punto en el mapa o ingresa coordenadas válidas.");
      return;
    }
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
            latitude,
            longitude,
            instructions: String(form.get("instructions") || "").trim() || null,
            is_active: form.has("is_active"),
          },
          { onConflict: "id" },
        );
      if (result.error) throw result.error;
      setEditing(null);
      setFormOpen(false);
      setPointLocation(null);
      setLatText("");
      setLngText("");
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
      <div className="pro-subsection-header">
        <div>
          <h2>Puntos de recojo</h2>
          <p className="field-hint">
            Hasta 10 ubicaciones en el mapa para que tus clientes coordinen la
            entrega.
          </p>
        </div>
        <span className="pro-pill">
          <MapPin size={12} aria-hidden="true" />
          {points.length} / 10
        </span>
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}{" "}
          <button
            type="button"
            onClick={() => void load()}
            className="text-link"
          >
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
              type="button"
              className="text-link"
              disabled={busy}
              onClick={() => {
                setEditing(p);
                setFormOpen(true);
              }}
            >
              Editar
            </button>
            <button
              type="button"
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
      {!formOpen && !editing ? (
        <div className="pickup-add-trigger-row">
          <button
            type="button"
            className="button outlined"
            disabled={busy || loading || points.length >= 10}
            onClick={() => {
              setEditing(null);
              setError("");
              setFormOpen(true);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Agregar nuevo punto de recojo
          </button>
        </div>
      ) : (
        <form key={editing?.id || "new"} className="form-stack pickup-editor-form" onSubmit={save}>
          <h3>{editing ? "Editar punto de recojo" : "Nuevo punto de recojo"}</h3>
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
            Instrucciones
            <input
              name="instructions"
              defaultValue={editing?.instructions || ""}
              placeholder="Horarios, referencia o persona de contacto"
              maxLength={280}
            />
          </label>
          <div className="pro-wide">
            <StoreLocationPicker
              country={String(user?.user_metadata?.country_code || "BO")}
              value={pointLocation}
              onChange={(next) => {
                setPointLocation(next);
                setLatText(next.latitude.toFixed(6));
                setLngText(next.longitude.toFixed(6));
              }}
            />
          </div>
          <label>
            Latitud
            <input
              name="latitude"
              type="number"
              step="any"
              min={-90}
              max={90}
              required
              value={latText}
              onChange={(e) => handleCoordinateChange(e.target.value, lngText)}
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
              value={lngText}
              onChange={(e) => handleCoordinateChange(latText, e.target.value)}
            />
          </label>
          <label className="check-label pro-wide">
            <input
              name="is_active"
              type="checkbox"
              defaultChecked={editing?.is_active ?? true}
            />
            Punto activo
          </label>
            <div className="pro-wide action-row">
              <button className="button primary">
                {busy ? "Guardando…" : "Guardar punto"}
              </button>
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(false);
                  setError("");
                }}
              >
                Cancelar
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
