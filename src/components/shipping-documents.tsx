"use client";
import { useState } from "react";
import { ZoomIn } from "lucide-react";
import type { OrderData } from "@/lib/orders";
import { ProtectedImage } from "./protected-image";
import { Dialog } from "./dialog";

export function ShippingDocuments({
  shipment,
  inModal = false,
}: {
  shipment: OrderData["shipments"][number];
  inModal?: boolean;
}) {
  const [zoomDoc, setZoomDoc] = useState<{
    url: string;
    title: string;
    alt: string;
  } | null>(null);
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
      {!inModal && <h3>Comprobantes de envío</h3>}
      <div className="delivery-documents is-normalized">
        {documents.map((doc) => (
          <figure key={doc.kind} className="shipping-doc-card">
            {inModal ? (
              <ProtectedImage
                url={doc.url!}
                alt={doc.alt}
                showAction
                largeZoom
              />
            ) : (
              <div className="shipping-doc-thumb-wrap">
                <ProtectedImage
                  url={doc.url!}
                  alt={doc.alt}
                  onClick={() =>
                    setZoomDoc({
                      url: doc.url!,
                      title: doc.title,
                      alt: doc.alt,
                    })
                  }
                />
                <button
                  type="button"
                  className="order-action-pill-btn shipping-doc-zoom-btn"
                  onClick={() =>
                    setZoomDoc({
                      url: doc.url!,
                      title: doc.title,
                      alt: doc.alt,
                    })
                  }
                >
                  <ZoomIn size={14} aria-hidden="true" />
                  Ampliar con lupa
                </button>
              </div>
            )}
            <figcaption>
              <strong>{doc.title}</strong>
              <span>{doc.description}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="field-hint" style={{ margin: 0 }}>
        Estas fotos documentan el despacho. La recepción de los productos la
        confirma el comprador.
      </p>
      {zoomDoc && (
        <Dialog
          open
          title={zoomDoc.title}
          className="proof-viewer-dialog"
          onClose={() => setZoomDoc(null)}
        >
          <ProtectedImage
            url={zoomDoc.url}
            alt={zoomDoc.alt}
            showAction
            largeZoom
          />
        </Dialog>
      )}
    </div>
  );
}
