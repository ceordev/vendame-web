import { first, type OrderData } from "@/lib/orders";
import { ProtectedImage } from "./protected-image";

export function OrderDelivery({ order }: { order: OrderData }) {
  const shipment = first(order.shipments);
  const carrier = order.delivery_method === "carrier";
  const pickup = order.delivery_method === "pickup";
  const storePickup =
    order.delivery_method === "local_delivery" &&
    order.local_delivery_mode === "store_pickup";
  const title = carrier
    ? "Envío del pedido"
    : pickup
      ? "Encuentro en persona"
      : storePickup
        ? "Recojo en tienda"
        : "Entrega a domicilio";
  const estimateLabel = pickup
    ? "Lugar y horario del encuentro"
    : storePickup
      ? "Horario de recojo"
      : "Entrega estimada";
  return (
    <section
      className="content-card order-section order-delivery"
      aria-labelledby="order-delivery-heading"
    >
      <h2 id="order-delivery-heading">{title}</h2>
      <p>
        {carrier
          ? "Consulta el transportista, el número de seguimiento y las fotos que registró la tienda al despachar."
          : pickup
            ? "Aquí encontrarás el punto y el horario que acordaste con la tienda."
            : storePickup
              ? "Revisa cuándo puedes pasar a recoger tus productos."
              : "Consulta quién lleva tu pedido y cuándo está prevista la entrega."}
      </p>
      <dl className="delivery-facts">
        {order.delivery_notes && (
          <div>
            <dt>Lo acordado</dt>
            <dd>{order.delivery_notes}</dd>
          </div>
        )}
        {shipment?.carrier && (
          <div>
            <dt>{carrier ? "Transportista" : "Repartidor o servicio"}</dt>
            <dd>{shipment.carrier}</dd>
          </div>
        )}
        {shipment?.tracking_number && (
          <div>
            <dt>Número de seguimiento</dt>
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
      {(shipment?.package_photo_url || shipment?.label_photo_url) && (
        <>
          <div className="delivery-documents">
            {shipment.package_photo_url && (
              <figure>
                <ProtectedImage
                  url={shipment.package_photo_url}
                  alt="Foto del paquete preparado"
                />
                <figcaption>
                  <strong>Paquete preparado</strong>
                  <span>Foto de los productos embalados antes del envío.</span>
                </figcaption>
              </figure>
            )}
            {shipment.label_photo_url && (
              <figure>
                <ProtectedImage
                  url={shipment.label_photo_url}
                  alt="Comprobante del transportista"
                />
                <figcaption>
                  <strong>Comprobante del transportista</strong>
                  <span>
                    Foto de la guía o recibo de envío, donde figura el número de
                    seguimiento.
                  </span>
                </figcaption>
              </figure>
            )}
          </div>
          <p className="field-hint">
            Estas fotos documentan el despacho. La recepción de los productos la
            confirma el comprador.
          </p>
        </>
      )}
    </section>
  );
}
