export type OrderEvent = {
  id: string;
  content?: string;
  created_at: string;
  event_type?: string;
  event_data?: Record<string, unknown> | null;
  system_order_id?: string | null;
};

export const orderEventSelect =
  "id,content,created_at,event_type,event_data,system_order_id";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function eventOrderId(event: OrderEvent): string | undefined {
  const value = event.system_order_id || event.event_data?.order_id;
  return typeof value === "string" && uuid.test(value) ? value : undefined;
}

export const resolutionLabels: Record<string, string> = {
  full_refund_no_return: "Reembolso total sin devolución",
  partial_refund: "Reembolso parcial",
  return_full_refund: "Devolución y reembolso total",
  replacement: "Reemplazo",
  other: "Otro acuerdo",
};
export const progressLabels: Record<string, string> = {
  agreement_accepted: "Acuerdo aceptado",
  return_shipped: "Devolución en camino",
  return_received: "Devolución recibida",
  refund_sent: "Reembolso enviado",
  replacement_shipped: "Reemplazo en camino",
  fulfillment_reported: "Cumplimiento informado",
  completed: "Acuerdo completado",
};
export function orderEventTitle(event: OrderEvent): string {
  const data = event.event_data || {};
  switch (event.event_type) {
    case "order_created":
      return "Pedido creado";
    case "order_payment_received":
      return "Pago directo confirmado";
    case "order_processing":
      return "Pedido en preparación";
    case "order_shipped":
      return data.delivery_method === "pickup"
        ? "Listo para el encuentro en persona"
        : data.delivery_method === "local_delivery"
          ? data.local_delivery_mode === "store_pickup"
            ? "Listo para recojo en tienda"
            : "En camino para entrega local"
          : "Pedido despachado";
    case "order_delivered":
      return "Entrega registrada, pendiente de confirmación";
    case "order_received":
      return "Recepción confirmada por el comprador";
    case "order_completed":
      return "Pedido finalizado";
    case "order_cancelled":
      return "Pedido cancelado";
    case "order_refunded":
      return "Pedido reembolsado";
    case "cancellation_refund_sent":
      return "Reembolso de cancelación enviado";
    case "cancellation_refund_received":
      return "Reembolso de cancelación recibido";
    case "shipment_updated":
      return "Seguimiento actualizado";
    case "dispute_opened":
      return "Reclamo abierto";
    case "dispute_resolution_proposed":
      return "Propuesta de solución";
    case "dispute_resolution_withdrawn":
      return "Propuesta sustituida";
    case "dispute_resolution_responded":
      return data.status === "accepted"
        ? "Propuesta aceptada"
        : "Propuesta rechazada";
    case "dispute_resolution_progress":
      return (
        progressLabels[String(data.progress_status)] || "Avance del acuerdo"
      );
    default:
      return "Actualización del pedido";
  }
}
