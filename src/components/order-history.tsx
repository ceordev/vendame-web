"use client";
import { useState } from "react";
import { Check, History } from "lucide-react";
import { getOrderSteps } from "@/lib/order-progress";
import { orderLabels, type OrderData } from "@/lib/orders";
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
}: {
  order: OrderData;
  events: OrderEvent[];
  error: boolean;
  more: boolean;
  onRetry: () => void;
  onMore: () => void;
}) {
  const [open, setOpen] = useState(false);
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
        <span className="order-status-pill">
          {orderLabels[order.status] || order.status}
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
      <button
        className="button outlined order-history-button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <History size={18} aria-hidden="true" />
        Ver todos los movimientos
      </button>
      <p className="field-hint">
        Cada cambio también queda registrado en el chat.
      </p>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Todos los movimientos del pedido"
        className="order-history-dialog"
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
