import { ChevronDown } from "lucide-react";
import { first, type OrderData } from "@/lib/orders";
import {
  AGENCY_ADDRESS_PREFIX,
  HOME_COURIER_ADDRESS_PREFIX,
  describeCarrierDeliveryMode,
} from "@/lib/delivery-modes";
import { ShippingDocuments } from "./shipping-documents";

function stripAddressPrefix(address?: string | null): string {
  const raw = String(address || "").trim();
  if (raw.startsWith(AGENCY_ADDRESS_PREFIX)) {
    return raw.slice(AGENCY_ADDRESS_PREFIX.length).trim();
  }
  if (raw.startsWith(HOME_COURIER_ADDRESS_PREFIX)) {
    return raw.slice(HOME_COURIER_ADDRESS_PREFIX.length).trim();
  }
  return raw;
}

export function OrderDelivery({ order }: { order: OrderData }) {
  const shipment = first(order.shipments);
  const requestMeta = first(order.direct_purchase_requests);
  const countryCode = order.stores?.country_code;
  const rawAddress = requestMeta?.delivery_address || "";
  const cleanAddress = stripAddressPrefix(rawAddress);
  const destinationCity = requestMeta?.delivery_city?.trim() || "";
  const carrier = order.delivery_method === "carrier";
  const isAgencyCarrier =
    carrier && rawAddress.startsWith(AGENCY_ADDRESS_PREFIX);
  const pickup = order.delivery_method === "pickup";
  const storePickup =
    order.delivery_method === "local_delivery" &&
    order.local_delivery_mode === "store_pickup";

  const modeLabel = describeCarrierDeliveryMode(
    order.delivery_method,
    order.local_delivery_mode,
    rawAddress,
    countryCode,
  );
  const title = carrier
    ? modeLabel
    : pickup
      ? "Encuentro en persona"
      : storePickup
        ? "Recojo en tienda"
        : "Entrega a domicilio";

  const carrierLabel = carrier
    ? isAgencyCarrier
      ? "Empresa / transporte"
      : countryCode === "MX"
        ? "Paquetería"
        : "Transportista"
    : pickup
      ? "Persona o referencia"
      : storePickup
        ? "Punto o encargado"
        : "Repartidor o servicio";

  const trackingLabel =
    carrier && countryCode === "MX"
      ? "Número de guía / seguimiento"
      : carrier
        ? "Número de seguimiento"
        : "Referencia de entrega";

  const estimateLabel = pickup
    ? "Lugar y horario del encuentro"
    : storePickup
      ? "Horario de recojo"
      : isAgencyCarrier
        ? "Llegada estimada"
        : "Entrega estimada";

  const addressLabel = isAgencyCarrier
    ? "Sucursal / agencia de retiro"
    : pickup || storePickup
      ? "Punto acordado"
      : "Dirección de entrega";

  return (
    <details
      className="content-card order-section order-delivery order-collapsible"
      open={Boolean(shipment)}
      aria-labelledby="order-delivery-heading"
    >
      <summary className="order-collapsible-summary">
        <h2 id="order-delivery-heading">{title}</h2>
        <ChevronDown
          size={18}
          className="order-collapsible-chevron"
          aria-hidden="true"
        />
      </summary>
      <div className="order-collapsible-body">
        <p>
          {carrier
            ? isAgencyCarrier
              ? "Consulta la empresa de transporte, el número de seguimiento y las fotos registradas para el retiro en agencia o sucursal."
              : "Consulta la paquetería o transportista, el número de seguimiento y las fotos que registró la tienda al despachar."
            : pickup
              ? "Aquí encontrarás el punto y el horario que acordaste con la tienda."
              : storePickup
                ? "Revisa cuándo puedes pasar a recoger tus productos."
                : "Consulta quién lleva tu pedido y cuándo está prevista la entrega."}
        </p>
        <dl className="delivery-facts">
          <div>
            <dt>Modalidad</dt>
            <dd>{modeLabel}</dd>
          </div>
          {destinationCity && (
            <div>
              <dt>Ciudad de destino</dt>
              <dd>{destinationCity}</dd>
            </div>
          )}
          {cleanAddress && (
            <div>
              <dt>{addressLabel}</dt>
              <dd>{cleanAddress}</dd>
            </div>
          )}
          {order.delivery_notes && (
            <div>
              <dt>Lo acordado</dt>
              <dd>{order.delivery_notes}</dd>
            </div>
          )}
          {shipment?.carrier && (
            <div>
              <dt>{carrierLabel}</dt>
              <dd>{shipment.carrier}</dd>
            </div>
          )}
          {shipment?.tracking_number && (
            <div>
              <dt>{trackingLabel}</dt>
              <dd>{shipment.tracking_number}</dd>
            </div>
          )}
          {shipment?.estimated_delivery_text && (
            <div>
              <dt>{estimateLabel}</dt>
              <dd>{shipment.estimated_delivery_text}</dd>
            </div>
          )}
          {shipment?.delivery_notes &&
            shipment.delivery_notes !== order.delivery_notes && (
              <div>
                <dt>Indicaciones de la tienda</dt>
                <dd>{shipment.delivery_notes}</dd>
              </div>
            )}
        </dl>
        {!shipment && (
          <p className="delivery-pending">
            {["completed", "cancelled", "refunded"].includes(order.status)
              ? "No hay datos de entrega registrados para este pedido."
              : carrier
                ? "La tienda todavía no registró el envío."
                : "La tienda todavía no registró los detalles de esta entrega."}
          </p>
        )}
        {shipment && <ShippingDocuments shipment={shipment} />}
      </div>
    </details>
  );
}
