"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Globe2, MapPin } from "lucide-react";
import { andeanCountries, type AndeanCountry } from "@/lib/types";
import { countryNameByCode } from "@/lib/shipping-coverage";
import { getSupabase } from "@/lib/supabase";
import { Dialog } from "./dialog";

export type DeliveryLocation = {
  countryCode: string;
  city: string;
};

const STORAGE_KEY = "vendame_delivery_location_v1";
const EVENT_NAME = "vendame:delivery-change";

function resolveDeliveryCountry(code?: string | null): AndeanCountry {
  const upper = String(code || "").trim().toUpperCase();
  const known = andeanCountries.find((c) => c.code === upper);
  if (known) return known;
  if (/^[A-Z]{2}$/.test(upper)) {
    return {
      code: upper,
      name: countryNameByCode(upper),
      cities: ["Todas las ciudades"],
    };
  }
  return andeanCountries[0];
}

function detectDefaultCountry(): string {
  if (typeof window === "undefined") return "BO";
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (tz.includes("Lima")) return "PE";
    if (tz.includes("Santiago")) return "CL";
    if (tz.includes("Argentina") || tz.includes("Buenos_Aires")) return "AR";
  } catch {
    // Ignore timezone detection errors.
  }
  return "BO";
}

export function readDeliveryLocation(): DeliveryLocation {
  if (typeof window === "undefined") {
    return { countryCode: "BO", city: "Todas las ciudades" };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeliveryLocation>;
      const country = resolveDeliveryCountry(parsed.countryCode);
      const city =
        parsed.city && country.cities.includes(parsed.city)
          ? parsed.city
          : country.cities[0];
      return { countryCode: country.code, city };
    }
  } catch {
    // Ignore storage errors.
  }
  const code = detectDefaultCountry();
  const country = resolveDeliveryCountry(code);
  return { countryCode: country.code, city: country.cities[0] };
}

export function saveDeliveryLocation(next: DeliveryLocation) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
}

export function useDeliveryLocation() {
  const [location, setLocation] = useState<DeliveryLocation>({
    countryCode: "BO",
    city: "Todas las ciudades",
  });

  useEffect(() => {
    setLocation(readDeliveryLocation());
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<DeliveryLocation>).detail;
      if (detail) setLocation(detail);
      else setLocation(readDeliveryLocation());
    };
    window.addEventListener(EVENT_NAME, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(EVENT_NAME, handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  const country: AndeanCountry = resolveDeliveryCountry(location.countryCode);

  return {
    location,
    country,
    setDeliveryLocation: (next: DeliveryLocation) => {
      setLocation(next);
      saveDeliveryLocation(next);
    },
  };
}

export function DeliveryLocationPicker({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { location, country, setDeliveryLocation } = useDeliveryLocation();
  const [open, setOpen] = useState(false);
  const [draftCountry, setDraftCountry] = useState(location.countryCode);
  const [draftCity, setDraftCity] = useState(location.city);
  const [extraCountries, setExtraCountries] = useState<AndeanCountry[]>([]);

  async function refreshExtraCountries() {
    try {
      const db = getSupabase();
      if (!db) return;
      const { data, error } = await db
        .from("stores")
        .select("shipping_countries")
        .eq("status", "active")
        .eq("shipping_scope", "international");
      if (error || !Array.isArray(data)) return;
      const baseCodes = new Set(andeanCountries.map((c) => c.code));
      const extraCodes = new Set<string>();
      for (const row of data) {
        const list = (row as { shipping_countries?: string[] | null })
          .shipping_countries;
        if (!Array.isArray(list)) continue;
        for (const raw of list) {
          const code = String(raw || "").trim().toUpperCase();
          if (/^[A-Z]{2}$/.test(code) && !baseCodes.has(code)) {
            extraCodes.add(code);
          }
        }
      }
      const next = [...extraCodes]
        .map((code) => ({
          code,
          name: countryNameByCode(code),
          cities: ["Todas las ciudades"],
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "es"));
      setExtraCountries(next);
    } catch {
      // Ignore transient lookup errors.
    }
  }

  function openModal() {
    setDraftCountry(location.countryCode);
    setDraftCity(location.city);
    setOpen(true);
    void refreshExtraCountries();
  }

  const allExtraCountries = useMemo(() => {
    const baseCodes = new Set(andeanCountries.map((c) => c.code));
    const merged = new Map<string, AndeanCountry>();
    for (const c of extraCountries) merged.set(c.code, c);
    const activeCode = String(draftCountry || "").toUpperCase();
    if (/^[A-Z]{2}$/.test(activeCode) && !baseCodes.has(activeCode) && !merged.has(activeCode)) {
      merged.set(activeCode, resolveDeliveryCountry(activeCode));
    }
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [extraCountries, draftCountry]);

  const activeDraftCountry = resolveDeliveryCountry(draftCountry);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const validCity = activeDraftCountry.cities.includes(draftCity)
      ? draftCity
      : activeDraftCountry.cities[0];
    setDeliveryLocation({
      countryCode: activeDraftCountry.code,
      city: validCity,
    });
    setOpen(false);
  }

  const label =
    location.city === "Todas las ciudades"
      ? country.name
      : `${country.name} · ${location.city}`;

  return (
    <>
      <button
        type="button"
        className={`delivery-picker-trigger${compact ? " is-compact" : ""}`}
        onClick={openModal}
        aria-label={`Lugar de entrega: ${label}`}
      >
        <MapPin size={15} aria-hidden="true" />
        <span className="delivery-picker-text">
          <small>Entregar a</small>
          <strong>{label}</strong>
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      <Dialog
        open={open}
        title="¿Dónde quieres recibir tus compras?"
        onClose={() => setOpen(false)}
      >
        <form className="delivery-modal-form" onSubmit={handleSave}>
          <p className="field-hint">
            <Globe2 size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />
            Priorizamos productos disponibles en tu ciudad y tiendas con envío hacia tu región.
          </p>
          <label>
            País
            <select
              value={draftCountry}
              onChange={(e) => {
                const nextCode = e.target.value;
                setDraftCountry(nextCode);
                const nextCountry = resolveDeliveryCountry(nextCode);
                setDraftCity(nextCountry.cities[0]);
              }}
            >
              {allExtraCountries.length > 0 ? (
                <>
                  <optgroup label="Países principales">
                    {andeanCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Otros destinos con envío internacional">
                    {allExtraCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : (
                andeanCountries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </label>
          <label>
            Ciudad
            <select
              value={draftCity}
              disabled={activeDraftCountry.cities.length <= 1}
              onChange={(e) => setDraftCity(e.target.value)}
            >
              {activeDraftCountry.cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <div className="delivery-modal-actions">
            <button
              type="button"
              className="button outlined"
              onClick={() => setOpen(false)}
            >
              Cancelar
            </button>
            <button type="submit" className="button primary">
              Guardar ubicación
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
