"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { first } from "@/lib/orders";
import { OrderAction as ActionForm, type ActionField } from "./action-form";
import { Dialog } from "./dialog";
import { PurchasePaymentModal } from "./purchase-payment-modal";
type RequestItem = {
  id: string;
  product_title_snapshot: string;
  variant_name_snapshot?: string;
  variant_color_snapshot?: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
};
export type PurchaseRequest = {
  id: string;
  currency_code: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  shipping_amount: number;
  subtotal: number;
  total_amount: number;
  terms_version: number;
  buyer_accepted_version: number | null;
  status: string;
  order_id?: string;
  delivery_method: string;
  local_delivery_mode: string;
  delivery_city?: string | null;
  delivery_address?: string | null;
  delivery_notes?: string;
  preferred_payment_method?: string | null;
  seller_confirmed_at?: string | null;
  buyer_marked_paid_at?: string | null;
  buyer_payment_method?: string | null;
  buyer_payment_reference?: string | null;
  buyer_payment_proof_url?: string | null;
  cancelled_by_role?: "buyer" | "seller" | null;
  cancellation_reason_code?: string | null;
  cancellation_reason_label?: string | null;
  cancellation_note?: string | null;
  cancelled_at?: string | null;
  products: { title: string };
  direct_purchase_request_items: RequestItem[];
};
export type CustomOffer = {
  id: string;
  currency_code: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  shipping_amount: number;
  total_amount: number;
  note: string;
  status: string;
  expires_at: string;
  accepted_order_id?: string;
  products: { title: string };
  custom_offer_items?: RequestItem[];
};
const BUYER_CLOSE_REASONS: [string, string][] = [
  ["seller_changed_price", "Vendedor modificó el precio"],
  ["found_another_product", "Encontré otro producto"],
  ["want_to_add_items", "Quiero agregar artículos"],
  ["other", "Otro"],
];

const SELLER_CLOSE_REASONS: [string, string][] = [
  ["out_of_stock", "Fuera de stock"],
  ["damaged_unit", "Unidad dañada"],
  ["other", "Otro"],
];

function ClosePurchaseRequestButton({
  requestId,
  seller,
  onUpdated,
}: {
  requestId: string;
  seller: boolean;
  onUpdated: () => Promise<void>;
}) {
  const options = seller ? SELLER_CLOSE_REASONS : BUYER_CLOSE_REASONS;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(options[0][0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (reason === "other" && note.trim().length < 3) {
      setError("Indica brevemente el motivo del cierre.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: rpcError } = await getSupabase()!.rpc(
        "cancel_direct_purchase_request",
        {
          p_request_id: requestId,
          p_reason_code: reason,
          p_note: note.trim() || null,
        },
      );
      if (rpcError) {
        throw new Error(
          rpcError.message || "No se pudo cerrar la orden de compra.",
        );
      }
      setOpen(false);
      setNote("");
      setReason(options[0][0]);
      await onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo cerrar la orden de compra.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="purchase-close-trigger"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <XCircle size={15} aria-hidden="true" />
        Cerrar orden de compra
      </button>
      <Dialog
        open={open}
        title="Cerrar orden de compra"
        busy={busy}
        onClose={() => !busy && setOpen(false)}
      >
        <p className="field-hint">
          Selecciona el motivo del cierre. Esta información quedará visible en
          la orden de compra para ambas partes.
        </p>
        <form className="form-stack" onSubmit={handleSubmit} aria-busy={busy}>
          <fieldset disabled={busy}>
            <div
              className="close-reason-list"
              role="radiogroup"
              aria-label="Motivo del cierre"
            >
              {options.map(([code, label]) => (
                <label
                  key={code}
                  className={`close-reason-option${reason === code ? " is-selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="close-reason"
                    value={code}
                    checked={reason === code}
                    onChange={() => {
                      setReason(code);
                      setError("");
                    }}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <label>
              {reason === "other"
                ? "Especifica el motivo"
                : "Detalle adicional (opcional)"}
              <textarea
                rows={3}
                maxLength={500}
                required={reason === "other"}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  reason === "other"
                    ? "Describe brevemente por qué cierras esta orden…"
                    : "Agrega contexto si lo consideras útil…"
                }
              />
            </label>
            {error && (
              <p className="form-status form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Volver
              </button>
              <button type="submit" className="button danger" disabled={busy}>
                {busy ? "Cerrando…" : "Confirmar cierre"}
              </button>
            </div>
          </fieldset>
        </form>
      </Dialog>
    </>
  );
}

export function PurchaseCard({
  request: r,
  seller,
  recipientName,
  recipientVerified,
  autoOpenPayment = false,
  collapsed = false,
  onUpdated,
}: {
  request: PurchaseRequest;
  seller: boolean;
  recipientName?: string;
  recipientVerified?: boolean;
  autoOpenPayment?: boolean;
  collapsed?: boolean;
  onUpdated: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const workspace = usePathname().startsWith("/mi-tienda");
  const active = !["approved", "cancelled"].includes(r.status);
  const accepted = r.buyer_accepted_version === r.terms_version;
  const sellerConfirmed = Boolean(r.seller_confirmed_at);
  const buyerPaid = Boolean(r.buyer_marked_paid_at);
  const paymentMethodLabel = (
    {
      qr: "QR bancario",
      bank_transfer: "Transferencia o depósito",
      cash: "Efectivo / contra entrega",
      other: "Pago coordinado en chat",
    } as Record<string, string>
  )[r.buyer_payment_method || r.preferred_payment_method || ""] || "Pago directo";
  const preferredPaymentLabel = (
    {
      qr: "QR bancario",
      bank_transfer: "Transferencia / depósito",
      cash: "Efectivo / contra entrega",
    } as Record<string, string>
  )[r.preferred_payment_method || ""];
  const deliveryLabel =
    r.delivery_method === "carrier"
      ? "Envío nacional / encomienda"
      : r.delivery_method === "pickup"
        ? "Encuentro en persona"
        : r.local_delivery_mode === "store_pickup"
          ? "Recojo en tienda / punto"
          : "Delivery local a domicilio";
  async function rpc(name: string, params: Record<string, unknown>) {
    const { error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "No se pudo actualizar la solicitud. Revisa el stock y el estado del acuerdo.",
      );
    await onUpdated();
  }
  const items = r.direct_purchase_request_items || [];
  const fields: ActionField[] = items.length
    ? items.flatMap((item) => [
        {
          name: `quantity-${item.id}`,
          label: `Cantidad · ${item.product_title_snapshot}`,
          type: "number" as const,
          value: item.quantity,
          required: true,
          min: 1,
          max: 999,
        },
        {
          name: `price-${item.id}`,
          label: "Precio unitario acordado",
          type: "number" as const,
          value: item.unit_price,
          required: true,
          min: 0.01,
        },
      ])
    : [
        {
          name: "quantity",
          label: "Cantidad",
          type: "number",
          value: r.quantity,
          required: true,
          min: 1,
          max: 999,
        },
        {
          name: "price",
          label: "Precio unitario acordado",
          type: "number",
          value: r.unit_price,
          required: true,
          min: 0.01,
        },
      ];
  fields.push(
    {
      name: "shipping",
      label: "Importe de envío",
      type: "number",
      value: r.shipping_amount,
      required: true,
      min: 0,
    },
    {
      name: "delivery",
      label: "Modalidad de entrega",
      type: "select",
      value: r.delivery_method,
      options: [
        ["carrier", "Envío nacional"],
        ["local_delivery", "Entrega o recojo local"],
        ["pickup", "Encuentro en persona"],
      ],
    },
    {
      name: "local",
      label: "Modalidad local (si corresponde)",
      type: "select",
      value: r.local_delivery_mode || "home_delivery",
      options: [
        ["home_delivery", "Entrega a domicilio"],
        ["store_pickup", "Recojo en tienda"],
      ],
    },
    {
      name: "notes",
      label: "Dirección, ciudad e indicaciones de entrega",
      type: "textarea",
      value: r.delivery_notes,
    },
  );
  if (collapsed && !expanded) {
    const title =
      items.length > 1
        ? `Compra de ${items.length} productos`
        : first(r.products)?.title || "Orden de compra";
    return (
      <section className="purchase-card-collapsed">
        <div className="purchase-card-collapsed-copy">
          <span className="eyebrow">ORDEN DE COMPRA · VERSIÓN ANTERIOR</span>
          <strong>
            {title} · {money(r.total_amount, r.currency_code)}
          </strong>
        </div>
        <button
          type="button"
          className="purchase-card-collapsed-btn"
          onClick={() => setExpanded(true)}
        >
          Ver detalle
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </section>
    );
  }
  return (
    <section className="purchase-card">
      {collapsed && expanded && (
        <div className="purchase-card-collapse-bar">
          <span>Historial de orden (versión actualizada abajo)</span>
          <button
            type="button"
            className="purchase-card-collapsed-btn"
            onClick={() => setExpanded(false)}
          >
            Contraer
            <ChevronUp size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <span
        className={`chat-status ${r.status === "approved" || (active && buyerPaid) ? "success" : r.status === "cancelled" ? "muted" : "pending"}`}
      >
        {r.status === "approved"
          ? "Pago confirmado"
          : r.status === "cancelled"
            ? "Cerrada"
            : active && accepted && buyerPaid
              ? "Pago enviado · Por confirmar"
              : active && accepted && sellerConfirmed
                ? "Confirmada · Lista para pagar"
                : (
                    {
                      pending_buyer: "Pendiente del comprador",
                      pending_seller: "Pendiente de la tienda",
                      buyer_accepted: "Condiciones aceptadas",
                    } as Record<string, string>
                  )[r.status] || "Solicitud en revisión"}
      </span>
      <span className="eyebrow">
        SOLICITUD DE COMPRA · VERSIÓN {r.terms_version}
      </span>
      <h3>
        {items.length > 1
          ? "Compra de varios productos"
          : first(r.products)?.title || "Solicitud de producto"}
      </h3>
      {items.length ? (
        items.map((item) => (
          <div className="request-line" key={item.id}>
            <span>
              {item.product_title_snapshot}
              {item.variant_name_snapshot
                ? ` · ${item.variant_name_snapshot}`
                : ""}
              {item.variant_color_snapshot
                ? ` · ${item.variant_color_snapshot}`
                : ""}{" "}
              × {item.quantity}
            </span>
            <strong>{money(item.subtotal, r.currency_code)}</strong>
          </div>
        ))
      ) : (
        <p>
          {r.quantity} unidades · {money(r.unit_price, r.currency_code)} cada
          una
        </p>
      )}
      <div className="purchase-meta-grid">
        <p>
          <strong>Entrega:</strong> {deliveryLabel}
          {r.delivery_city ? ` · ${r.delivery_city}` : ""}
        </p>
        {r.delivery_address && (
          <p>
            <strong>Dirección / punto:</strong> {r.delivery_address}
          </p>
        )}
        {preferredPaymentLabel && (
          <p>
            <strong>Forma de pago:</strong> {preferredPaymentLabel}
          </p>
        )}
        <p>
          <strong>Envío:</strong>{" "}
          {r.shipping_amount > 0
            ? money(r.shipping_amount, r.currency_code)
            : r.delivery_method === "carrier" ||
                (r.delivery_method === "local_delivery" &&
                  r.local_delivery_mode !== "store_pickup")
              ? "A coordinar según ubicación (salvo envío incluido)"
              : "Sin costo de envío"}
        </p>
        {r.delivery_notes && (
          <p>
            <strong>Indicaciones:</strong> {r.delivery_notes}
          </p>
        )}
      </div>
      <strong className="request-total">
        Total productos{r.shipping_amount > 0 ? " + envío" : ""}:{" "}
        {money(r.total_amount, r.currency_code)}
      </strong>
      {r.terms_version > 1 && (
        <p className="field-hint">
          La tienda modificó las condiciones originales. Revisa esta versión
          antes de aceptarla.
        </p>
      )}
      {r.order_id ? (
        <Link
          className="button outlined"
          href={`${seller ? (workspace ? "/mi-tienda/ventas" : "/ventas") : "/compras"}/${r.order_id}`}
        >
          Ver pedido confirmado
        </Link>
      ) : r.status === "cancelled" ? (
        <div className="purchase-closed-summary" role="status">
          <strong>
            Cerrado por{" "}
            {r.cancelled_by_role === "seller"
              ? "el vendedor"
              : r.cancelled_by_role === "buyer"
                ? "el cliente"
                : "una de las partes"}
          </strong>
          {r.cancellation_reason_label && (
            <span>Motivo: {r.cancellation_reason_label}</span>
          )}
          {r.cancellation_note && (
            <p className="purchase-closed-note">{r.cancellation_note}</p>
          )}
        </div>
      ) : (
        <>
          {!seller && recipientName && (
            <div
              className={`purchase-recipient-notice ${recipientVerified ? "verified" : "unverified"}`}
            >
              {recipientVerified ? (
                <ShieldCheck size={16} aria-hidden="true" />
              ) : (
                <TriangleAlert size={16} aria-hidden="true" />
              )}
              <span>
                Pagar únicamente a favor de <strong>{recipientName}</strong>. No
                pagues si te piden transferir a otro nombre.
              </span>
            </div>
          )}
          <p className="field-hint">
            {accepted
              ? "El comprador aceptó esta versión del acuerdo."
              : "Las condiciones necesitan la aceptación del comprador."}{" "}
            El pago se coordina directamente con la tienda.
          </p>
          {!seller && active && !accepted && (
            <ActionForm
              title="Aceptar condiciones de compra"
              confirmation="Revisé los productos, el precio total y la entrega de esta versión y acepto el acuerdo."
              onSubmit={async () =>
                rpc("accept_direct_purchase_terms", { p_request_id: r.id })
              }
            />
          )}
          {!seller && active && accepted && !sellerConfirmed && (
            <p className="chat-next-step">
              Esperando que la tienda confirme disponibilidad de los productos
              para habilitar el pago.
            </p>
          )}
          {!seller && active && accepted && sellerConfirmed && !buyerPaid && (
            <div className="purchase-step-box">
              <p className="chat-next-step">
                La tienda confirmó tu orden de compra. Ya puedes ver los datos
                de cobro, realizar el pago y subir tu comprobante.
              </p>
              <PurchasePaymentModal
                requestId={r.id}
                defaultOpen={autoOpenPayment}
                onPaid={onUpdated}
              />
            </div>
          )}
          {!seller && active && accepted && sellerConfirmed && buyerPaid && (
            <div className="purchase-paid-banner" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <div>
                <strong>Avisaste que ya pagaste ({paymentMethodLabel})</strong>
                {r.buyer_payment_reference && (
                  <span>Referencia: {r.buyer_payment_reference}</span>
                )}
                {r.buyer_payment_proof_url ? (
                  <a
                    href={r.buyer_payment_proof_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link"
                  >
                    Ver comprobante adjunto
                  </a>
                ) : (
                  <span>
                    Si aún no lo hiciste, envía la captura de tu comprobante en
                    el chat.
                  </span>
                )}
                <span>
                  Esperando que la tienda verifique el pago y cree tu pedido.
                </span>
              </div>
              <PurchasePaymentModal
                requestId={r.id}
                alreadyMarkedPaid
                onPaid={onUpdated}
              />
            </div>
          )}
          {seller && active && !accepted && (
            <p className="chat-next-step">
              El comprador debe aceptar esta versión antes de confirmar la orden
              y habilitar el pago.
            </p>
          )}
          {seller && active && (
            <>
              {accepted && !sellerConfirmed && (
                <ActionForm
                  title="Confirmar orden de compra"
                  description="Confirma que tienes disponibilidad de todos los productos y entregas. Esto habilitará al cliente el botón «Pagar» con tu QR y cuentas."
                  confirmation="Confirmé stock y condiciones; habilito al cliente para realizar el pago."
                  onSubmit={async () =>
                    rpc("confirm_direct_purchase_request_availability", {
                      p_request_id: r.id,
                    })
                  }
                />
              )}
              {accepted && sellerConfirmed && !buyerPaid && (
                <p className="chat-next-step">
                  Orden confirmada. Esperando que el cliente realice el pago y
                  pulse «Ya pagué».
                </p>
              )}
              {accepted && sellerConfirmed && buyerPaid && (
                <div className="purchase-paid-banner" role="status">
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <div>
                    <strong>
                      El cliente indicó que ya pagó ({paymentMethodLabel})
                    </strong>
                    {r.buyer_payment_reference && (
                      <span>Referencia: {r.buyer_payment_reference}</span>
                    )}
                    {r.buyer_payment_proof_url && (
                      <a
                        href={r.buyer_payment_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-link"
                      >
                        Ver comprobante de pago adjunto
                      </a>
                    )}
                    <span>
                      Verifica el ingreso en tu cuenta y confirma abajo para
                      crear el pedido.
                    </span>
                  </div>
                </div>
              )}
              <ActionForm
                title="Ajustar condiciones"
                description="Cualquier cambio requiere que el comprador vuelva a aceptar las condiciones."
                fields={fields}
                onSubmit={async (form) => {
                  const common = {
                    p_request_id: r.id,
                    p_shipping_amount: Number(form.get("shipping")),
                    p_delivery_method: String(form.get("delivery")),
                    p_local_delivery_mode: String(form.get("local")),
                    p_delivery_notes:
                      String(form.get("notes") || "").trim() || null,
                  };
                  if (items.length)
                    await rpc("update_multi_purchase_request_v3", {
                      ...common,
                      p_items: items.map((item) => ({
                        id: item.id,
                        quantity: Number(form.get(`quantity-${item.id}`)),
                        unit_price: Number(form.get(`price-${item.id}`)),
                      })),
                    });
                  else
                    await rpc("update_direct_purchase_request_v3", {
                      ...common,
                      p_quantity: Number(form.get("quantity")),
                      p_unit_price: Number(form.get("price")),
                    });
                }}
              />
              {accepted &&
                sellerConfirmed &&
                ["pending_seller", "buyer_accepted"].includes(r.status) && (
                  <ActionForm
                    title={
                      buyerPaid
                        ? "Confirmar pago recibido y crear pedido"
                        : "Confirmar pago manual (efectivo / directo)"
                    }
                    description="Esta confirmación crea el pedido y descuenta el inventario. No envía ni recibe dinero mediante Vendame."
                    confirmation="Verifiqué que recibí el pago directo del comprador y confirmo el acuerdo."
                    onSubmit={async () =>
                      rpc("confirm_direct_purchase_payment_v2", {
                        p_request_id: r.id,
                      })
                    }
                  />
                )}
            </>
          )}
          {active && (
            <ClosePurchaseRequestButton
              requestId={r.id}
              seller={seller}
              onUpdated={onUpdated}
            />
          )}
        </>
      )}
    </section>
  );
}
export function OfferCard({
  offer,
  seller,
  recipientName,
  recipientVerified,
  onUpdated,
}: {
  offer: CustomOffer;
  seller: boolean;
  recipientName?: string;
  recipientVerified?: boolean;
  onUpdated: () => Promise<void>;
}) {
  const workspace = usePathname().startsWith("/mi-tienda");
  async function rpc(name: string, params: Record<string, unknown>) {
    const { error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "La oferta no está disponible o sus condiciones cambiaron.",
      );
    await onUpdated();
  }
  const expired = new Date(offer.expires_at).getTime() < Date.now();
  const pending = offer.status === "pending" && !expired;
  return (
    <section className="purchase-card">
      <span
        className={`chat-status ${offer.status === "accepted" ? "success" : pending ? "pending" : "muted"}`}
      >
        {pending
          ? "Pendiente de respuesta"
          : offer.status === "accepted"
            ? "Aceptada"
            : offer.status === "expired" ||
                (expired && offer.status === "pending")
              ? "Vencida"
              : offer.status === "cancelled"
                ? "Cancelada"
                : "Rechazada"}
      </span>
      <span className="eyebrow">OFERTA DEL VENDEDOR</span>
      {offer.custom_offer_items && offer.custom_offer_items.length > 0 ? (
        <>
          <h3>
            {offer.custom_offer_items.length === 1
              ? offer.custom_offer_items[0].product_title_snapshot
              : `Combo de ${offer.custom_offer_items.length} productos`}
          </h3>
          <ul className="offer-card-items">
            {offer.custom_offer_items.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.product_title_snapshot}</strong>
                  {[item.variant_name_snapshot, item.variant_color_snapshot]
                    .filter(Boolean)
                    .join(" · ") && (
                    <small>
                      {" "}
                      ·{" "}
                      {[item.variant_name_snapshot, item.variant_color_snapshot]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                </span>
                <span>
                  {item.quantity} × {money(item.unit_price, offer.currency_code)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h3>{first(offer.products)?.title || "Oferta de producto"}</h3>
          <p>
            {offer.quantity} unidades ·{" "}
            {money(offer.unit_price, offer.currency_code)}
          </p>
        </>
      )}
      <p>Entrega: {money(offer.shipping_amount, offer.currency_code)}</p>
      <strong>Total: {money(offer.total_amount, offer.currency_code)}</strong>
      <p>{offer.note}</p>
      {pending && !seller && recipientName && (
        <div
          className={`purchase-recipient-notice ${recipientVerified ? "verified" : "unverified"}`}
        >
          {recipientVerified ? (
            <ShieldCheck size={16} aria-hidden="true" />
          ) : (
            <TriangleAlert size={16} aria-hidden="true" />
          )}
          <span>
            Pagar únicamente a favor de <strong>{recipientName}</strong>. No
            pagues si te piden transferir a otro nombre.
          </span>
        </div>
      )}
      <p className="field-hint">
        {expired && offer.status === "pending"
          ? "Oferta vencida"
          : (
              {
                pending: "Pendiente de respuesta",
                accepted: "Oferta aceptada",
                declined: "Oferta rechazada",
                rejected: "Oferta rechazada",
                cancelled: "Oferta cancelada",
                expired: "Oferta vencida",
              } as Record<string, string>
            )[offer.status] || offer.status}{" "}
        · Vence {new Date(offer.expires_at).toLocaleString("es-BO")}
      </p>
      {pending && !seller && (
        <>
          <ActionForm
            title="Aceptar oferta"
            confirmation="Revisé y acepto las condiciones. Coordinaré el pago directo con el vendedor."
            onSubmit={async () =>
              rpc("accept_direct_custom_offer", { p_offer_id: offer.id })
            }
          />
          <ActionForm
            title="Rechazar oferta"
            onSubmit={async () =>
              rpc("update_custom_offer_status", {
                p_offer_id: offer.id,
                p_status: "declined",
              })
            }
          />
        </>
      )}
      {pending && seller && (
        <ActionForm
          title="Cancelar oferta"
          onSubmit={async () =>
            rpc("update_custom_offer_status", {
              p_offer_id: offer.id,
              p_status: "cancelled",
            })
          }
        />
      )}{" "}
      {offer.accepted_order_id && (
        <Link
          className="text-link"
          href={`${seller ? (workspace ? "/mi-tienda/ventas" : "/ventas") : "/compras"}/${offer.accepted_order_id}`}
        >
          Ver pedido
        </Link>
      )}
    </section>
  );
}
