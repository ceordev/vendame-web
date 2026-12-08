"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import {
  orderDetailSelect,
  orderLabels,
  first,
  type OrderData,
} from "@/lib/orders";
import { money } from "@/lib/types";
import { uploadImage, type UploadedImage, deleteImage } from "@/lib/media";
import { useShop } from "./providers";
import { ActionForm } from "./action-form";
import { DisputePanel } from "./dispute-panel";
import { ProtectedImage } from "./protected-image";
export function OrderDetail({ id }: { id: string }) {
  const { user, ready, notice } = useShop();
  const router = useRouter();
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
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
      const row = data as unknown as OrderData;
      row.stores = first(row.stores)!;
      setOrder(row);
    } catch {
      setError("No se pudo cargar el pedido. Intenta nuevamente.");
    } finally {
      setLoading(false);
    }
  }, [id, user]);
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
      router.push(`/mensajes?conversacion=${encodeURIComponent(data)}`);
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
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <Link href={buyer ? "/compras" : "/ventas"} className="text-link">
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
            ["payment_received", "processing"].includes(order.status) &&
            !dispute && (
              <ActionForm
                title="Registrar despacho o entrega"
                description="Completa la modalidad acordada y aporta las pruebas del envío."
                fields={[
                  {
                    name: "carrier",
                    label: "Empresa de envío (si corresponde)",
                    required: order.delivery_method === "carrier",
                  },
                  {
                    name: "tracking",
                    label: "Número de seguimiento (si corresponde)",
                    required: order.delivery_method === "carrier",
                  },
                  {
                    name: "estimate",
                    label: "Fecha o plazo estimado de entrega",
                    required: true,
                  },
                  {
                    name: "notes",
                    label: "Indicaciones de entrega",
                    type: "textarea",
                  },
                  {
                    name: "package",
                    label: "Foto del paquete",
                    type: "file",
                    required: true,
                  },
                  {
                    name: "label",
                    label: "Foto de la guía de envío",
                    type: "file",
                    required: order.delivery_method === "carrier",
                  },
                ]}
                onSubmit={async (form) => {
                  const files: UploadedImage[] = [];
                  try {
                    const pack = await uploadImage(
                      form.get("package") as File,
                      "proofs",
                      order.id,
                    );
                    files.push(pack);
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
                      p_label_photo_url: label?.url || null,
                      p_package_photo_url: pack.url,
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
                    name: "reason",
                    label: "Motivo del reclamo",
                    type: "textarea",
                    required: true,
                  },
                  ...order.order_items.map((item) => ({
                    name: "items",
                    label: first(item.products)?.title || "Producto",
                    type: "checkbox" as const,
                    value: item.id,
                  })),
                  {
                    name: "evidence",
                    label: "Fotografías de evidencia (opcional)",
                    type: "file",
                    multiple: true,
                  },
                ]}
                onSubmit={async (form) => {
                  const disputeId = await rpc("open_order_dispute", {
                    p_order_id: id,
                    p_reason: String(form.get("reason")),
                    p_order_item_ids: form.getAll("items"),
                  });
                  const images: UploadedImage[] = [];
                  try {
                    for (const file of (
                      form.getAll("evidence") as File[]
                    ).filter((f) => f.size))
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
              onUpdated={load}
            />
          )}
          {terminal && !review && order.status === "completed" && (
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
          {!terminal && !dispute && (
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
              <p>
                Importe a devolver:{" "}
                {money(cancellation.refund_amount, order.currency)}
              </p>
              {cancellation.direct_refund_reference && (
                <p>Referencia: {cancellation.direct_refund_reference}</p>
              )}
              {seller &&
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
          {terminal && (
            <ActionForm
              title="Ocultar de mi lista"
              description="El pedido se oculta únicamente en tu lista; no elimina el historial de la otra parte."
              onSubmit={async () => {
                await rpc("hide_order_from_my_list", { p_order_id: id });
                router.push(buyer ? "/compras" : "/ventas");
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
