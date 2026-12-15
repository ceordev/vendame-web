"use client";
import { Globe2, MapPinOff } from "lucide-react";
import { currencyName, type Store } from "@/lib/types";
import { useDeliveryLocation } from "./delivery-location";
import { evaluateShippingCoverage } from "@/lib/shipping-coverage";

export function ShippingZoneNotice({
  store,
  productAllowsNational = true,
}: {
  store: Store;
  productAllowsNational?: boolean;
}) {
  const { location: delivery } = useDeliveryLocation();
  const { covered, summary, targetLabel } = evaluateShippingCoverage(
    store,
    delivery,
    productAllowsNational,
  );
  const storeCountry = (store.countryCode || "BO").toUpperCase();
  const targetCountry = (delivery.countryCode || "BO").toUpperCase();

  if (!covered) {
    return (
      <div className="shipping-zone-notice" role="status">
        <MapPinOff size={18} aria-hidden="true" />
        <div>
          <strong>No hace envíos a tu zona ({targetLabel})</strong>
          <span>
            {summary}. Puedes cambiar tu lugar de entrega o consultar por chat si
            coordinan envíos especiales.
          </span>
        </div>
      </div>
    );
  }

  if (storeCountry !== targetCountry) {
    return (
      <div className="shipping-zone-notice is-international" role="status">
        <Globe2 size={18} aria-hidden="true" />
        <div>
          <strong>
            Envío internacional · Precios en {currencyName(store.currency)} (
            {store.currency})
          </strong>
          <span>
            Esta tienda realiza envíos a {targetLabel}. Al ser una compra
            internacional, acuerda el medio de pago y el tipo de cambio
            directamente en el chat.
          </span>
        </div>
      </div>
    );
  }

  return null;
}
