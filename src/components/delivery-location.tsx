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
  const [availableCountries, setAvailableCountries] = useState<
    AndeanCountry[] | null
  >(null);

  async function refreshAvailableCountries() {
    try {
      const db = getSupabase();
      if (!db) return;
      const { data, error } = await db
        .from("stores")
        .select("country_code, shipping_scope, shipping_countries")
        .eq("status", "active");
      if (error || !Array.isArray(data)) return;
      const codes = new Set<string>();
      for (const row of data) {
        const rec = row as {
          country_code?: string | null;
          shipping_scope?: string | null;
          shipping_countries?: string[] | null;
        };
        const origin = String(rec.country_code || "").trim().toUpperCase();
        if (/^[A-Z]{2}$/.test(origin)) codes.add(origin);
        if (rec.shipping_scope === "international" && Array.isArray(rec.shipping_countries)) {
          for (const raw of rec.shipping_countries) {
            const code = String(raw || "").trim().toUpperCase();
            if (/^[A-Z]{2}$/.test(code)) codes.add(code);
          }
        }
      }
      const next = [...codes]
        .map((code) => resolveDeliveryCountry(code))
        .sort((a, b) => a.name.localeCompare(b.name, "es"));
      setAvailableCountries(next);
    } catch {
      // Ignore transient lookup errors.
    }
  }

  useEffect(() => {
    void refreshAvailableCountries();
  }, []);

  const countryOptions = useMemo(() => {
    if (availableCountries && availableCountries.length > 0) {
      return availableCountries;
    }
    return [resolveDeliveryCountry(draftCountry)];
  }, [availableCountries, draftCountry]);

  useEffect(() => {
    if (!open || !availableCountries || availableCountries.length === 0) return;
    if (!availableCountries.some((c) => c.code === draftCountry)) {
      const fallback = availableCountries[0];
      setDraftCountry(fallback.code);
      setDraftCity(fallback.cities[0]);
    }
  }, [open, availableCountries, draftCountry]);

  function openModal() {
    setDraftCountry(location.countryCode);
    setDraftCity(location.city);
    setOpen(true);
    void refreshAvailableCountries();
  }

  const activeDraftCountry =
    countryOptions.find((c) => c.code === draftCountry) || countryOptions[0];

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

  if (availableCountries !== null && availableCountries.length === 0) {
    return null;
  }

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
              value={activeDraftCountry.code}
              onChange={(e) => {
                const nextCode = e.target.value;
                setDraftCountry(nextCode);
                const nextCountry =
                  countryOptions.find((c) => c.code === nextCode) ||
                  resolveDeliveryCountry(nextCode);
                setDraftCity(nextCountry.cities[0]);
              }}
            >
              {countryOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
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
