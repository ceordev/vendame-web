"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
export type StoreLocation = { latitude: number; longitude: number };
const centers: Record<string, [number, number]> = {
  BO: [-16.5, -68.15],
  PE: [-12.05, -77.04],
  CL: [-33.45, -70.67],
  AR: [-34.6, -58.38],
};
export function StoreLocationPicker({
  country,
  value,
  onChange,
}: {
  country: string;
  value: StoreLocation | null;
  onChange: (value: StoreLocation) => void;
}) {
  const container = useRef<HTMLDivElement>(null),
    map = useRef<LeafletMap | null>(null),
    marker = useRef<Marker | null>(null),
    callback = useRef(onChange),
    current = useRef(value),
    renderPoint = useRef<((point: StoreLocation) => void) | null>(null);
  const [error, setError] = useState(""),
    [locating, setLocating] = useState(false),
    [coordinates, setCoordinates] = useState({
      latitude: value?.latitude.toString() || "",
      longitude: value?.longitude.toString() || "",
    });
  callback.current = onChange;
  current.current = value;
  useEffect(() => {
    let alive = true;
    let instance: LeafletMap | undefined;
    void import("leaflet")
      .then((L) => {
        if (!alive || !container.current) return;
        instance = L.map(container.current, {
          scrollWheelZoom: false,
          zoomAnimation: false,
          fadeAnimation: false,
          markerZoomAnimation: false,
        }).setView(centers[country] || centers.BO, 11);
        map.current = instance;
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(instance);
        const icon = L.divIcon({
          className: "store-map-pin",
          html: "<span></span>",
          iconSize: [30, 38],
          iconAnchor: [15, 38],
        });
        renderPoint.current = (point) => {
          if (!instance) return;
          if (marker.current)
            marker.current.setLatLng([point.latitude, point.longitude]);
          else {
            marker.current = L.marker([point.latitude, point.longitude], {
              icon,
              draggable: true,
              title: "Ubicación del local",
            }).addTo(instance);
            marker.current.on("dragend", () => {
              const p = marker.current!.getLatLng();
              callback.current({ latitude: p.lat, longitude: p.lng });
            });
          }
        };
        instance.on("click", (event) => {
          const p = { latitude: event.latlng.lat, longitude: event.latlng.lng };
          renderPoint.current?.(p);
          callback.current(p);
        });
        if (current.current) {
          renderPoint.current(current.current);
          instance.setView(
            [current.current.latitude, current.current.longitude],
            15,
          );
        }
      })
      .catch(() => {
        if (alive)
          setError(
            "No se pudo abrir el mapa. Puedes introducir las coordenadas.",
          );
      });
    return () => {
      alive = false;
      instance?.stop();
      instance?.remove();
      map.current = null;
      marker.current = null;
      renderPoint.current = null;
    };
  }, [country]);
  useEffect(() => {
    if (value) {
      setCoordinates({
        latitude: value.latitude.toFixed(6),
        longitude: value.longitude.toFixed(6),
      });
      renderPoint.current?.(value);
      map.current?.panTo([value.latitude, value.longitude], { animate: false });
    }
  }, [value]);
  function locate() {
    if (!navigator.geolocation) {
      setError(
        "Tu navegador no permite geolocalización. Marca el mapa o ingresa coordenadas.",
      );
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!container.current) return;
        setLocating(false);
        const p = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        callback.current(p);
        map.current?.setView([p.latitude, p.longitude], 16);
      },
      () => {
        if (!container.current) return;
        setLocating(false);
        setError(
          "No se pudo obtener tu ubicación. Puedes marcar el mapa o introducir coordenadas.",
        );
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }
  return (
    <div className="store-location-picker">
      <div className="location-picker-toolbar">
        <p>
          Haz clic en el mapa o arrastra el marcador hasta la entrada de tu
          local.
        </p>
        <button
          type="button"
          className="button outlined"
          disabled={locating}
          onClick={locate}
        >
          {locating ? "Buscando ubicación…" : "Usar mi ubicación"}
        </button>
      </div>
      <div
        ref={container}
        className="store-location-map"
        role="region"
        aria-label="Seleccionar ubicación del local"
      />
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <details>
        <summary>Ingresar coordenadas manualmente</summary>
        <div className="pro-form-grid">
          {(["latitude", "longitude"] as const).map((key) => (
            <label key={key}>
              {key === "latitude" ? "Latitud del local" : "Longitud del local"}
              <input
                type="number"
                step="any"
                min={key === "latitude" ? -90 : -180}
                max={key === "latitude" ? 90 : 180}
                value={coordinates[key]}
                onChange={(event) =>
                  setCoordinates((previous) => ({
                    ...previous,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          className="text-link"
          onClick={() => {
            const latitude = Number(coordinates.latitude),
              longitude = Number(coordinates.longitude);
            if (
              !coordinates.latitude ||
              !coordinates.longitude ||
              !Number.isFinite(latitude) ||
              !Number.isFinite(longitude) ||
              Math.abs(latitude) > 90 ||
              Math.abs(longitude) > 180
            ) {
              setError("Revisa la latitud (−90 a 90) y longitud (−180 a 180).");
              return;
            }
            onChange({ latitude, longitude });
            setError("");
          }}
        >
          Confirmar coordenadas
        </button>
      </details>
      <p className="field-hint" role="status">
        {value
          ? `Ubicación seleccionada: ${value.latitude.toFixed(6)}, ${value.longitude.toFixed(6)}`
          : "Todavía no seleccionaste una ubicación."}
      </p>
    </div>
  );
}
