"use client";
import { useEffect, useState } from "react";
import { ChevronRight, MapPin, Navigation } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { Dialog } from "./dialog";

export type StoreLocationPoint = {
  id: string;
  name: string;
  city: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  instructions?: string | null;
};

export type StoreLocationsData = {
  storeName: string;
  city: string;
  businessMode: string;
  physicalAddress?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  pickupPoints: StoreLocationPoint[];
};

function googleMapsUrl(latitude: number, longitude: number) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
}

function googleMapsAddressUrl(address: string, city?: string) {
  const q = [address, city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

const locationsCache = new Map<string, StoreLocationsData>();

export function useStoreLocations(
  storeId?: string | null,
  fallbackStoreName?: string,
) {
  const [data, setData] = useState<StoreLocationsData | null>(() =>
    storeId ? locationsCache.get(storeId) || null : null,
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!storeId) {
      setData(null);
      return;
    }
    const cached = locationsCache.get(storeId);
    if (cached) {
      setData(cached);
    }
    let active = true;
    setLoading(!cached);
    void (async () => {
      try {
        const db = getSupabase();
        if (!db) return;
        const [storeRes, pointsRes] = await Promise.all([
          db
            .from("stores")
            .select(
              "name,city,business_mode,physical_address,latitude,longitude",
            )
            .eq("id", storeId)
            .maybeSingle(),
          db
            .from("store_pickup_points")
            .select("id,name,city,address,latitude,longitude,instructions")
            .eq("store_id", storeId)
            .eq("is_active", true)
            .order("created_at"),
        ]);
        if (!active) return;
        const storeRow = storeRes.data as {
          name?: string;
          city?: string;
          business_mode?: string;
          physical_address?: string | null;
          latitude?: number | null;
          longitude?: number | null;
        } | null;
        const points = Array.isArray(pointsRes.data)
          ? (pointsRes.data as StoreLocationPoint[])
          : [];
        const next: StoreLocationsData = {
          storeName: storeRow?.name || fallbackStoreName || "Tienda",
          city: storeRow?.city || "",
          businessMode: storeRow?.business_mode || "virtual",
          physicalAddress: storeRow?.physical_address || null,
          latitude:
            storeRow?.latitude != null && Number.isFinite(Number(storeRow.latitude))
              ? Number(storeRow.latitude)
              : null,
          longitude:
            storeRow?.longitude != null &&
            Number.isFinite(Number(storeRow.longitude))
              ? Number(storeRow.longitude)
              : null,
          pickupPoints: points.map((pt) => ({
            ...pt,
            latitude:
              pt.latitude != null && Number.isFinite(Number(pt.latitude))
                ? Number(pt.latitude)
                : null,
            longitude:
              pt.longitude != null && Number.isFinite(Number(pt.longitude))
                ? Number(pt.longitude)
                : null,
          })),
        };
        locationsCache.set(storeId, next);
        setData(next);
      } catch {
        // Keep cached or null on transient error.
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [storeId, fallbackStoreName]);

  const hasPhysical = Boolean(
    data &&
      ["physical", "hybrid"].includes(data.businessMode) &&
      data.physicalAddress?.trim(),
  );
  const hasAnyLocation = hasPhysical || Boolean(data?.pickupPoints.length);

  return { data, loading, hasPhysical, hasAnyLocation };
}

export function StoreLocationsDialog({
  open,
  onClose,
  data,
  hasPhysical,
}: {
  open: boolean;
  onClose: () => void;
  data: StoreLocationsData | null;
  hasPhysical: boolean;
}) {
  if (!data) return null;
  const hasMainCoords =
    data.latitude != null &&
    data.longitude != null &&
    Number.isFinite(data.latitude) &&
    Number.isFinite(data.longitude);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="pickup-dialog"
      title={
        hasPhysical
          ? "Ubicación y puntos de recojo"
          : "Puntos de recojo de la tienda"
      }
    >
      <div className="pickup-modal-list">
        <p className="field-hint">
          Coordina con {data.storeName} el horario y la disponibilidad antes de
          acudir.
        </p>
        {hasPhysical && (
          <article className="pickup-modal-item">
            <div>
              <span className="pickup-modal-tag">Local físico</span>
              <h3>{data.storeName}</h3>
              <p>
                {data.physicalAddress}
                {data.city ? ` · ${data.city}` : ""}
              </p>
            </div>
            <a
              className="button outlined"
              href={
                hasMainCoords
                  ? googleMapsUrl(data.latitude!, data.longitude!)
                  : googleMapsAddressUrl(data.physicalAddress!, data.city)
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              <Navigation size={14} aria-hidden="true" /> Ver en el mapa
            </a>
          </article>
        )}
        {data.pickupPoints.map((point) => {
          const hasPointCoords =
            point.latitude != null &&
            point.longitude != null &&
            Number.isFinite(point.latitude) &&
            Number.isFinite(point.longitude);
          return (
            <article className="pickup-modal-item" key={point.id}>
              <div>
                <span className="pickup-modal-tag">Punto de recojo</span>
                <h3>{point.name}</h3>
                <p>
                  {point.address}
                  {point.city ? ` · ${point.city}` : ""}
                </p>
                {point.instructions && (
                  <small className="field-hint">{point.instructions}</small>
                )}
              </div>
              <a
                className="button outlined"
                href={
                  hasPointCoords
                    ? googleMapsUrl(point.latitude!, point.longitude!)
                    : googleMapsAddressUrl(point.address, point.city)
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation size={14} aria-hidden="true" /> Ver en el mapa
              </a>
            </article>
          );
        })}
      </div>
    </Dialog>
  );
}

export function StorePickupLocationCard({
  storeId,
  storeName,
  selectedPointId,
  deliveryAddress,
  kicker = "Ubicación de entrega / recojo",
  compact = false,
}: {
  storeId: string;
  storeName?: string;
  selectedPointId?: string;
  deliveryAddress?: string | null;
  kicker?: string;
  compact?: boolean;
}) {
  const { data, hasPhysical, hasAnyLocation } = useStoreLocations(
    storeId,
    storeName,
  );
  const [open, setOpen] = useState(false);

  if (!data || !hasAnyLocation) return null;

  const selectedPoint =
    (selectedPointId
      ? data.pickupPoints.find((pt) => pt.id === selectedPointId)
      : undefined) ||
    (deliveryAddress
      ? data.pickupPoints.find(
          (pt) =>
            deliveryAddress.includes(pt.name) ||
            deliveryAddress.includes(pt.address),
        )
      : undefined) ||
    (!hasPhysical ? data.pickupPoints[0] : undefined);

  const primaryTitle = selectedPoint
    ? selectedPoint.name
    : hasPhysical
      ? "Local físico de la tienda"
      : data.pickupPoints[0]?.name || "Punto de recojo";

  const primaryAddress = selectedPoint
    ? `${selectedPoint.address}${selectedPoint.city ? ` · ${selectedPoint.city}` : ""}`
    : hasPhysical
      ? `${data.physicalAddress}${data.city ? ` · ${data.city}` : ""}`
      : "";

  const primaryInstructions = selectedPoint?.instructions || null;

  const mapHref = selectedPoint
    ? selectedPoint.latitude != null && selectedPoint.longitude != null
      ? googleMapsUrl(selectedPoint.latitude, selectedPoint.longitude)
      : googleMapsAddressUrl(selectedPoint.address, selectedPoint.city)
    : hasPhysical
      ? data.latitude != null && data.longitude != null
        ? googleMapsUrl(data.latitude, data.longitude)
        : googleMapsAddressUrl(data.physicalAddress!, data.city)
      : null;

  const totalLocations = (hasPhysical ? 1 : 0) + data.pickupPoints.length;

  return (
    <>
      <div
        className={`pickup-location-card${compact ? " is-compact" : ""}`}
        role="region"
        aria-label={kicker}
      >
        <div className="pickup-location-card-main">
          <span className="pickup-location-card-icon" aria-hidden="true">
            <MapPin size={17} />
          </span>
          <div className="pickup-location-card-copy">
            <span className="pickup-location-card-kicker">{kicker}</span>
            <strong>{primaryTitle}</strong>
            {primaryAddress && <p>{primaryAddress}</p>}
            {primaryInstructions && <small>{primaryInstructions}</small>}
          </div>
        </div>
        <div className="pickup-location-card-actions">
          {mapHref && (
            <a
              className="pickup-location-map-link"
              href={mapHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Navigation size={13} aria-hidden="true" />
              Mapa
            </a>
          )}
          <button
            type="button"
            className="pickup-location-modal-btn"
            onClick={() => setOpen(true)}
          >
            {totalLocations > 1
              ? `Ver ${totalLocations} ubicaciones`
              : "Ver detalles"}
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <StoreLocationsDialog
        open={open}
        onClose={() => setOpen(false)}
        data={data}
        hasPhysical={hasPhysical}
      />
    </>
  );
}

export function ChatLocationsButton({
  storeId,
  storeName,
  onOpenModal,
}: {
  storeId: string;
  storeName?: string;
  onOpenModal?: () => void;
}) {
  const { data, hasPhysical, hasAnyLocation } = useStoreLocations(
    storeId,
    storeName,
  );
  const [open, setOpen] = useState(false);

  if (!data || !hasAnyLocation) return null;

  return (
    <>
      <button
        type="button"
        className="workflow-trigger-compact"
        onClick={() => {
          setOpen(true);
          onOpenModal?.();
        }}
      >
        <MapPin size={14} aria-hidden="true" />
        <span>Ver ubicaciones</span>
      </button>
      <StoreLocationsDialog
        open={open}
        onClose={() => setOpen(false)}
        data={data}
        hasPhysical={hasPhysical}
      />
    </>
  );
}
