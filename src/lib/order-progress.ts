import { first, type OrderData } from "./orders";
import type { OrderEvent } from "./order-events";
export type OrderStep = {
  key: string;
  title: string;
  description: string;
  done: boolean;
};

export function getOrderSteps(
  order: OrderData,
  events: OrderEvent[],
): OrderStep[] {
  const recorded = (type: string) =>
    events.some((event) => event.event_type === type);
  const dispute =
    order.disputes.find((item) =>
      item.dispute_resolution_proposals.some((p) => p.status === "accepted"),
    ) || first(order.disputes);
  const isUnconfirmedPaymentDispute =
    Boolean(dispute) &&
    !recorded("order_payment_received") &&
    events.some(
      (event) =>
        event.event_type === "dispute_opened" &&
        (event.event_data?.source === "cancelled_paid_request" ||
          String(event.content || "").includes("orden cerrada")),
    );
  const paymentDone =
    !isUnconfirmedPaymentDispute &&
    (recorded("order_payment_received") ||
      [
        "payment_received",
        "processing",
        "shipped",
        "delivered",
        "completed",
        "refunded",
      ].includes(order.status));
  const payment: OrderStep = isUnconfirmedPaymentDispute
    ? {
        key: "payment",
        title: "Pago informado (sin confirmar por la tienda)",
        description:
          "El comprador registró un pago y la orden fue cerrada sin confirmación de la tienda.",
        done: true,
      }
    : {
        key: "payment",
        title: "Pago confirmado",
        description: "La tienda confirma que recibió el pago directo.",
        done: paymentDone,
      };
  const cancellation = first(order.order_cancellations);
  const accepted = dispute?.dispute_resolution_proposals.find(
    (p) => p.status === "accepted",
  );
  const dispatched =
    !!first(order.shipments) ||
    recorded("order_shipped") ||
    ["shipped", "delivered"].includes(order.status);
  const title =
    order.delivery_method === "pickup"
      ? "Listo para el encuentro"
      : order.local_delivery_mode === "store_pickup" &&
          order.delivery_method === "local_delivery"
        ? "Listo para recoger"
        : order.delivery_method === "local_delivery"
          ? "En camino a tu domicilio"
          : "Pedido despachado";
  const shippingDone = dispatched || (!dispute && order.status === "completed");
  const preparingTitle =
    order.delivery_method === "pickup"
      ? "Preparando el encuentro"
      : order.delivery_method === "local_delivery" &&
          order.local_delivery_mode === "store_pickup"
        ? "Preparando el recojo"
        : order.delivery_method === "local_delivery"
          ? "Preparando la entrega a domicilio"
          : "Preparando el envío";
  const shipping: OrderStep = {
    key: "shipping",
    title: shippingDone ? title : preparingTitle,
    description: shippingDone
      ? "La tienda registró la salida o disponibilidad del pedido."
      : "La tienda prepara los productos y coordina la entrega.",
    done: shippingDone,
  };
  if (
    cancellation ||
    order.status === "cancelled" ||
    (order.status === "refunded" && !dispute)
  ) {
    const paid = paymentDone || (cancellation?.refund_amount || 0) > 0;
    return [
      ...(paid ? [{ ...payment, done: true }] : []),
      {
        key: "cancelled",
        title: "Pedido cancelado",
        description: cancellation?.reason || "La compra fue cancelada.",
        done: true,
      },
      ...(paid
        ? [
            {
              key: "refund_sent",
              title: "Reembolso enviado",
              description: "La tienda registra la devolución del dinero.",
              done:
                !!cancellation?.direct_refund_sent_at ||
                order.status === "refunded",
            },
            {
              key: "refund_received",
              title: "Reembolso recibido",
              description:
                "El comprador comprueba y confirma el dinero recibido.",
              done:
                !!cancellation?.direct_refund_confirmed_at ||
                order.status === "refunded",
            },
          ]
        : []),
    ];
  }
  const base = [payment, ...(!dispute || dispatched ? [shipping] : [])];
  if (!dispute)
    return [
      ...base,
      {
        key: "completed",
        title: "Compra completada",
        description: "El comprador confirma que recibió sus productos.",
        done: order.status === "completed",
      },
    ];
  const steps: OrderStep[] = [
    ...base,
    {
      key: "claim",
      title: "Reclamo abierto",
      description: "Comprador y tienda coordinan una solución.",
      done: true,
    },
  ];
  if (!accepted)
    return [
      ...steps,
      {
        key: "proposal",
        title: "Propuesta de solución",
        description: dispute.dispute_resolution_proposals.some(
          (p) => p.status === "pending",
        )
          ? "La propuesta espera la respuesta de la otra parte."
          : "Las partes pueden presentar una nueva propuesta.",
        done: dispute.dispute_resolution_proposals.some(
          (p) => p.status === "pending",
        ),
      },
      {
        key: "agreement",
        title: "Acuerdo aceptado",
        description: "La otra parte debe aceptar las condiciones.",
        done: false,
      },
      {
        key: "fulfilled",
        title: "Cumplimiento confirmado",
        description: "Se registrará al finalizar los pasos del acuerdo.",
        done: false,
      },
    ];
  const progress = accepted.progress_status;
  const completed = progress === "completed";
  const returned = [
    "return_received",
    "refund_sent",
    "replacement_shipped",
    "completed",
  ].includes(progress);
  const needsReturn =
    accepted.resolution_type === "return_full_refund" ||
    (accepted.resolution_type === "replacement" &&
      accepted.replacement_requires_return);
  steps.push({
    key: "agreement",
    title: "Acuerdo aceptado",
    description: "Ambas partes aceptaron las condiciones de la solución.",
    done: true,
  });
  if (needsReturn)
    steps.push(
      {
        key: "return_shipped",
        title: "Devolución en camino",
        description: "El comprador comparte el seguimiento de la devolución.",
        done: progress === "return_shipped" || returned,
      },
      {
        key: "return_received",
        title: "Producto devuelto recibido",
        description: "La tienda confirma la recepción del producto original.",
        done: returned,
      },
    );
  if (
    ["full_refund_no_return", "partial_refund", "return_full_refund"].includes(
      accepted.resolution_type,
    )
  )
    steps.push(
      {
        key: "refund_sent",
        title: "Reembolso enviado",
        description: "La tienda registra el pago de la devolución.",
        done: progress === "refund_sent" || completed,
      },
      {
        key: "refund_received",
        title: "Dinero recibido",
        description: "El comprador confirma que recibió el importe acordado.",
        done: completed,
      },
    );
  else if (accepted.resolution_type === "replacement")
    steps.push(
      {
        key: "replacement_shipped",
        title: "Reemplazo en camino",
        description: "La tienda comparte el seguimiento del nuevo producto.",
        done: progress === "replacement_shipped" || completed,
      },
      {
        key: "replacement_received",
        title: "Reemplazo recibido",
        description: "El comprador confirma que recibió el reemplazo.",
        done: completed,
      },
    );
  else
    steps.push(
      {
        key: "reported",
        title: "Cumplimiento registrado",
        description: "Una de las partes registra que cumplió el acuerdo.",
        done: progress === "fulfillment_reported" || completed,
      },
      {
        key: "fulfilled",
        title: "Acuerdo completado",
        description: "La otra parte comprueba y confirma el cumplimiento.",
        done: completed,
      },
    );
  return steps;
}
