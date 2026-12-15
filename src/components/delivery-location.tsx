"use client";
import { useEffect, useState } from "react";
import { ChevronDown, Globe2, MapPin } from "lucide-react";
import { andeanCountries, type AndeanCountry } from "@/lib/types";
import { Dialog } from "./dialog";

export type DeliveryLocation = {
  countryCode: string;
  city: string;
};

const STORAGE_KEY = "vendame_delivery_location_v1";
const EVENT_NAME = "vendame:delivery-change";

function detectDefaultCountry(): string {
  if (typeof window === "undefined") return "BO";
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (tz.includes("Lima")) return "PE";
    if (tz.includes("Guayaquil")) return "EC";
    if (tz.includes("Bogota")) return "CO";
    if (tz.includes("Santiago")) return "CL";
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
      const country =
        andeanCountries.find((c) => c.code === parsed.countryCode) ||
        andeanCountries[0];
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
  const country =
    andeanCountries.find((c) => c.code === code) || andeanCountries[0];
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

  const country: AndeanCountry =
    andeanCountries.find((c) => c.code === location.countryCode) ||
    andeanCountries[0];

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

  function openModal() {
    setDraftCountry(location.countryCode);
    setDraftCity(location.city);
    setOpen(true);
  }

  const activeDraftCountry =
    andeanCountries.find((c) => c.code === draftCountry) || andeanCountries[0];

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
            Priorizamos productos disponibles en tu ciudad y tiendas con envío hacia tu región en el Cono Andino.
          </p>
          <label>
            País
            <select
              value={draftCountry}
              onChange={(e) => {
                const nextCode = e.target.value;
                setDraftCountry(nextCode);
                const nextCountry =
                  andeanCountries.find((c) => c.code === nextCode) ||
                  andeanCountries[0];
                setDraftCity(nextCountry.cities[0]);
              }}
            >
              {andeanCountries.map((c) => (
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
