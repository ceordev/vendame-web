"use client";
import { useState, type CSSProperties } from "react";
import { Check, History, Paperclip } from "lucide-react";
import { getOrderSteps } from "@/lib/order-progress";
import { first, orderLabels, type OrderData } from "@/lib/orders";
import { ShippingDocuments } from "./shipping-documents";
import type { OrderEvent } from "@/lib/order-events";
import { OrderEventCard } from "./order-event-card";
import { Dialog } from "./dialog";

export function OrderHistory({
  order,
  events,
  error,
  more,
  onRetry,
  onMore,
  brandStyle,
  hasBrand = false,
}: {
  order: OrderData;
  events: OrderEvent[];
  error: boolean;
  more: boolean;
  onRetry: () => void;
  onMore: () => void;
  brandStyle?: CSSProperties;
  hasBrand?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const shipment = first(order.shipments);
  const documentCount = [
    shipment?.package_photo_url,
    shipment?.label_photo_url,
  ].filter(Boolean).length;
  const hasOpenDispute = order.disputes?.some((d) =>
    ["chat_resolution", "escalated"].includes(d.status),
  );
  const steps = getOrderSteps(order, events);
  const current = steps.findIndex((step) => !step.done);
  return (
    <section
      className="content-card order-history"
      aria-labelledby="order-history-heading"
    >
      <div className="order-history-heading">
        <div>
          <span className="eyebrow">PASO A PASO</span>
          <h2 id="order-history-heading">Historial del pedido</h2>
        </div>
        <span
          className={`order-status-pill${hasOpenDispute ? " is-danger" : ""}`}
        >
          {hasOpenDispute
            ? "Reclamo abierto"
            : orderLabels[order.status] || order.status}
        </span>
      </div>
      <ol className="order-progress" aria-label="Estados del pedido">
        {steps.map((step, index) => (
          <li
            key={step.key}
            className={
              step.done
                ? "is-done"
                : index === current
                  ? "is-current"
                  : "is-pending"
            }
            aria-current={index === current ? "step" : undefined}
          >
            <span className="order-step-dot" aria-hidden="true">
              {step.done ? <Check size={15} /> : index + 1}
            </span>
            <div>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </div>
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert">
          No se pudo cargar el historial.{" "}
          <button className="text-link" onClick={onRetry}>
            Reintentar
          </button>
        </p>
      )}
      <div className="order-history-actions">
        <button
          type="button"
          className="order-action-pill-btn"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <History size={15} aria-hidden="true" />
          Ver todos los movimientos
        </button>
        {documentCount > 0 && (
          <button
            type="button"
            className="order-action-pill-btn"
            aria-haspopup="dialog"
            onClick={() => setDocumentsOpen(true)}
          >
            <Paperclip size={15} aria-hidden="true" />
            Ver comprobantes de envío ({documentCount})
          </button>
        )}
      </div>
      <p className="field-hint" style={{ margin: 0 }}>
        {documentCount > 0
          ? "Cada cambio también queda registrado en el chat."
          : "Cada cambio también queda registrado en el chat. Este pedido aún no tiene comprobantes de envío adjuntos."}
      </p>
      <Dialog
        open={documentsOpen}
        onClose={() => setDocumentsOpen(false)}
        title="Comprobantes de envío"
        className={`proof-viewer-dialog order-documents-dialog${hasBrand ? " branded-order-dialog" : ""}`}
        style={brandStyle}
      >
        {documentsOpen && shipment && (
          <ShippingDocuments shipment={shipment} inModal />
        )}
      </Dialog>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Todos los movimientos del pedido"
        className={`order-history-dialog${hasBrand ? " branded-order-dialog" : ""}`}
        style={brandStyle}
      >
        {error ? (
          <p role="alert">
            No se pudo cargar el historial.{" "}
            <button className="text-link" onClick={onRetry}>
              Reintentar
            </button>
          </p>
        ) : (
          <>
            {more && (
              <button className="text-link" onClick={onMore}>
                Ver eventos anteriores
              </button>
            )}
            <div className="order-timeline">
              {events.map((event) => (
                <OrderEventCard key={event.id} event={event} link={false} />
              ))}
            </div>
            {!events.length && (
              <p>Aún no hay movimientos registrados para este pedido.</p>
            )}
          </>
        )}
      </Dialog>
    </section>
  );
}
