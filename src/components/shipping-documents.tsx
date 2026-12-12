import type { OrderData } from "@/lib/orders";
import { ProtectedImage } from "./protected-image";
export function ShippingDocuments({
  shipment,
}: {
  shipment: OrderData["shipments"][number];
}) {
  const documents = [
    {
      kind: "package",
      url: shipment.package_photo_url,
      title: "Paquete preparado",
      alt: "Foto del paquete preparado",
      description: "Foto de los productos embalados antes del envío.",
    },
    {
      kind: "receipt",
      url: shipment.label_photo_url,
      title: "Comprobante del transportista",
      alt: "Comprobante del transportista",
      description: "Guía o recibo de envío con el número de seguimiento.",
    },
  ].filter((doc) => !!doc.url);
  if (!documents.length) return null;
  return (
    <div className="shipping-documents">
      <h3>Comprobantes de envío</h3>
      <div className="delivery-documents">
        {documents.map((doc) => (
          <figure key={doc.kind}>
            <ProtectedImage url={doc.url!} alt={doc.alt} showAction />
            <figcaption>
              <strong>{doc.title}</strong>
              <span>{doc.description}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="field-hint">
        Estas fotos documentan el despacho. La recepción de los productos la
        confirma el comprador.
      </p>
    </div>
  );
}
