"use client";
import Link from "next/link";
import {
  CheckCircle2,
  Package,
  Handshake,
  Truck,
  CircleAlert,
} from "lucide-react";
import {
  eventOrderId,
  orderEventTitle,
  resolutionLabels,
  type OrderEvent,
} from "@/lib/order-events";
import { money } from "@/lib/types";
import { formatDisputeReason } from "@/lib/disputes";
import { ProtectedImage } from "./protected-image";
import { PaidCancelledDisputeButton } from "./purchase-card";

export function OrderEventCard({
  event,
  orderBase = "/compras",
  link = true,
  evidenceUrls = [],
  seller = false,
  onUpdated,
}: {
  event: OrderEvent;
  orderBase?: string;
  link?: boolean;
  evidenceUrls?: string[];
  seller?: boolean;
  onUpdated?: () => Promise<void>;
}) {
  const data = event.event_data || {};
  const text = (key: string) =>
    typeof data[key] === "string" ? (data[key] as string) : "";
  const id = eventOrderId(event);
  const Icon = event.event_type?.startsWith("dispute_resolution")
    ? Handshake
    : event.event_type === "dispute_opened" ||
        event.event_type === "order_cancelled"
      ? CircleAlert
      : ["order_shipped", "shipment_updated"].includes(event.event_type || "")
        ? Truck
        : [
              "order_received",
              "order_completed",
              "order_refunded",
              "cancellation_refund_received",
            ].includes(event.event_type || "")
          ? CheckCircle2
          : Package;
  const items = Array.isArray(data.items) ? data.items : [];
  const evidence = [
    ...new Set(
      [
        ...evidenceUrls,
        ...(Array.isArray(data.evidence_urls) ? data.evidence_urls : []),
      ].filter((url): url is string => typeof url === "string" && !!url),
    ),
  ];
  const displayContent = (() => {
    const raw = event.content || "";
    if (!raw) return "";
    if (
      seller &&
      (event.event_type === "purchase_request_confirmed" ||
        raw.includes("Ya puedes realizar el pago"))
    ) {
      return raw.includes("Confirmación directa")
        ? "La orden se confirmó automáticamente (confirmación directa). Esperando que el comprador realice el pago y envíe su comprobante."
        : "Confirmaste la disponibilidad de la orden de compra. Esperando que el comprador realice el pago y envíe su comprobante.";
    }
    if (!seller && event.event_type === "purchase_request_paid") {
      return raw.replace(
        /^El cliente indicó que ya realizó el pago/i,
        "Indicaste que ya realizaste el pago",
      );
    }
    return raw
      .replace(/\bSe abrio\b/g, "Se abrió")
      .replace(/\bregistro\b/g, "registró")
      .replace(/\bconfirmo\b/g, "confirmó")
      .replace(/\brecibio\b/g, "recibió")
      .replace(/\bdevolucion\b/g, "devolución")
      .replace(/\bsolucion\b/g, "solución")
      .replace(/\benvio\b/g, "envío");
  })();
  return (
    <article className="order-event-card" aria-label={orderEventTitle(event)}>
      <div className="order-event-heading">
        <Icon size={22} aria-hidden="true" />
        <div>
          <span className="eyebrow">
            {id ? `PEDIDO #${id.slice(0, 8)}` : "SEGUIMIENTO DEL PEDIDO"}
          </span>
          <h3>{orderEventTitle(event)}</h3>
        </div>
      </div>
      {displayContent && <p>{displayContent}</p>}
      {text("resolution_type") && (
        <strong>
          {resolutionLabels[text("resolution_type")] || "Acuerdo directo"}
        </strong>
      )}
      <dl>
        {(
          [
            ["reason", "Motivo"],
            [
              "carrier",
              data.delivery_method === "local_delivery"
                ? "Entrega"
                : "Transporte",
            ],
            ["tracking_number", "Seguimiento"],
            [
              "estimated_delivery",
              data.delivery_method === "pickup"
                ? "Punto y horario"
                : data.local_delivery_mode === "store_pickup"
                  ? "Horario de recojo"
                  : "Entrega estimada",
            ],
            ["delivery_notes", "Indicaciones"],
            ["reference", "Referencia"],
            ["details", "Detalles"],
            ["notes", "Condiciones"],
          ] as const
        ).map(
          ([key, label]) =>
            text(key) && (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  {key === "reason"
                    ? formatDisputeReason(text(key))
                    : text(key)}
                </dd>
              </div>
            ),
        )}
        {typeof data.amount === "number" && text("currency") && (
          <div>
            <dt>Importe</dt>
            <dd>{money(data.amount, text("currency"))}</dd>
          </div>
        )}
        {text("return_shipping_payer") && (
          <div>
            <dt>Envío de devolución a cargo de</dt>
            <dd>
              {(
                {
                  buyer: "Comprador",
                  seller: "Vendedor",
                  shared: "Ambas partes",
                  to_agree: "Por acordar",
                } as Record<string, string>
              )[text("return_shipping_payer")] || "Por acordar"}
            </dd>
          </div>
        )}
        {data.resolution_type === "replacement" && (
          <div>
            <dt>Devolución del original</dt>
            <dd>
              {data.replacement_requires_return ? "Requerida" : "No requerida"}
            </dd>
          </div>
        )}
      </dl>
      {data.scope === "whole_order" && <p>Reclamo sobre todo el pedido.</p>}
      {!!items.length && (
        <ul>
          {items.map((item, index) => {
            if (!item || typeof item !== "object") return null;
            const row = item as Record<string, unknown>;
            return (
              <li key={index}>
                {[row.title, row.variant_name, row.color]
                  .filter((v) => typeof v === "string")
                  .join(" · ")}
                {typeof row.quantity === "number" ? ` × ${row.quantity}` : ""}
              </li>
            );
          })}
        </ul>
      )}
      {event.event_type === "dispute_opened" && !!evidence.length && (
        <div className="chat-evidence" aria-label="Evidencias del reclamo">
          {evidence.map((url, index) => (
            <ProtectedImage
              key={url}
              url={url}
              alt={`Evidencia del reclamo ${index + 1}`}
              showAction
            />
          ))}
        </div>
      )}
      {event.event_type === "purchase_request_cancelled" &&
        !seller &&
        data.had_payment === true &&
        typeof data.request_id === "string" && (
          <div style={{ marginTop: 8 }}>
            <PaidCancelledDisputeButton
              requestId={data.request_id}
              onOpened={onUpdated}
            />
          </div>
        )}
      {link && id && (
        <Link className="text-link" href={`${orderBase}/${id}`}>
          {event.event_type === "order_shipped" ||
          event.event_type === "shipment_updated"
            ? "Ver seguimiento"
            : event.event_type === "order_completed"
              ? "Ver y calificar"
              : "Ver pedido"}
        </Link>
      )}
      <time dateTime={event.created_at}>
        {new Date(event.created_at).toLocaleString("es-419", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </time>
    </article>
  );
}
