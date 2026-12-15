"use client";
import { useState } from "react";
import { ChevronRight, MapPin, Navigation } from "lucide-react";
import type { Store, StorePickupPoint } from "@/lib/types";
import { Dialog } from "./dialog";

function mapUrl(latitude: number, longitude: number) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
}

export function StorefrontLocations({
  store,
  pickupPoints = [],
  preview = false,
}: {
  store: Store;
  pickupPoints?: StorePickupPoint[];
  preview?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hasPhysical =
    ["physical", "hybrid"].includes(store.businessMode || "") &&
    Boolean(store.physicalAddress);
  const hasMainCoords =
    Number.isFinite(store.latitude) && Number.isFinite(store.longitude);
  const firstPoint = pickupPoints[0] || null;
  const canOpenModal = pickupPoints.length > 0;

  if (!hasPhysical && !firstPoint) {
    if (preview) return null;
    return (
      <p className="field-hint storefront-mode">
        Tienda virtual · Atención y entregas coordinadas por chat.
      </p>
    );
  }

  return (
    <>
      <section
        className="storefront-location-bar"
        aria-label="Ubicaciones de la tienda"
      >
        <div className="storefront-location-main">
          <span className="storefront-location-icon" aria-hidden="true">
            <MapPin size={18} />
          </span>
          <div className="storefront-location-copy">
            <span className="storefront-location-kicker">
              {hasPhysical ? "Ubicación de la tienda" : "Punto de recojo"}
            </span>
            {hasPhysical ? (
              <>
                <h3>Local físico</h3>
                <p>
                  <span>{store.physicalAddress}</span> ·{" "}
                  <span>{store.city}</span>
                </p>
              </>
            ) : (
              <>
                <h3>{firstPoint!.name}</h3>
                <p>
                  <span>{firstPoint!.address}</span> ·{" "}
                  <span>{firstPoint!.city}</span>
                </p>
              </>
            )}
          </div>
        </div>

        <div className="storefront-location-actions">
          {hasPhysical && hasMainCoords && (
            <a
              className="storefront-location-link"
              href={mapUrl(store.latitude!, store.longitude!)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Navigation size={14} aria-hidden="true" />
              Ver mapa
            </a>
          )}
          {!hasPhysical &&
            firstPoint &&
            Number.isFinite(firstPoint.latitude) &&
            Number.isFinite(firstPoint.longitude) && (
              <a
                className="storefront-location-link"
                aria-label="Ver ubicación en el mapa"
                href={mapUrl(firstPoint.latitude!, firstPoint.longitude!)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation size={14} aria-hidden="true" />
                Ver mapa
              </a>
            )}
          {canOpenModal && (
            <button
              type="button"
              className="storefront-location-trigger"
              onClick={() => setOpen(true)}
            >
              {hasPhysical
                ? pickupPoints.length === 1
                  ? "Ver 1 punto de recojo"
                  : `Ver ${pickupPoints.length} puntos de recojo`
                : pickupPoints.length === 1
                  ? "Ver detalles"
                  : `Ver los ${pickupPoints.length} puntos`}
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      {canOpenModal && (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          className="pickup-dialog"
          title={
            hasPhysical
              ? "Ubicación y puntos de recojo"
              : "Puntos de recojo de la tienda"
          }
        >
          <div className="pickup-modal-list">
            <p className="field-hint">
              Coordina con la tienda el horario y la disponibilidad antes de
              acudir.
            </p>
            {hasPhysical && (
              <article className="pickup-modal-item">
                <div>
                  <span className="pickup-modal-tag">Local físico</span>
                  <h3>{store.name}</h3>
                  <p>
                    {store.physicalAddress} · {store.city}
                  </p>
                </div>
                {hasMainCoords && (
                  <a
                    className="button outlined"
                    href={mapUrl(store.latitude!, store.longitude!)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Navigation size={14} aria-hidden="true" /> Ver en el mapa
                  </a>
                )}
              </article>
            )}
            {pickupPoints.map((point) => (
              <article className="pickup-modal-item" key={point.id}>
                <div>
                  <span className="pickup-modal-tag">Punto de recojo</span>
                  <h3>{point.name}</h3>
                  <p>
                    {point.address} · {point.city}
                  </p>
                  {point.instructions && (
                    <small className="pickup-modal-note">
                      {point.instructions}
                    </small>
                  )}
                </div>
                {Number.isFinite(point.latitude) &&
                  Number.isFinite(point.longitude) && (
                    <a
                      className="button outlined"
                      href={mapUrl(point.latitude!, point.longitude!)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Navigation size={14} aria-hidden="true" /> Ver en el mapa
                    </a>
                  )}
              </article>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
