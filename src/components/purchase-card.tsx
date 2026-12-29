"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  TriangleAlert,
  XCircle,
  AlertTriangle,
  ShieldAlert,
  Upload,
  SlidersHorizontal,
  Package,
  Truck,
  Store,
  Users,
  CreditCard,
  MapPin,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { uploadImage } from "@/lib/media";
import { money } from "@/lib/types";
import { first } from "@/lib/orders";
import {
  formatPaymentMethodLabel,
  safePaymentMediaUrl,
} from "@/lib/payment-methods";
import {
  describeCarrierDeliveryMode,
  getCountryCarrierCopy,
  normalizeStoreDeliveryOptions,
  resolveRequestDeliveryOptionCode,
  type StoreDeliveryOptionCode,
} from "@/lib/delivery-modes";
import { OrderAction as ActionForm } from "./action-form";
import { Dialog } from "./dialog";
import { PurchasePaymentModal } from "./purchase-payment-modal";
import { PaymentProofTrigger } from "./protected-image";
import { useShop } from "./providers";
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
  preferred_payment_provider?: string | null;
  seller_confirmed_at?: string | null;
  buyer_marked_paid_at?: string | null;
  buyer_payment_method?: string | null;
  buyer_payment_provider?: string | null;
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

type PaidCloseResolution =
  | "refund_completed"
  | "payment_not_received"
  | "payment_issue";

function ClosePurchaseRequestButton({
  requestId,
  seller,
  buyerPaid,
  totalLabel,
  onUpdated,
}: {
  requestId: string;
  seller: boolean;
  buyerPaid: boolean;
  totalLabel: string;
  onUpdated: () => Promise<void>;
}) {
  const options = seller ? SELLER_CLOSE_REASONS : BUYER_CLOSE_REASONS;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(options[0][0]);
  const [paidResolution, setPaidResolution] =
    useState<PaidCloseResolution>("refund_completed");
  const [refundRef, setRefundRef] = useState("");
  const [paidConfirmed, setPaidConfirmed] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function resetForm() {
    setReason(options[0][0]);
    setPaidResolution("refund_completed");
    setRefundRef("");
    setPaidConfirmed(false);
    setNote("");
    setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (reason === "other" && note.trim().length < 3) {
      setError("Indica brevemente el motivo del cierre.");
      return;
    }
    if (buyerPaid) {
      if (paidResolution === "refund_completed" && refundRef.trim().length < 3) {
        setError(
          "Indica la referencia, fecha o medio con el que se realizó el reembolso.",
        );
        return;
      }
      if (paidResolution === "payment_issue" && note.trim().length < 8) {
        setError(
          "Describe brevemente el problema ocurrido con el pago para dejar constancia.",
        );
        return;
      }
      if (!paidConfirmed) {
        setError(
          "Debes confirmar la verificación del pago o reembolso antes de cerrar la orden.",
        );
        return;
      }
    }

    let composedNote = note.trim();
    if (buyerPaid) {
      const prefix =
        paidResolution === "refund_completed"
          ? `[Reembolso confirmado · Ref: ${refundRef.trim()}]`
          : paidResolution === "payment_not_received"
            ? "[Pago no acreditado / rechazado]"
            : "[Incidencia con el pago]";
      composedNote = composedNote ? `${prefix} ${composedNote}` : prefix;
    }

    setBusy(true);
    setError("");
    try {
      const { error: rpcError } = await getSupabase()!.rpc(
        "cancel_direct_purchase_request",
        {
          p_request_id: requestId,
          p_reason_code: reason,
          p_note: composedNote || null,
        },
      );
      if (rpcError) {
        throw new Error(
          rpcError.message || "No se pudo cerrar la orden de compra.",
        );
      }
      setOpen(false);
      resetForm();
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

  const paidResolutionOptions: Array<{
    code: PaidCloseResolution;
    title: string;
    hint: string;
  }> = seller
    ? [
        {
          code: "refund_completed",
          title: "Ya realicé el reembolso al comprador",
          hint: "El dinero fue devuelto por transferencia, QR o efectivo.",
        },
        {
          code: "payment_not_received",
          title: "El pago nunca se acreditó en mi cuenta",
          hint: "Verifiqué mi banco o billetera y no recibí el monto.",
        },
        {
          code: "payment_issue",
          title: "Hubo un problema con el pago",
          hint: "Monto incompleto, comprobante inconsistente u otra incidencia.",
        },
      ]
    : [
        {
          code: "refund_completed",
          title: "Ya recibí o acordé el reembolso con la tienda",
          hint: "La tienda devolvió el importe o confirmó la devolución.",
        },
        {
          code: "payment_not_received",
          title: "Mi pago no llegó a completarse o fue rechazado",
          hint: "El banco o billetera no debitó el monto.",
        },
        {
          code: "payment_issue",
          title: "Tuve un problema con el pago",
          hint: "Describe el inconveniente para dejar constancia en el chat.",
        },
      ];

  return (
    <>
      <button
        type="button"
        className="purchase-close-trigger"
        onClick={() => {
          resetForm();
          setOpen(true);
        }}
      >
        <XCircle size={15} aria-hidden="true" />
        Cerrar orden
      </button>
      <Dialog
        open={open}
        title="Cerrar orden de compra"
        className="close-order-dialog"
        busy={busy}
        onClose={() => !busy && setOpen(false)}
      >
        <div className="close-order-summary">
          <div>
            <span className="close-order-summary-kicker">
              Resumen de la orden
            </span>
            <strong>Total: {totalLabel}</strong>
          </div>
          <span
            className={`close-order-pay-pill${buyerPaid ? " is-paid" : ""}`}
          >
            {buyerPaid ? "Pago informado" : "Sin pago registrado"}
          </span>
        </div>

        {buyerPaid && (
          <div className="close-order-paid-warning" role="alert">
            <ShieldAlert size={18} aria-hidden="true" />
            <div>
              <strong>Esta orden ya tiene un pago informado</strong>
              <p>
                {seller
                  ? "Antes de cerrarla, confirma si ya realizaste el reembolso al comprador o indica qué ocurrió con el pago."
                  : "Cierra esta orden solo si ya recibiste el reembolso, si el pago no se acreditó o dejando constancia del problema."}
              </p>
            </div>
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit} aria-busy={busy}>
          <fieldset disabled={busy}>
            {buyerPaid && (
              <div className="close-order-section">
                <span className="close-order-section-title">
                  1. Estado del pago y reembolso
                </span>
                <div
                  className="close-reason-list"
                  role="radiogroup"
                  aria-label="Estado del pago y reembolso"
                >
                  {paidResolutionOptions.map((item) => (
                    <label
                      key={item.code}
                      className={`close-reason-option is-rich${paidResolution === item.code ? " is-selected" : ""}`}
                    >
                      <input
                        type="radio"
                        name="paid-resolution"
                        value={item.code}
                        checked={paidResolution === item.code}
                        onChange={() => {
                          setPaidResolution(item.code);
                          setError("");
                        }}
                      />
                      <span className="close-reason-copy">
                        <strong>{item.title}</strong>
                        <small>{item.hint}</small>
                      </span>
                    </label>
                  ))}
                </div>
                {paidResolution === "refund_completed" && (
                  <label className="close-order-refund-ref">
                    Referencia o detalle del reembolso
                    <input
                      type="text"
                      maxLength={140}
                      required
                      value={refundRef}
                      onChange={(e) => setRefundRef(e.target.value)}
                      placeholder="Ej. Transferencia BNB #45812 · Devuelto hoy por QR"
                    />
                  </label>
                )}
              </div>
            )}

            <div className="close-order-section">
              <span className="close-order-section-title">
                {buyerPaid ? "2. Motivo del cierre" : "Motivo del cierre"}
              </span>
              <div
                className="close-reason-list"
                role="radiogroup"
                aria-label="Motivo del cierre"
              >
                {options.map(([code, label]) => (
                  <label
                    key={code}
                    className={`close-reason-option is-rich${reason === code ? " is-selected" : ""}`}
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
                    <span className="close-reason-copy">
                      <strong>{label}</strong>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <label>
              {buyerPaid && paidResolution === "payment_issue"
                ? "Describe el problema ocurrido con el pago (obligatorio)"
                : reason === "other"
                  ? "Especifica el motivo"
                  : "Detalle adicional (opcional)"}
              <textarea
                rows={3}
                maxLength={500}
                required={
                  reason === "other" ||
                  (buyerPaid && paidResolution === "payment_issue")
                }
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  buyerPaid && paidResolution === "payment_issue"
                    ? "Explica brevemente qué ocurrió con el pago y cómo se resolverá…"
                    : reason === "other"
                      ? "Describe brevemente por qué cierras esta orden…"
                      : "Agrega contexto que quede visible para ambas partes…"
                }
              />
            </label>

            {buyerPaid && (
              <label className="close-order-confirm-check">
                <input
                  type="checkbox"
                  checked={paidConfirmed}
                  onChange={(e) => {
                    setPaidConfirmed(e.target.checked);
                    setError("");
                  }}
                />
                <span>
                  {seller
                    ? "Confirmo que verifiqué el pago y que el reembolso o incidencia queda claramente informado al comprador."
                    : "Confirmo que revisé el estado del pago/reembolso y deseo cerrar esta orden de compra."}
                </span>
              </label>
            )}

            {error && (
              <p className="form-status form-error" role="alert">
                <AlertTriangle
                  size={15}
                  style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }}
                  aria-hidden="true"
                />
                {error}
              </p>
            )}

            <div className="form-actions close-order-actions">
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Volver
              </button>
              <button
                type="submit"
                className="button danger"
                disabled={busy || (buyerPaid && !paidConfirmed)}
              >
                {busy
                  ? "Cerrando…"
                  : buyerPaid
                    ? "Confirmar cierre y constancia"
                    : "Confirmar cierre"}
              </button>
            </div>
          </fieldset>
        </form>
      </Dialog>
    </>
  );
}

export function PaidCancelledDisputeButton({
  requestId,
  onOpened,
}: {
  requestId: string;
  onOpened?: () => Promise<void>;
}) {
  const { user, notice } = useShop();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(
    "Realicé el pago y la orden fue cerrada sin recibir el reembolso.",
  );
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !user) return;
    if (reason.trim().length < 8) {
      setError("Describe brevemente el problema (mínimo 8 caracteres).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const db = getSupabase()!;
      const { data, error: rpcError } = await db.rpc(
        "open_paid_request_dispute",
        {
          p_request_id: requestId,
          p_reason: reason.trim(),
        },
      );
      if (rpcError || !data) {
        throw new Error(
          rpcError?.message || "No se pudo abrir el reclamo.",
        );
      }
      const payload = data as { order_id?: string; dispute_id?: string };
      if (!payload.order_id || !payload.dispute_id) {
        throw new Error("No se recibió la referencia del reclamo.");
      }

      if (files.length > 0) {
        const uploaded = await Promise.all(
          files.slice(0, 5).map((f) => uploadImage(f, "claims", payload.order_id!)),
        );
        const { error: evError } = await db.from("dispute_evidence").insert(
          uploaded.map((img) => ({
            dispute_id: payload.dispute_id!,
            uploaded_by: user.id,
            image_url: img.url,
          })),
        );
        if (evError) {
          notice(
            "El reclamo se abrió, pero algunas imágenes no se adjuntaron. Puedes subirlas dentro del reclamo.",
          );
        }
      }

      setOpen(false);
      setFiles([]);
      if (onOpened) await onOpened();
      notice("Reclamo abierto. Ahora ambas partes pueden adjuntar comprobantes.");
      router.push(`/compras/${payload.order_id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo abrir el reclamo. Intenta nuevamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="paid-dispute-trigger"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <ShieldAlert size={15} aria-hidden="true" />
        Tengo un problema
      </button>
      <Dialog
        open={open}
        title="Abrir reclamo por pago o reembolso"
        className="close-order-dialog"
        busy={busy}
        onClose={() => !busy && setOpen(false)}
      >
        <div className="close-order-paid-warning" role="status">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <strong>Se abrirá un reclamo formal como en un pedido</strong>
            <p>
              Adjunta comprobantes adicionales de tu pago o de que no recibiste
              el reembolso. Luego la tienda podrá subir su comprobante de no
              abono o de reembolso para resolver el caso.
            </p>
          </div>
        </div>
        <form className="form-stack" onSubmit={handleSubmit} aria-busy={busy}>
          <fieldset disabled={busy}>
            <label>
              Describe qué ocurrió con tu pago o reembolso
              <textarea
                rows={4}
                maxLength={1200}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ej. Transferí el monto acordado el 22/12, el vendedor cerró la orden y aún no recibo el reembolso…"
              />
            </label>
            <label>
              Comprobantes adicionales (estado de cuenta, transferencia, capturas)
              <div className="paid-dispute-upload-box">
                <Upload size={16} aria-hidden="true" />
                <span>
                  {files.length > 0
                    ? `${files.length} archivo(s) seleccionado(s)`
                    : "Seleccionar hasta 5 imágenes (JPG, PNG o WebP)"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) =>
                    setFiles(Array.from(e.target.files || []).slice(0, 5))
                  }
                />
              </div>
              <small className="field-hint">
                Si ya habías adjuntado un comprobante de pago en la orden, se
                incluirá automáticamente en el reclamo.
              </small>
            </label>
            {error && (
              <p className="form-status form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions close-order-actions">
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="button danger" disabled={busy}>
                {busy ? "Abriendo reclamo…" : "Abrir reclamo"}
              </button>
            </div>
          </fieldset>
        </form>
      </Dialog>
    </>
  );
}

type AdjustDraftItem = {
  id: string;
  title: string;
  subtitle: string;
  quantity: string;
  unitPrice: string;
};

function AdjustPurchaseRequestModal({
  request: r,
  preferredPaymentLabel,
  storeCountryCode,
  storeDeliveryOptions,
  onSubmitRpc,
}: {
  request: PurchaseRequest;
  preferredPaymentLabel?: string;
  storeCountryCode?: string;
  storeDeliveryOptions?: string[];
  onSubmitRpc: (name: string, params: Record<string, unknown>) => Promise<void>;
}) {
  const items = r.direct_purchase_request_items || [];
  const carrierCopy = getCountryCarrierCopy(storeCountryCode);
  const normalizedStoreOptions =
    normalizeStoreDeliveryOptions(storeDeliveryOptions);
  const currentOption = resolveRequestDeliveryOptionCode(
    r.delivery_method,
    r.local_delivery_mode,
    r.delivery_address,
    normalizedStoreOptions,
  );
  const availableOptions: StoreDeliveryOptionCode[] =
    normalizedStoreOptions.includes(currentOption)
      ? normalizedStoreOptions
      : [currentOption, ...normalizedStoreOptions];

  function buildInitialDrafts(): AdjustDraftItem[] {
    if (items.length > 0) {
      return items.map((item) => ({
        id: item.id,
        title: item.product_title_snapshot,
        subtitle: [item.variant_name_snapshot, item.variant_color_snapshot]
          .filter(Boolean)
          .join(" · "),
        quantity: String(item.quantity),
        unitPrice: String(item.unit_price),
      }));
    }
    return [
      {
        id: "single",
        title: first(r.products)?.title || "Producto",
        subtitle: "",
        quantity: String(r.quantity),
        unitPrice: String(r.unit_price),
      },
    ];
  }

  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<AdjustDraftItem[]>(buildInitialDrafts);
  const [deliveryChoice, setDeliveryChoice] =
    useState<StoreDeliveryOptionCode>(currentOption);
  const [notes, setNotes] = useState(r.delivery_notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function openModal() {
    setDrafts(buildInitialDrafts());
    setDeliveryChoice(currentOption);
    setNotes(r.delivery_notes || "");
    setError("");
    setOpen(true);
  }

  const deliveryOptionMeta: Record<
    StoreDeliveryOptionCode,
    { label: string; hint: string; Icon: typeof Truck }
  > = {
    local_delivery: {
      label: "Delivery local a domicilio",
      hint: "Entrega directa en tu ciudad",
      Icon: Truck,
    },
    store_pickup: {
      label: "Recojo en tienda / punto",
      hint: "Retiro en local o punto registrado",
      Icon: Store,
    },
    pickup: {
      label: "Encuentro en persona",
      hint: "Entrega presencial en punto acordado",
      Icon: Users,
    },
    carrier_home: {
      label: carrierCopy.homeLabel,
      hint: carrierCopy.homeHint,
      Icon: Truck,
    },
    carrier_agency: {
      label: carrierCopy.agencyLabel,
      hint: carrierCopy.agencyHint,
      Icon: Package,
    },
  };

  const parsedDrafts = drafts.map((d) => {
    const qty = Number(d.quantity);
    const price = Number(d.unitPrice);
    const valid =
      Number.isInteger(qty) &&
      qty >= 1 &&
      qty <= 999 &&
      Number.isFinite(price) &&
      price > 0;
    return {
      ...d,
      qty,
      price,
      subtotal: valid ? qty * price : 0,
      valid,
    };
  });
  const allValid = parsedDrafts.every((d) => d.valid);
  const newTotal = parsedDrafts.reduce((acc, d) => acc + d.subtotal, 0);
  const totalChanged = Math.abs(newTotal - r.total_amount) > 0.005;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!allValid) {
      setError(
        "Revisa que todas las cantidades sean enteros entre 1 y 999 y los precios mayores a 0.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const deliveryMethodDb =
        deliveryChoice === "carrier_home" || deliveryChoice === "carrier_agency"
          ? "carrier"
          : deliveryChoice === "pickup"
            ? "pickup"
            : "local_delivery";
      const localDeliveryModeDb =
        deliveryChoice === "store_pickup" ? "store_pickup" : "home_delivery";
      const common = {
        p_request_id: r.id,
        p_shipping_amount: 0,
        p_delivery_method: deliveryMethodDb,
        p_local_delivery_mode: localDeliveryModeDb,
        p_delivery_notes: notes.trim() || null,
      };
      if (items.length > 0) {
        await onSubmitRpc("update_multi_purchase_request_v3", {
          ...common,
          p_items: parsedDrafts.map((d) => ({
            id: d.id,
            quantity: d.qty,
            unit_price: d.price,
          })),
        });
      } else {
        await onSubmitRpc("update_direct_purchase_request_v3", {
          ...common,
          p_quantity: parsedDrafts[0].qty,
          p_unit_price: parsedDrafts[0].price,
        });
      }
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar la solicitud.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="button outlined purchase-adjust-trigger"
        onClick={openModal}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        Ajustar condiciones
      </button>

      <Dialog
        open={open}
        title="Ajustar condiciones"
        busy={busy}
        className="adjust-order-dialog"
        onClose={() => !busy && setOpen(false)}
      >
        <form onSubmit={handleSubmit} className="adjust-order-form">
          <fieldset disabled={busy} className="action-fieldset">
            <p className="adjust-order-notice">
              Cualquier cambio genera la versión {r.terms_version + 1} y requiere
              que el comprador vuelva a aceptar el acuerdo antes de pagar.
            </p>

            {(preferredPaymentLabel || r.delivery_city) && (
              <div className="adjust-order-context">
                {preferredPaymentLabel && (
                  <span className="adjust-context-pill">
                    <CreditCard size={13} aria-hidden="true" />
                    Pago elegido: <strong>{preferredPaymentLabel}</strong>
                  </span>
                )}
                {r.delivery_city && (
                  <span className="adjust-context-pill">
                    <MapPin size={13} aria-hidden="true" />
                    Destino: <strong>{r.delivery_city}</strong>
                  </span>
                )}
              </div>
            )}

            <div className="adjust-order-section">
              <span className="adjust-order-section-title">
                Productos y precios ({r.currency_code})
              </span>
              <div className="adjust-items-list">
                {parsedDrafts.map((item, idx) => (
                  <div className="adjust-item-card" key={item.id}>
                    <div className="adjust-item-head">
                      <div>
                        <strong>{item.title}</strong>
                        {item.subtitle && <small>{item.subtitle}</small>}
                      </div>
                      <span className="adjust-item-subtotal">
                        {money(item.subtotal, r.currency_code)}
                      </span>
                    </div>
                    <div className="adjust-item-inputs">
                      <label className="adjust-input-field">
                        <span>Cantidad</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={999}
                          step={1}
                          required
                          value={item.quantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDrafts((prev) =>
                              prev.map((d, i) =>
                                i === idx ? { ...d, quantity: val } : d,
                              ),
                            );
                          }}
                        />
                      </label>
                      <label className="adjust-input-field">
                        <span>Precio unitario ({r.currency_code})</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0.01}
                          step="any"
                          required
                          value={item.unitPrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDrafts((prev) =>
                              prev.map((d, i) =>
                                i === idx ? { ...d, unitPrice: val } : d,
                              ),
                            );
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
              <div className="adjust-total-bar">
                <div>
                  <small>Total productos acordado</small>
                  {totalChanged && (
                    <span className="adjust-total-prev">
                      Antes: {money(r.total_amount, r.currency_code)}
                    </span>
                  )}
                </div>
                <strong>{money(newTotal, r.currency_code)}</strong>
              </div>
            </div>

            <div className="adjust-order-section">
              <span className="adjust-order-section-title">
                Modalidad de entrega
              </span>
              <div
                className="adjust-delivery-grid"
                role="radiogroup"
                aria-label="Modalidad de entrega"
              >
                {availableOptions.map((code) => {
                  const meta = deliveryOptionMeta[code];
                  const Icon = meta.Icon;
                  const selected = deliveryChoice === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`adjust-delivery-option${selected ? " is-selected" : ""}`}
                      onClick={() => setDeliveryChoice(code)}
                    >
                      <span className="adjust-delivery-icon">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <span className="adjust-delivery-copy">
                        <strong>{meta.label}</strong>
                        <small>{meta.hint}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="adjust-order-section">
              <label className="adjust-notes-field">
                <span className="adjust-order-section-title">
                  Indicaciones de entrega o coordinación
                </span>
                <textarea
                  rows={3}
                  value={notes}
                  placeholder="Ej. horario de recojo, empresa de paquetería o referencia acordada."
                  onChange={(e) => setNotes(e.target.value)}
                />
                <small className="field-hint">
                  El costo de envío no se cobra por adelantado en la orden.
                </small>
              </label>
            </div>

            {error && (
              <p className="form-status form-error" role="alert">
                {error}
              </p>
            )}

            <div className="form-actions close-order-actions">
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={busy || !allValid}
              >
                {busy ? "Guardando…" : "Guardar cambios"}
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
  storeCountryCode,
  storeDeliveryOptions,
  storePrimaryColor,
  storeAccentColor,
  storeEmphasisColor,
  autoOpenPayment = false,
  collapsed = false,
  onUpdated,
}: {
  request: PurchaseRequest;
  seller: boolean;
  recipientName?: string;
  recipientVerified?: boolean;
  storeCountryCode?: string;
  storeDeliveryOptions?: string[];
  storePrimaryColor?: string;
  storeAccentColor?: string;
  storeEmphasisColor?: string;
  autoOpenPayment?: boolean;
  collapsed?: boolean;
  onUpdated: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const active = !["approved", "cancelled"].includes(r.status);
  const accepted = r.buyer_accepted_version === r.terms_version;
  const sellerConfirmed = Boolean(r.seller_confirmed_at);
  const buyerPaid = Boolean(r.buyer_marked_paid_at);
  const paidKey =
    r.buyer_payment_provider ||
    r.buyer_payment_method ||
    r.preferred_payment_provider ||
    r.preferred_payment_method ||
    "";
  const paymentMethodLabel = paidKey
    ? formatPaymentMethodLabel(paidKey)
    : "Pago directo";
  const preferredKey =
    r.preferred_payment_provider || r.preferred_payment_method || "";
  const preferredPaymentLabel = preferredKey
    ? formatPaymentMethodLabel(preferredKey)
    : undefined;
  const safeProofUrl = safePaymentMediaUrl(r.buyer_payment_proof_url);
  const deliveryLabel = describeCarrierDeliveryMode(
    r.delivery_method,
    r.local_delivery_mode,
    r.delivery_address,
    storeCountryCode,
  );
  async function rpc(name: string, params: Record<string, unknown>) {
    const { error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "No se pudo actualizar la solicitud. Revisa el stock y el estado del acuerdo.",
      );
    await onUpdated();
  }
  const items = r.direct_purchase_request_items || [];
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
              ? "A coordinar según ubicación"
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
          href={`${seller ? "/mi-tienda/ventas" : "/compras"}/${r.order_id}`}
        >
          {r.status === "cancelled"
            ? "Ver reclamo abierto"
            : "Ver pedido confirmado"}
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
          {!seller && buyerPaid && (
            <div style={{ marginTop: 8 }}>
              <PaidCancelledDisputeButton
                requestId={r.id}
                onOpened={onUpdated}
              />
            </div>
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
                deliveryMethod={r.delivery_method}
                storePrimaryColor={storePrimaryColor}
                storeAccentColor={storeAccentColor}
                storeEmphasisColor={storeEmphasisColor}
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
                {safeProofUrl ? (
                  <PaymentProofTrigger
                    url={safeProofUrl}
                    label="Ver comprobante adjunto"
                  />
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
                deliveryMethod={r.delivery_method}
                storePrimaryColor={storePrimaryColor}
                storeAccentColor={storeAccentColor}
                storeEmphasisColor={storeEmphasisColor}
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
                  description="Confirma que tienes disponibilidad de todos los productos y entregas. Esto habilitará al cliente el botón «Pagar» con tus datos de cobro."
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
                    {safeProofUrl && (
                      <PaymentProofTrigger
                        url={safeProofUrl}
                        label="Ver comprobante de pago adjunto"
                      />
                    )}
                    <span>
                      Verifica el ingreso en tu cuenta y confirma abajo para
                      crear el pedido.
                    </span>
                  </div>
                </div>
              )}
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
            <div className="purchase-secondary-actions">
              {seller && !buyerPaid && (
                <AdjustPurchaseRequestModal
                  request={r}
                  preferredPaymentLabel={preferredPaymentLabel}
                  storeCountryCode={storeCountryCode}
                  storeDeliveryOptions={storeDeliveryOptions}
                  onSubmitRpc={rpc}
                />
              )}
              <ClosePurchaseRequestButton
                requestId={r.id}
                seller={seller}
                buyerPaid={buyerPaid}
                totalLabel={money(r.total_amount, r.currency_code)}
                onUpdated={onUpdated}
              />
            </div>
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
        · Vence {new Date(offer.expires_at).toLocaleString("es-419")}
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
          href={`${seller ? "/mi-tienda/ventas" : "/compras"}/${offer.accepted_order_id}`}
        >
          Ver pedido
        </Link>
      )}
    </section>
  );
}
