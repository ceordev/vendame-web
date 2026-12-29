"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, FileText, MapPin, ShieldAlert, Store, Truck } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { storeBrandStyle } from "@/lib/brand-palette";
import {
  orderDetailSelect,
  orderLabels,
  first,
  normalizeOrderRelations,
  type OrderResponse,
  type OrderData,
} from "@/lib/orders";
import { money } from "@/lib/types";
import { formatPaymentMethodLabel } from "@/lib/payment-methods";
import { uploadImage, type UploadedImage, deleteImage } from "@/lib/media";
import { useShop } from "./providers";
import { OrderAction } from "./action-form";
import { Dialog } from "./dialog";
import { DisputePanel } from "./dispute-panel";
import { OrderDelivery } from "./order-delivery";
import { OrderHistory } from "./order-history";
import { OrderReview } from "./order-review";
import { ProductItemReview } from "./product-item-review";
import { StorePickupLocationCard } from "./store-locations-modal";
import {
  orderEventSelect,
  resolutionLabels,
  type OrderEvent,
} from "@/lib/order-events";
import {
  buildDisputeReason,
  disputeReasonOptions,
  formatDisputeReason,
  validateDisputeReasonForOrderStatus,
} from "@/lib/disputes";
import { markBuyerOrdersSeen } from "@/lib/buyer-alerts";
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
  const [claimReasonCode, setClaimReasonCode] = useState("");
  const [claimProposalType, setClaimProposalType] = useState(
    "full_refund_no_return",
  );
  const [claimReplacementReturn, setClaimReplacementReturn] = useState(false);
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [snapshotItemId, setSnapshotItemId] = useState<string | null>(null);
  const [existingStoreReview, setExistingStoreReview] = useState<
    { rating: number; comment: string; reviewer_id: string } | null
  >(null);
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
    setClaimScope("whole_order");
    setClaimReasonCode("");
    setClaimProposalType("full_refund_no_return");
    setClaimReplacementReturn(false);
    setDisputeModalOpen(false);
    setSnapshotItemId(null);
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
  useEffect(() => {
    if (user && order && order.buyer_id === user.id) {
      markBuyerOrdersSeen(user.id);
    }
  }, [user, order]);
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
  useEffect(() => {
    if (!order || !user || order.buyer_id !== user.id) {
      setExistingStoreReview(null);
      return;
    }
    const storeId = order.stores?.id || order.store_id;
    if (!storeId) return;
    let cancelled = false;
    void getSupabase()
      ?.from("store_reviews")
      .select("rating,comment,reviewer_id")
      .eq("store_id", storeId)
      .eq("reviewer_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          setExistingStoreReview(
            data
              ? {
                  rating: Number(data.rating || 0),
                  comment: String(data.comment || ""),
                  reviewer_id: String(data.reviewer_id || user.id),
                }
              : null,
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [order, user]);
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
  const orderReview = (buyer ? order.store_reviews : order.buyer_reviews)?.find(
    (r) => r.reviewer_id === user.id,
  );
  const review = buyer ? orderReview || existingStoreReview || undefined : orderReview;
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
  const isUnconfirmedPaymentDispute =
    Boolean(dispute) &&
    !events.some((e) => e.event_type === "order_payment_received") &&
    events.some(
      (e) =>
        e.event_type === "dispute_opened" &&
        (e.event_data?.source === "cancelled_paid_request" ||
          String(e.content || "").includes("orden cerrada")),
    );
  const brandStyle = storeBrandStyle({
    primaryColor: order.stores.brand_primary_color || undefined,
    accentColor: order.stores.brand_accent_color || undefined,
    emphasisColor: order.stores.brand_emphasis_color || undefined,
  });
  const hasBrand = Object.keys(brandStyle).length > 0;
  return (
    <div
      key={order.id}
      className={`order-detail-surface${hasBrand ? " branded-order-page" : ""}${workspace ? " is-workspace" : ""}`}
      style={brandStyle}
    >
      <div className="container page-shell order-detail-page">
        <div className="order-detail-top">
          <Link
            href={
              workspace ? "/mi-tienda/ventas" : buyer ? "/compras" : "/ventas"
            }
            className="text-link order-back-link"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {buyer ? "Mis compras" : "Mis ventas"}
          </Link>
          <div className="order-store-hero">
            <div className="order-store-hero-main">
              {order.stores.logo_url ? (
                <img
                  src={order.stores.logo_url}
                  alt={order.stores.name}
                  className="order-store-hero-logo"
                  style={{
                    objectPosition: `${order.stores.logo_position_x ?? 50}% ${order.stores.logo_position_y ?? 50}%`,
                  }}
                />
              ) : (
                <span className="order-store-hero-icon" aria-hidden="true">
                  <Store size={20} />
                </span>
              )}
              <div className="order-store-hero-copy">
                <div className="order-store-hero-title-row">
                  <h1>
                    {isUnconfirmedPaymentDispute
                      ? `Reclamo por pago #${order.id.slice(0, 8)}`
                      : `Pedido #${order.id.slice(0, 8)}`}
                  </h1>
                  <span
                    className={`order-status-pill${dispute && ["chat_resolution", "escalated"].includes(dispute.status) ? " is-danger" : ""}`}
                  >
                    {dispute &&
                    ["chat_resolution", "escalated"].includes(dispute.status)
                      ? "Reclamo abierto"
                      : orderLabels[order.status] || order.status}
                  </span>
                </div>
                <p className="order-store-hero-meta">
                  <strong>{order.stores.name}</strong>
                  {order.stores.city && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="order-store-hero-loc">
                        <MapPin size={13} aria-hidden="true" />
                        {order.stores.city}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {new Date(order.created_at).toLocaleDateString("es-419", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </p>
              </div>
            </div>
            {buyer && (
              <Link
                href={`/tiendas/${order.stores.id}`}
                className="order-store-hero-link"
              >
                Ver tienda
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      <div className="cart-layout">
        <div className="order-main">
          {!isUnconfirmedPaymentDispute &&
            (order.delivery_method === "pickup" ||
              order.local_delivery_mode === "store_pickup") && (
              <StorePickupLocationCard
                storeId={order.stores.id}
                storeName={order.stores.name}
                deliveryAddress={order.delivery_notes}
                kicker={
                  order.local_delivery_mode === "store_pickup"
                    ? "Ubicación para recoger tu pedido"
                    : "Ubicaciones registradas de la tienda"
                }
              />
            )}
          {dispute && (
            <>
              <section className="order-primary-action-card is-dispute">
                <div className="order-primary-action-head">
                  <span
                    className="order-primary-action-icon is-danger"
                    aria-hidden="true"
                  >
                    <ShieldAlert size={20} />
                  </span>
                  <div>
                    <span className="eyebrow">
                      {dispute.status === "escalated"
                        ? "RECLAMO ESCALADO A MEDIACIÓN"
                        : "RECLAMO ABIERTO"}
                    </span>
                    <h2>{formatDisputeReason(dispute.reason)}</h2>
                    <p>
                      Revisa el detalle del caso, adjunta comprobantes o propone
                      una solución directa con la otra parte.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="button danger"
                  onClick={() => setDisputeModalOpen(true)}
                >
                  Gestionar reclamo
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </section>
              <Dialog
                open={disputeModalOpen}
                onClose={() => setDisputeModalOpen(false)}
                title={
                  dispute.status === "escalated"
                    ? "Reclamo en mediación"
                    : "Reclamo abierto"
                }
                className="dispute-modal-dialog"
              >
                <DisputePanel
                  dispute={dispute}
                  order={order}
                  buyer={buyer}
                  onUpdated={refreshOrder}
                />
              </Dialog>
            </>
          )}
          {isUnconfirmedPaymentDispute && (
            <div className="close-order-paid-warning" role="status">
              <div>
                <strong>Reclamo sobre orden de compra cerrada</strong>
                <p>
                  Esta orden fue cerrada sin confirmación de pago de la tienda
                  (no es un pedido confirmado ni descontó inventario). Usen este
                  espacio para adjuntar comprobantes de pago, no abono o
                  reembolso.
                </p>
              </div>
            </div>
          )}
          {seller &&
            ["payment_received", "processing", "shipped"].includes(
              order.status,
            ) &&
            !dispute && (
              <section className="order-primary-action-card is-seller">
                <div className="order-primary-action-head">
                  <span className="order-primary-action-icon" aria-hidden="true">
                    <Truck size={20} />
                  </span>
                  <div>
                    <span className="eyebrow">SIGUIENTE PASO DEL PEDIDO</span>
                    <h2>
                      {order.status === "shipped"
                        ? carrierDelivery || localHome
                          ? "Actualiza los datos de seguimiento"
                          : "Actualiza el lugar y horario"
                        : carrierDelivery
                          ? "Registra el envío del pedido"
                          : localHome
                            ? "Registra la entrega a domicilio"
                            : "Marca el pedido como listo"}
                    </h2>
                    <p>
                      {carrierDelivery
                        ? "Sube los datos del transportista, foto del paquete y guía para que el comprador siga su pedido."
                        : localHome
                          ? "Indica quién realiza la entrega y la fecha estimada para avisar al comprador."
                          : "Comparte el punto y horario para que el comprador pueda recogerlo."}
                    </p>
                  </div>
                </div>
                <OrderAction
                  title={
                    order.status === "shipped"
                      ? carrierDelivery || localHome
                        ? "Actualizar seguimiento"
                        : "Actualizar lugar y horario"
                      : carrierDelivery
                        ? "Registrar envío"
                        : localHome
                          ? "Registrar entrega a domicilio"
                          : "Marcar pedido listo"
                  }
                  description={
                    carrierDelivery
                      ? "Añade los datos del transportista, una foto del paquete y el recibo de envío para que el comprador pueda seguir su pedido."
                      : localHome
                        ? "Indica quién realiza la entrega y el horario estimado para recibir el pedido."
                        : "Comparte el lugar y el horario para recoger los productos."
                  }
                  fields={[
                    ...(carrierDelivery || localHome
                      ? [
                          {
                            name: "carrier",
                            label: localHome
                              ? "Repartidor o servicio de entrega"
                              : "Empresa de transporte",
                            required: carrierDelivery || localHome,
                            value: shipment?.carrier,
                          },
                        ]
                      : []),
                    ...(carrierDelivery
                      ? [
                          {
                            name: "tracking",
                            label: "Número de seguimiento",
                            help: "Copia el código que aparece en el recibo del transportista para consultar el estado del envío.",
                            required: order.delivery_method === "carrier",
                            value: shipment?.tracking_number,
                          },
                        ]
                      : []),
                    {
                      name: "estimate",
                      label:
                        order.delivery_method === "pickup"
                          ? "Punto y horario del encuentro"
                          : order.local_delivery_mode === "store_pickup"
                            ? "Horario de recojo en tienda"
                            : "Fecha o plazo estimado de entrega",
                      type:
                        carrierDelivery || localHome
                          ? ("delivery_estimate" as const)
                          : ("text" as const),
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
                    ...(carrierDelivery || localHome
                      ? [
                          {
                            name: "package",
                            label: "Foto del paquete preparado",
                            help: "Muestra los productos embalados y listos para entregar al transportista o repartidor.",
                            type: "file" as const,
                            previewUrl: shipment?.package_photo_url,
                            required:
                              carrierDelivery && !shipment?.package_photo_url,
                          },
                        ]
                      : []),
                    ...(carrierDelivery
                      ? [
                          {
                            name: "label",
                            label: "Comprobante del transportista",
                            help: "Fotografía la guía o el recibo que te entregó la empresa de transporte. Debe poder leerse el número de seguimiento.",
                            type: "file" as const,
                            previewUrl: shipment?.label_photo_url,
                            required:
                              carrierDelivery && !shipment?.label_photo_url,
                          },
                        ]
                      : []),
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
              </section>
            )}
          {buyer &&
            ["shipped", "delivered"].includes(order.status) &&
            !dispute && (
              <section className="order-primary-action-card is-buyer">
                <div className="order-primary-action-head">
                  <span className="order-primary-action-icon" aria-hidden="true">
                    <CheckCircle2 size={20} />
                  </span>
                  <div>
                    <span className="eyebrow">¿YA RECIBISTE TU COMPRA?</span>
                    <h2>Confirma la recepción del pedido</h2>
                    <p>
                      Una vez que recibas y revises tus productos, confirma aquí
                      para finalizar el pedido y poder calificar la compra.
                    </p>
                  </div>
                </div>
                <OrderAction
                  title="Confirmar recepción del pedido"
                  description="Confirma solamente después de recibir e inspeccionar los productos."
                  confirmation="Recibí el pedido y confirmo que puedo finalizar esta compra."
                  onSubmit={async () => {
                    await rpc("complete_delivered_order", { p_order_id: id });
                  }}
                />
              </section>
            )}
          <OrderHistory
            key={order.id}
            order={order}
            events={events}
            error={historyError}
            more={moreHistory}
            onRetry={() => void loadHistory()}
            onMore={() => setHistoryLimit((value) => value + 60)}
            brandStyle={brandStyle}
            hasBrand={hasBrand}
          />
          <details
            className="content-card order-section order-collapsible"
            open
          >
            <summary className="order-collapsible-summary">
              <h2>
                Productos acordados ({order.order_items?.length || 0})
              </h2>
              <ChevronDown
                size={18}
                className="order-collapsible-chevron"
                aria-hidden="true"
              />
            </summary>
            <div className="order-collapsible-body">
              {order.order_items?.map((item) => {
                const prodReview = order.product_reviews?.find(
                  (r) =>
                    r.product_id === item.product_id &&
                    r.reviewer_id === user.id,
                );
                const canRateProduct =
                  buyer &&
                  ["delivered", "completed"].includes(order.status) &&
                  Boolean(item.product_id);
                const liveProduct = first(item.products);
                const itemTitle =
                  item.product_title_snapshot ||
                  liveProduct?.title ||
                  "Producto del pedido";
                const itemImage =
                  item.product_image_url_snapshot ||
                  liveProduct?.product_images?.[0]?.url ||
                  null;
                const itemDescription =
                  item.product_description_snapshot ??
                  liveProduct?.description ??
                  "";
                return (
                  <div className="order-line" key={item.id}>
                    <div className="order-line-main">
                      <div className="order-line-header">
                        {itemImage && (
                          <img
                            src={itemImage}
                            alt={itemTitle}
                            className="order-line-thumb"
                            loading="lazy"
                          />
                        )}
                        <div className="order-line-copy">
                          <h3>{itemTitle}</h3>
                          <p>
                            {[
                              item.variant_name_snapshot,
                              item.variant_color_snapshot,
                              `Cantidad: ${item.quantity}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          {itemDescription && (
                            <p className="order-line-desc-preview">
                              {itemDescription}
                            </p>
                          )}
                        </div>
                      </div>
                      <strong className="order-line-price">
                        {money(item.subtotal, order.currency)}
                      </strong>
                    </div>
                    <div className="order-line-actions">
                      <button
                        type="button"
                        className="order-snapshot-trigger"
                        onClick={() => setSnapshotItemId(item.id)}
                      >
                        <FileText size={13} aria-hidden="true" />
                        Ver ficha al momento de la compra
                      </button>
                      {(canRateProduct || prodReview) && (
                        <ProductItemReview
                          productTitle={itemTitle}
                          existing={prodReview}
                          onSubmit={async (rating, comment) => {
                            await rpc("submit_product_review", {
                              p_order_id: order.id,
                              p_product_id: item.product_id,
                              p_rating: rating,
                              p_comment: comment,
                            });
                            notice("Calificación del producto guardada");
                          }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
          {(() => {
            const activeSnapshot = order.order_items?.find(
              (it) => it.id === snapshotItemId,
            );
            if (!activeSnapshot) return null;
            const liveProd = first(activeSnapshot.products);
            const snapTitle =
              activeSnapshot.product_title_snapshot ||
              liveProd?.title ||
              "Producto del pedido";
            const snapImage =
              activeSnapshot.product_image_url_snapshot ||
              liveProd?.product_images?.[0]?.url ||
              null;
            const snapDescription =
              activeSnapshot.product_description_snapshot ??
              liveProd?.description ??
              "";
            const rawCondition =
              activeSnapshot.product_condition_snapshot ||
              liveProd?.condition ||
              "";
            const snapCondition =
              (
                {
                  new: "Nuevo",
                  used: "Usado",
                  refurbished: "Como nuevo",
                } as Record<string, string>
              )[rawCondition] || rawCondition;
            return (
              <Dialog
                open
                onClose={() => setSnapshotItemId(null)}
                title="Publicación al momento de la compra"
                className="snapshot-modal-dialog"
              >
                <div className="snapshot-modal-body">
                  <div className="snapshot-modal-hero">
                    {snapImage && (
                      <img
                        src={snapImage}
                        alt={snapTitle}
                        className="snapshot-modal-img"
                      />
                    )}
                    <div className="snapshot-modal-meta">
                      <span className="snapshot-modal-badge">
                        Registro congelado ·{" "}
                        {new Date(order.created_at).toLocaleDateString(
                          "es-419",
                          {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          },
                        )}
                      </span>
                      <h3>{snapTitle}</h3>
                      <div className="snapshot-modal-chips">
                        {snapCondition && <span>Estado: {snapCondition}</span>}
                        {activeSnapshot.variant_name_snapshot && (
                          <span>
                            Variante: {activeSnapshot.variant_name_snapshot}
                          </span>
                        )}
                        {activeSnapshot.variant_color_snapshot && (
                          <span>
                            Color: {activeSnapshot.variant_color_snapshot}
                          </span>
                        )}
                        <span>Cantidad: {activeSnapshot.quantity}</span>
                      </div>
                      <strong className="snapshot-modal-price">
                        {money(activeSnapshot.unit_price, order.currency)} c/u ·
                        Subtotal:{" "}
                        {money(activeSnapshot.subtotal, order.currency)}
                      </strong>
                    </div>
                  </div>
                  <div className="snapshot-modal-desc">
                    <h4>Descripción registrada al comprar</h4>
                    <p>
                      {snapDescription.trim() ||
                        "Esta publicación no incluía una descripción al momento de la compra."}
                    </p>
                  </div>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Esta ficha conserva el título, foto, condición y descripción
                    exactos que tenía el producto al generarse el pedido. Las
                    ediciones posteriores del vendedor no alteran este registro.
                  </p>
                  {activeSnapshot.product_id && (
                    <div className="snapshot-modal-footer">
                      <Link
                        href={`/producto/${activeSnapshot.product_id}`}
                        className="text-link"
                        onClick={() => setSnapshotItemId(null)}
                      >
                        Ver publicación actual en el catálogo ↗
                      </Link>
                    </div>
                  )}
                </div>
              </Dialog>
            );
          })()}
          <OrderDelivery order={order} />
          {!terminal &&
            !dispute &&
            ["payment_received", "processing", "shipped", "delivered"].includes(
              order.status,
            ) &&
            (() => {
                const defaultReasonCode = buyer
                  ? ["shipped", "delivered", "completed"].includes(order.status)
                    ? "itemDamagedOrDefective"
                    : "other"
                  : "buyerUnresponsive";
                const activeReasonCode = claimReasonCode || defaultReasonCode;
                const reasonStatusWarning = validateDisputeReasonForOrderStatus(
                  activeReasonCode,
                  order.status,
                  buyer,
                );
                return (
                  <OrderAction
                    title="Abrir un reclamo"
                    description="Describe el problema y selecciona los productos afectados. El acuerdo se gestiona directamente con la otra parte."
                    warning={reasonStatusWarning || undefined}
                    fields={[
                      {
                        name: "reasonCode",
                        label: "Motivo del reclamo",
                        type: "select",
                        value: activeReasonCode,
                        options: disputeReasonOptions(buyer),
                        required: true,
                        onChange: setClaimReasonCode,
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
                        name: "proposalType",
                        label: "¿Qué solución propones?",
                        type: "select",
                        value: claimProposalType,
                        options: [
                          ...Object.entries(resolutionLabels),
                          ["none", "Definir solución después"],
                        ] as [string, string][],
                        onChange: (next) => {
                          setClaimProposalType(next);
                          setClaimReplacementReturn(false);
                        },
                      },
                      ...(claimProposalType === "partial_refund"
                        ? [
                            {
                              name: "proposalAmount",
                              label: `Monto del reembolso propuesto (${order.currency})`,
                              type: "number" as const,
                              required: true,
                              min: 0.01,
                              max: order.total_amount,
                            },
                          ]
                        : []),
                      ...(claimProposalType === "replacement"
                        ? [
                            {
                              name: "proposalRequiresReturn",
                              label: "Requiere devolver el producto original",
                              type: "checkbox" as const,
                              onChange: (value: string) =>
                                setClaimReplacementReturn(value === "on"),
                            },
                          ]
                        : []),
                      ...(claimProposalType === "return_full_refund" ||
                      (claimProposalType === "replacement" &&
                        claimReplacementReturn)
                        ? [
                            {
                              name: "proposalPayer",
                              label: "Quién cubre el envío de devolución",
                              type: "select" as const,
                              value: "to_agree",
                              options: [
                                ["to_agree", "Por acordar"],
                                ["buyer", "Comprador"],
                                ["seller", "Vendedor"],
                                ["shared", "Compartido"],
                              ] as [string, string][],
                            },
                          ]
                        : []),
                      ...(claimProposalType !== "none"
                        ? [
                            {
                              name: "proposalNotes",
                              label: "Condiciones de tu propuesta (opcional)",
                              type: "textarea" as const,
                              help: "Si lo dejas vacío, se usará la descripción del problema como detalle de tu propuesta.",
                            },
                          ]
                        : []),
                      {
                        name: "evidence",
                        label: "Fotografías de evidencia (opcional)",
                        type: "file",
                        multiple: true,
                      },
                    ]}
                    onSubmit={async (form) => {
                      const chosenCode = String(form.get("reasonCode"));
                      const statusError = validateDisputeReasonForOrderStatus(
                        chosenCode,
                        order.status,
                        buyer,
                      );
                      if (statusError) throw new Error(statusError);
                      const proposalType = String(
                        form.get("proposalType") || "none",
                      );
                      const proposalAmount = form.has("proposalAmount")
                        ? Number(form.get("proposalAmount"))
                        : null;
                      if (
                        proposalType === "partial_refund" &&
                        (!proposalAmount ||
                          !Number.isFinite(proposalAmount) ||
                          proposalAmount <= 0 ||
                          proposalAmount > order.total_amount)
                      ) {
                        throw new Error(
                          `Indica un monto de reembolso válido (hasta ${money(order.total_amount, order.currency)}).`,
                        );
                      }
                      const evidenceFiles = (
                        form.getAll("evidence") as File[]
                      ).filter((file) => file.size);
                      if (evidenceFiles.length > 5)
                        throw new Error(
                          "Selecciona hasta 5 fotografías por envío.",
                        );
                      const detailsText = String(form.get("reason") || "");
                      const reason = buildDisputeReason(
                        chosenCode,
                        detailsText,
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
                  if (proposalType !== "none" && disputeId) {
                    const proposalNotes =
                      String(form.get("proposalNotes") || "").trim() ||
                      detailsText.trim();
                    try {
                      await rpc("propose_dispute_resolution_v2", {
                        p_dispute_id: disputeId,
                        p_resolution_type: proposalType,
                        p_amount:
                          proposalType === "partial_refund"
                            ? proposalAmount
                            : null,
                        p_return_shipping_payer: form.has("proposalPayer")
                          ? String(form.get("proposalPayer"))
                          : null,
                        p_replacement_requires_return: form.has(
                          "proposalRequiresReturn",
                        ),
                        p_notes: proposalNotes,
                      });
                    } catch {
                      notice(
                        "El reclamo se abrió, pero no se pudo registrar la propuesta inicial. Puedes enviarla desde Gestionar reclamo.",
                      );
                    }
                  }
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
                );
              })()}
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
          {(order.direct_payment_method || order.payment_provider) && (
            <div className="summary-row">
              <span>Método de pago</span>
              <strong>
                {order.direct_payment_method
                  ? formatPaymentMethodLabel(order.direct_payment_method)
                  : order.payment_provider === "qr_manual"
                    ? "Pago directo"
                    : formatPaymentMethodLabel(order.payment_provider || "")}
              </strong>
            </div>
          )}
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
              <OrderAction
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
                  <OrderAction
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
                  <OrderAction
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
            <OrderAction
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
      {(canReview || review) && (
        <OrderReview
          key={`${order.id}-${review?.rating || 0}-${review?.comment || ""}`}
          buyer={buyer}
          review={review}
          canEdit={buyer && canReview}
          onSubmit={async (rating, comment) => {
            await rpc("submit_order_review", {
              p_order_id: id,
              p_rating: rating,
              p_comment: comment,
            });
            if (buyer) {
              setExistingStoreReview({
                rating,
                comment,
                reviewer_id: user.id,
              });
            }
          }}
        />
      )}
      </div>
    </div>
  );
}
