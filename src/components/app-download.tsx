"use client";
import { Download } from "lucide-react";
import { usePublicOffer } from "./public-offer-provider";
export function AppDownload({
  app = "main",
  className = "button primary",
}: {
  app?: "main" | "pro";
  className?: string;
}) {
  const { offer, loading, error } = usePublicOffer();
  const url = offer?.downloads[app].url;
  const name = app === "pro" ? "Vendame Pro" : "Vendame";
  return url ? (
    <a
      className={className}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Descargar ${name}`}
    >
      <Download size={18} />
      Descargar {name}
    </a>
  ) : (
    <button
      type="button"
      className={className}
      disabled
      aria-label={`Descargar ${name}: ${loading ? "consultando enlace" : error ? "no disponible" : "próximamente"}`}
    >
      <Download size={18} />
      {loading
        ? `Consultando descarga de ${name}…`
        : error
          ? `Descarga de ${name} no disponible`
          : `App ${name} · Próximamente`}
    </button>
  );
}
