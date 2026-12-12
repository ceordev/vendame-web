"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import {
  orderDetailSelect,
  orderLabels,
  first,
  normalizeOrderRelations,
  type OrderResponse,
  type OrderData,
} from "@/lib/orders";
import { money } from "@/lib/types";
import { uploadImage, type UploadedImage, deleteImage } from "@/lib/media";
import { useShop } from "./providers";
import { ActionForm } from "./action-form";
import { DisputePanel } from "./dispute-panel";
import { ProtectedImage } from "./protected-image";
import { OrderEventCard } from "./order-event-card";
import { orderEventSelect, type OrderEvent } from "@/lib/order-events";
import { buildDisputeReason, disputeReasonOptions } from "@/lib/disputes";
export function OrderDetail({ id }: { id: string }) {
  const { user, ready, notice } = useShop();
  const router = useRouter();
  const workspace = usePathname().startsWith("/mi-tienda");
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(60);
  const [moreHistory, setMoreHistory] = useState(false);
  const [claimScope, setClaimScope] = useState("whole_order");
  const load = useCallback(
    async (background = false) => {
      if (!user) return;
      if (!background) setLoading(true);
      setError("");
      try {
        const { data, error } = await getSupabase()!
          .from("orders")
          .select(orderDetailSelect)
          .eq("id", id)
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          setError("El pedido no existe o no tienes acceso.");
          setOrder(null);
          return;
        }
        setOrder(normalizeOrderRelations(data as unknown as OrderResponse));
      } catch {
        setError("No se pudo cargar el pedido. Intenta nuevamente.");
      } finally {
        setLoading(false);
      }
    },
    [id, user],
  );
  const loadHistory = useCallback(async () => {
    if (!user) return;
    const { data, error } = await getSupabase()!
      .from("chat_messages")
      .select(orderEventSelect)
      .eq("message_type", "system_event")
      .or(`system_order_id.eq.${id},event_data->>order_id.eq.${id}`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(historyLimit + 1);
    setHistoryError(!!error);
    if (!error) {
      setMoreHistory((data?.length || 0) > historyLimit);
      setEvents(
        ((data || []).slice(0, historyLimit) as OrderEvent[]).reverse(),
      );
    }
  }, [id, user, historyLimit]);
  const refreshOrder = useCallback(async () => {
    await Promise.all([load(), loadHistory()]);
  }, [load, loadHistory]);
  useEffect(() => {
    setHistoryLimit(60);
    setEvents([]);
  }, [id]);
  useEffect(() => {
    if (!user) return;
    void loadHistory();
    const refresh = () => {
      if (document.visibilityState === "visible") {
        void load(true);
        void loadHistory();
      }
    };
    const db = getSupabase()!;
    const channel = db
      .channel(`order-tracking-${id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `id=eq.${id}`,
        },
        refresh,
      )
      .subscribe();
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      void db.removeChannel(channel);
    };
  }, [user, id, load, loadHistory]);
  useEffect(() => {
    if (user) void load();
    else if (ready) setLoading(false);
  }, [user, ready, load]);
  async function rpc(name: string, params: Record<string, unknown>) {
    const { data, error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "No se pudo completar la acción. Las condiciones o el estado del pedido pueden haber cambiado.",
      );
    notice("Pedido actualizado");
    await load();
    await loadHistory();
    return data;
  }
  async function chat() {
    if (!order || !user) return;
    try {
      const { data, error } = await getSupabase()!.rpc(
        "get_or_create_conversation",
        {
          p_buyer_id: order.buyer_id,
          p_store_id: order.store_id,
          p_product_id: null,
          p_order_id: order.id,
        },
      );
      if (error) throw error;
      router.push(
        `${workspace ? "/mi-tienda/mensajes" : "/mensajes"}?conversacion=${encodeURIComponent(data)}`,
      );
    } catch {
      notice("No se pudo abrir la conversación.");
    }
  }
  if (!ready || (user && loading && !order))
    return <div className="container loading">Cargando pedido…</div>;
  if (!user)
    return (
      <div className="container empty-state">
        <h1>Ingresa para consultar tu pedido</h1>
        <Link
          className="button primary"
          href={`/cuenta?next=${encodeURIComponent(`/compras/${id}`)}`}
        >
          Ingresar a mi cuenta
        </Link>
      </div>
    );
  if (error || !order)
    return (
      <div className="container empty-state">
        <p role="alert">{error || "Pedido no disponible"}</p>
        <button className="button outlined" onClick={() => void load()}>
          Reintentar
        </button>
        <Link href="/compras" className="text-link">
          Ver mis compras
        </Link>
      </div>
    );
  const buyer = order.buyer_id === user.id;
  const seller = order.stores.owner_id === user.id;
  const cancellation = first(order.order_cancellations);
  const shipment = first(order.shipments);
  const dispute = order.disputes?.find((d) =>
    ["chat_resolution", "escalated"].includes(d.status),
  );
  const review = (buyer ? order.store_reviews : order.buyer_reviews)?.find(
    (r) => r.reviewer_id === user.id,
  );
  const terminal = ["completed", "cancelled", "refunded"].includes(
    order.status,
  );
  const canReview =
    order.status === "completed" ||
    (order.status === "refunded" &&
      order.disputes?.some((item) =>
        item.dispute_resolution_proposals?.some(
          (proposal) =>
            proposal.status === "accepted" &&
            proposal.progress_status === "completed",
        ),
      ));
  const pendingRefund =
    cancellation &&
    [
      "pending_direct_refund",
      "pending_manual_refund",
      "pending_provider_refund",
      "partially_refunded",
      "processing",
    ].includes(cancellation.status);
  const carrierDelivery = order.delivery_method === "carrier";
  const localHome =
    order.delivery_method === "local_delivery" &&
    order.local_delivery_mode !== "store_pickup";
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <Link
          href={
            workspace ? "/mi-tienda/ventas" : buyer ? "/compras" : "/ventas"
          }
          className="text-link"
        >
          {buyer ? "Mis compras" : "Mis ventas"}
        </Link>
        <h1>Pedido #{order.id.slice(0, 8)}</h1>
        <p>
          {orderLabels[order.status] || order.status} ·{" "}
          {new Date(order.created_at).toLocaleDateString("es-BO")} ·{" "}
          {order.stores.name}
        </p>
      </div>
      <div className="cart-layout">
        <div>
          <section className="content-card">
            <h2>Productos acordados</h2>
            {order.order_items?.map((item) => (
              <div className="order-line" key={item.id}>
                <h3>{first(item.products)?.title || "Producto del pedido"}</h3>
                <p>
                  {[
                    item.variant_name_snapshot,
                    item.variant_color_snapshot,
                    `Cantidad: ${item.quantity}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <strong>{money(item.subtotal, order.currency)}</strong>
              </div>
            ))}
          </section>
          <section className="content-card order-section">
            <h2>Entrega y seguimiento</h2>
            <p>
              {order.delivery_method === "carrier"
                ? "Envío nacional"
                : order.delivery_method === "pickup"
                  ? "Encuentro en persona"
                  : order.local_delivery_mode === "store_pickup"
                    ? "Recojo en tienda"
                    : "Entrega local"}
            </p>
            <p>{order.delivery_notes}</p>
            {shipment && (
              <>
                <p>
                  {shipment.carrier}
                  {shipment.tracking_number
                    ? ` · Seguimiento: ${shipment.tracking_number}`
                    : ""}
                </p>
                <p>{shipment.estimated_delivery_text}</p>
                <p>{shipment.delivery_notes}</p>
                <div className="proof-gallery">
                  {shipment.package_photo_url && (
                    <ProtectedImage
                      url={shipment.package_photo_url}
                      alt="Foto del paquete"
                    />
                  )}
                  {shipment.label_photo_url && (
                    <ProtectedImage
                      url={shipment.label_photo_url}
                      alt="Guía de envío"
                    />
                  )}
                </div>
              </>
            )}
          </section>
          {seller &&
            ["payment_received", "processing", "shipped"].includes(
              order.status,
            ) &&
            !dispute && (
              <ActionForm
                title={
                  order.status === "shipped"
                    ? "Actualizar seguimiento"
                    : "Registrar despacho o entrega"
                }
                description="Completa la modalidad acordada y aporta las pruebas del envío."
                fields={[
                  {
                    name: "carrier",
                    label: localHome
                      ? "Repartidor o servicio de entrega"
                      : "Empresa de envío (si corresponde)",
                    required: carrierDelivery || localHome,
                    value: shipment?.carrier,
                  },
                  {
                    name: "tracking",
                    label: "Número de seguimiento (si corresponde)",
                    required: order.delivery_method === "carrier",
                    value: shipment?.tracking_number,
                  },
                  {
                    name: "estimate",
                    label:
                      order.delivery_method === "pickup"
                        ? "Punto y horario del encuentro"
                        : order.local_delivery_mode === "store_pickup"
                          ? "Horario de recojo en tienda"
                          : "Fecha o plazo estimado de entrega",
                    required: true,
                    minLength: 2,
                    maxLength: 120,
                    value: shipment?.estimated_delivery_text,
                  },
                  {
                    name: "notes",
                    label: "Indicaciones de entrega",
                    type: "textarea",
                    maxLength: 160,
                    value: shipment?.delivery_notes,
                  },
                  {
                    name: "package",
                    label: "Foto del paquete",
                    type: "file",
                    required: carrierDelivery && !shipment?.package_photo_url,
                  },
                  {
                    name: "label",
                    label: "Foto de la guía de envío",
                    type: "file",
                    required: carrierDelivery && !shipment?.label_photo_url,
                  },
                ]}
                onSubmit={async (form) => {
                  const files: UploadedImage[] = [];
                  try {
                    const packageFile = form.get("package") as File;
                    const pack = packageFile?.size
                      ? await uploadImage(packageFile, "proofs", order.id)
                      : undefined;
                    if (pack) files.push(pack);
                    const labelFile = form.get("label") as File;
                    const label = labelFile?.size
                      ? await uploadImage(labelFile, "proofs", order.id)
                      : undefined;
                    if (label) files.push(label);
                    await rpc("mark_order_dispatched_v2", {
                      p_order_id: order.id,
                      p_delivery_method: order.delivery_method,
                      p_local_delivery_mode: order.local_delivery_mode,
                      p_carrier:
                        String(form.get("carrier") || "").trim() || null,
                      p_tracking_number:
                        String(form.get("tracking") || "").trim() || null,
                      p_label_photo_url:
                        label?.url || shipment?.label_photo_url || null,
                      p_package_photo_url:
                        pack?.url || shipment?.package_photo_url || null,
                      p_estimated_delivery_text: String(
                        form.get("estimate"),
                      ).trim(),
                      p_delivery_notes:
                        String(form.get("notes") || "").trim() || null,
                    });
                  } catch (e) {
                    await Promise.allSettled(
                      files.map((image) => deleteImage(image, "proofs")),
                    );
                    throw e;
                  }
                }}
              />
            )}
          {buyer &&
            ["shipped", "delivered"].includes(order.status) &&
            !dispute && (
              <ActionForm
                title="Confirmar recepción del pedido"
                description="Confirma solamente después de recibir e inspeccionar los productos."
                confirmation="Recibí el pedido y confirmo que puedo finalizar esta compra."
                onSubmit={async () => {
                  await rpc("complete_delivered_order", { p_order_id: id });
                }}
              />
            )}
          {!terminal &&
            !dispute &&
            ["payment_received", "processing", "shipped", "delivered"].includes(
              order.status,
            ) && (
              <ActionForm
                title="Abrir un reclamo"
                description="Describe el problema y selecciona los productos afectados. El acuerdo se gestiona directamente con la otra parte."
                fields={[
                  {
                    name: "reasonCode",
                    label: "Motivo del reclamo",
                    type: "select",
                    value: buyer
                      ? "itemDamagedOrDefective"
                      : "buyerUnresponsive",
                    options: disputeReasonOptions(buyer),
                    required: true,
                  },
                  {
                    name: "reason",
                    label: "Detalles del problema",
                    type: "textarea",
                    required: true,
                  },
                  {
                    name: "scope",
                    label: "Alcance del reclamo",
                    type: "select",
                    value: claimScope,
                    options: [
                      ["whole_order", "Todo el pedido"],
                      ["selected_items", "Productos concretos"],
                    ],
                    onChange: setClaimScope,
                  },
                  ...(claimScope === "selected_items"
                    ? order.order_items.map((item) => ({
                        name: "items",
                        label: first(item.products)?.title || "Producto",
                        type: "checkbox" as const,
                        value: item.id,
                      }))
                    : []),
                  {
                    name: "evidence",
                    label: "Fotografías de evidencia (opcional)",
                    type: "file",
                    multiple: true,
                  },
                ]}
                onSubmit={async (form) => {
                  const evidenceFiles = (
                    form.getAll("evidence") as File[]
                  ).filter((file) => file.size);
                  if (evidenceFiles.length > 5)
                    throw new Error(
                      "Selecciona hasta 5 fotografías por envío.",
                    );
                  const reason = buildDisputeReason(
                    String(form.get("reasonCode")),
                    String(form.get("reason") || ""),
                    buyer,
                  );
                  const selectedItems =
                    form.get("scope") === "selected_items"
                      ? form.getAll("items").map(String)
                      : [];
                  if (
                    form.get("scope") === "selected_items" &&
                    !selectedItems.length
                  )
                    throw new Error(
                      "Selecciona al menos un producto o todo el pedido.",
                    );
                  if (
                    selectedItems.some(
                      (item) =>
                        !order.order_items.some((row) => row.id === item),
                    )
                  )
                    throw new Error("Selecciona productos de este pedido.");
                  if (
                    evidenceFiles.some(
                      (file) =>
                        !["image/jpeg", "image/png", "image/webp"].includes(
                          file.type,
                        ) || file.size > 20 * 1024 * 1024,
                    )
                  )
                    throw new Error(
                      "Las evidencias deben ser imágenes JPG, PNG o WebP de hasta 20 MB.",
                    );
                  const disputeId = await rpc("open_order_dispute", {
                    p_order_id: id,
                    p_reason: reason,
                    p_order_item_ids: selectedItems,
                  });
                  const images: UploadedImage[] = [];
                  try {
                    for (const file of evidenceFiles)
                      images.push(await uploadImage(file, "claims", id));
                    if (images.length) {
                      const { error } = await getSupabase()!
                        .from("dispute_evidence")
                        .insert(
                          images.map((image) => ({
                            dispute_id: disputeId,
                            uploaded_by: user.id,
                            image_url: image.url,
                          })),
                        );
                      if (error) throw error;
                    }
                  } catch {
                    await Promise.allSettled(
                      images.map((image) => deleteImage(image, "claims")),
                    );
                    notice(
                      "El reclamo se registró, pero no todas las evidencias se pudieron guardar. Puedes añadirlas después.",
                    );
                  }
                  await load();
                }}
              />
            )}
          {dispute && (
            <DisputePanel
              dispute={dispute}
              order={order}
              buyer={buyer}
              onUpdated={refreshOrder}
            />
          )}
          {order.disputes
            ?.filter(
              (item) => !["chat_resolution", "escalated"].includes(item.status),
            )
            .map((item) => (
              <DisputePanel
                key={item.id}
                dispute={item}
                order={order}
                buyer={buyer}
                onUpdated={refreshOrder}
              />
            ))}
          {canReview && !review && (
            <ActionForm
              title={buyer ? "Calificar a la tienda" : "Calificar al comprador"}
              fields={[
                {
                  name: "rating",
                  label: "Puntuación",
                  type: "select",
                  options: [
                    ["5", "5 · Excelente"],
                    ["4", "4 · Muy buena"],
                    ["3", "3 · Buena"],
                    ["2", "2 · Regular"],
                    ["1", "1 · Mala"],
                  ],
                },
                {
                  name: "comment",
                  label: "Tu experiencia",
                  type: "textarea",
                  required: true,
                },
              ]}
              onSubmit={async (form) => {
                await rpc("submit_order_review", {
                  p_order_id: id,
                  p_rating: Number(form.get("rating")),
                  p_comment: String(form.get("comment")),
                });
              }}
            />
          )}
          {review && (
            <section className="content-card order-section">
              <h2>Tu calificación: {review.rating} de 5</h2>
              <p>{review.comment}</p>
            </section>
          )}
          <section className="content-card order-section">
            <h2>Historial del pedido</h2>
            <p className="field-hint">
              Los cambios y acuerdos quedan guardados también en la
              conversación.
            </p>
            {historyError ? (
              <p role="alert">
                No se pudo cargar el historial.{" "}
                <button
                  className="text-link"
                  onClick={() => void loadHistory()}
                >
                  Reintentar
                </button>
              </p>
            ) : (
              <>
                {moreHistory && (
                  <button
                    className="text-link"
                    onClick={() => setHistoryLimit((value) => value + 60)}
                  >
                    Ver eventos anteriores
                  </button>
                )}
                <div className="order-timeline">
                  {events.map((event) => (
                    <OrderEventCard key={event.id} event={event} link={false} />
                  ))}
                </div>
                {!events.length && (
                  <p>
                    Aún no hay eventos de seguimiento registrados para este
                    pedido.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
        <aside className="cart-summary">
          <h2>Resumen del pedido</h2>
          <div className="summary-row">
            <span>Productos</span>
            <strong>{money(order.subtotal, order.currency)}</strong>
          </div>
          <div className="summary-row">
            <span>Entrega</span>
            <strong>{money(order.shipping_amount, order.currency)}</strong>
          </div>
          <div className="summary-row summary-total">
            <span>Total acordado</span>
            <strong>{money(order.total_amount, order.currency)}</strong>
          </div>
          <p>
            El pago es directo entre comprador y vendedor. Vendame no custodia
            dinero.
          </p>
          <button className="button primary" onClick={() => void chat()}>
            Abrir conversación del pedido
          </button>
          {!dispute &&
            ["pending_payment", "payment_received", "processing"].includes(
              order.status,
            ) && (
              <ActionForm
                title="Solicitar cancelación"
                fields={[
                  {
                    name: "reason",
                    label: "Motivo",
                    type: "textarea",
                    required: true,
                  },
                ]}
                confirmation="Entiendo que las devoluciones de dinero deben coordinarse directamente."
                onSubmit={async (form) => {
                  await rpc("request_order_cancellation", {
                    p_order_id: id,
                    p_reason: String(form.get("reason")),
                  });
                }}
              />
            )}
          {cancellation && (
            <section className="order-section">
              <h3>Cancelación</h3>
              <p>{cancellation.reason}</p>
              {pendingRefund && (
                <p className="form-status">
                  La cancelación está registrada. Falta completar y confirmar el
                  reembolso.
                </p>
              )}
              <p>
                Importe a devolver:{" "}
                {money(cancellation.refund_amount, order.currency)}
              </p>
              {cancellation.direct_refund_reference && (
                <p>Referencia: {cancellation.direct_refund_reference}</p>
              )}
              {seller &&
                cancellation.status === "pending_direct_refund" &&
                !cancellation.direct_refund_sent_at &&
                cancellation.refund_amount > 0 && (
                  <ActionForm
                    title="Registrar reembolso de cancelación"
                    fields={[
                      {
                        name: "reference",
                        label: "Referencia del pago realizado",
                        required: true,
                      },
                    ]}
                    confirmation="Ya envié el reembolso al comprador."
                    onSubmit={async (form) => {
                      await rpc("register_direct_cancellation_refund", {
                        p_order_id: id,
                        p_reference: String(form.get("reference")),
                      });
                    }}
                  />
                )}
              {buyer &&
                cancellation.status === "pending_direct_refund" &&
                cancellation.direct_refund_sent_at &&
                !cancellation.direct_refund_confirmed_at && (
                  <ActionForm
                    title="Confirmar reembolso recibido"
                    confirmation="Comprobé que recibí el dinero acordado."
                    onSubmit={async () => {
                      await rpc("confirm_direct_cancellation_refund", {
                        p_order_id: id,
                      });
                    }}
                  />
                )}
            </section>
          )}
          {terminal && !pendingRefund && !dispute && (
            <ActionForm
              title="Ocultar de mi lista"
              description="El pedido se oculta únicamente en tu lista; no elimina el historial de la otra parte."
              onSubmit={async () => {
                await rpc("hide_order_from_my_list", { p_order_id: id });
                router.push(
                  workspace
                    ? "/mi-tienda/ventas"
                    : buyer
                      ? "/compras"
                      : "/ventas",
                );
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
