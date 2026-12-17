"use client";

import { useEffect, useState } from "react";
import {
  QrCode,
  Landmark,
  Banknote,
  Copy,
  Check,
  Download,
  ShieldCheck,
  TriangleAlert,
  CheckCircle2,
  Upload,
  X,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { uploadImage } from "@/lib/media";
import { money } from "@/lib/types";
import { storeBrandStyle } from "@/lib/brand-palette";
import { Dialog } from "./dialog";
import type { StoreBankAccount } from "./seller-payment-settings";

type PaymentDetails = {
  request_id: string;
  store_name: string;
  currency_code: string;
  total_amount: number;
  recipient_name?: string | null;
  recipient_verified: boolean;
  accepted_payment_methods: string[];
  qr_url?: string | null;
  qr_bank_name?: string | null;
  qr_expires_at?: string | null;
  qr_expired?: boolean;
  bank_accounts: StoreBankAccount[];
  brand_primary_color?: string | null;
  brand_accent_color?: string | null;
  brand_emphasis_color?: string | null;
};

export function PurchasePaymentModal({
  requestId,
  alreadyMarkedPaid,
  defaultOpen = false,
  onPaid,
}: {
  requestId: string;
  alreadyMarkedPaid?: boolean;
  defaultOpen?: boolean;
  onPaid: () => Promise<void>;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState<PaymentDetails | null>(null);
  const [loadError, setLoadError] = useState("");
  const [method, setMethod] = useState<"qr" | "bank_transfer" | "cash" | "other">(
    "qr",
  );
  const [reference, setReference] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setSubmitError("");
    void Promise.resolve(
      getSupabase()!.rpc("get_purchase_request_payment_details", {
        p_request_id: requestId,
      }),
    )
      .then((res) => {
        if (cancelled) return;
        if (res.error || !res.data) {
          setLoadError(
            res.error?.message ||
              "No se pudieron cargar los datos de pago de la tienda.",
          );
          setDetails(null);
          return;
        }
        const payload = res.data as unknown as PaymentDetails;
        setDetails(payload);
        const allowQr = Boolean(
          payload.qr_url &&
            (!payload.accepted_payment_methods?.length ||
              payload.accepted_payment_methods.includes("qr")),
        );
        const allowBanks = Boolean(
          payload.bank_accounts?.length &&
            (!payload.accepted_payment_methods?.length ||
              payload.accepted_payment_methods.includes("bank_transfer")),
        );
        if (allowQr) {
          setMethod("qr");
        } else if (allowBanks) {
          setMethod("bank_transfer");
        } else if (payload.accepted_payment_methods?.includes("cash")) {
          setMethod("cash");
        } else {
          setMethod("other");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, requestId]);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleMarkPaid(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !confirmed) return;
    setBusy(true);
    setSubmitError("");
    try {
      let proofUrl: string | null = null;
      if (proofFile) {
        const uploaded = await uploadImage(proofFile, "chat");
        proofUrl = uploaded.url;
      }
      const { error } = await getSupabase()!.rpc(
        "mark_direct_purchase_request_paid",
        {
          p_request_id: requestId,
          p_payment_method: method,
          p_reference: reference.trim() || null,
          p_proof_url: proofUrl,
        },
      );
      if (error) {
        throw new Error(
          error.message || "No se pudo registrar el aviso de pago.",
        );
      }
      setOpen(false);
      setConfirmed(false);
      setReference("");
      setProofFile(null);
      await onPaid();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "No se pudo registrar el aviso de pago.",
      );
    } finally {
      setBusy(false);
    }
  }

  const hasQr = Boolean(
    details?.qr_url &&
      (!details?.accepted_payment_methods?.length ||
        details.accepted_payment_methods.includes("qr")),
  );
  const hasBanks = Boolean(
    details?.bank_accounts?.length &&
      (!details?.accepted_payment_methods?.length ||
        details.accepted_payment_methods.includes("bank_transfer")),
  );
  const acceptsCash = Boolean(
    details?.accepted_payment_methods?.includes("cash"),
  );
  const brandStyle = details
    ? storeBrandStyle({
        primaryColor: details.brand_primary_color || undefined,
        accentColor: details.brand_accent_color || undefined,
        emphasisColor: details.brand_emphasis_color || undefined,
      })
    : {};
  const hasBrand = Object.keys(brandStyle).length > 0;

  return (
    <>
      <button
        type="button"
        className={
          alreadyMarkedPaid
            ? "button outlined small purchase-pay-btn"
            : "button primary purchase-pay-btn"
        }
        onClick={() => setOpen(true)}
      >
        <QrCode size={16} aria-hidden="true" />
        {alreadyMarkedPaid ? "Ver datos de pago nuevamente" : "Pagar ahora"}
      </button>

      <Dialog
        open={open}
        title="Pagar orden de compra"
        busy={busy}
        className={`payment-modal-dialog${hasBrand ? " branded-checkout-dialog" : ""}`}
        style={brandStyle}
        onClose={() => !busy && setOpen(false)}
      >
        {loading ? (
          <p className="field-hint">Cargando datos de cobro de la tienda…</p>
        ) : loadError ? (
          <p className="form-status form-error" role="alert">
            {loadError}
          </p>
        ) : details ? (
          <div className="payment-modal-body">
            <div className="payment-amount-box">
              <div>
                <small>Total exacto a pagar a {details.store_name}</small>
                <strong>
                  {money(details.total_amount, details.currency_code)}
                </strong>
              </div>
              <button
                type="button"
                className="payment-copy-btn"
                onClick={() =>
                  void copyText("amount", String(details.total_amount))
                }
              >
                {copiedKey === "amount" ? (
                  <>
                    <Check size={14} aria-hidden="true" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy size={14} aria-hidden="true" />
                    Copiar monto
                  </>
                )}
              </button>
            </div>

            {details.recipient_name && (
              <div
                className={`purchase-recipient-notice ${details.recipient_verified ? "verified" : "unverified"}`}
              >
                {details.recipient_verified ? (
                  <ShieldCheck size={18} aria-hidden="true" />
                ) : (
                  <TriangleAlert size={18} aria-hidden="true" />
                )}
                <span>
                  <strong>
                    {details.recipient_verified
                      ? "Titular verificado"
                      : "Titular registrado"}
                    :
                  </strong>{" "}
                  Pagar únicamente a favor de{" "}
                  <strong>{details.recipient_name}</strong>. No pagues si el QR
                  o cuenta muestra otro nombre. Véndame no recibe tu dinero.
                </span>
              </div>
            )}

            <div
              className="payment-modal-tabs"
              role="tablist"
              aria-label="Opciones de pago"
            >
              {hasQr && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "qr"}
                  className={`payment-modal-tab${method === "qr" ? " is-active" : ""}`}
                  onClick={() => setMethod("qr")}
                >
                  <QrCode size={15} aria-hidden="true" />
                  QR bancario
                </button>
              )}
              {hasBanks && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "bank_transfer"}
                  className={`payment-modal-tab${method === "bank_transfer" ? " is-active" : ""}`}
                  onClick={() => setMethod("bank_transfer")}
                >
                  <Landmark size={15} aria-hidden="true" />
                  Transferencia
                </button>
              )}
              {(acceptsCash || (!hasQr && !hasBanks)) && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "cash" || method === "other"}
                  className={`payment-modal-tab${method === "cash" || method === "other" ? " is-active" : ""}`}
                  onClick={() => setMethod(acceptsCash ? "cash" : "other")}
                >
                  <Banknote size={15} aria-hidden="true" />
                  {acceptsCash ? "Efectivo / acuerdo" : "Coordinar en chat"}
                </button>
              )}
            </div>

            {method === "qr" && details.qr_url && (
              <div className="payment-qr-panel">
                <div className="payment-qr-frame">
                  <img
                    src={details.qr_url}
                    alt={`QR de cobro de ${details.store_name}`}
                  />
                </div>
                {details.qr_bank_name && (
                  <p className="payment-qr-meta">
                    Entidad: <strong>{details.qr_bank_name}</strong>
                  </p>
                )}
                <p className="field-hint">
                  Escanea o descarga este QR en tu app bancaria e ingresa el
                  monto exacto:{" "}
                  <strong>
                    {money(details.total_amount, details.currency_code)}
                  </strong>
                  .
                </p>
                <a
                  href={details.qr_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={`qr-${details.store_name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`}
                  className="button outlined small"
                >
                  <Download size={15} aria-hidden="true" />
                  Abrir / descargar QR
                </a>
              </div>
            )}

            {method === "bank_transfer" && hasBanks && (
              <div className="payment-banks-panel">
                {details.bank_accounts.map((acc) => (
                  <div className="payment-bank-item" key={acc.id}>
                    <div className="payment-bank-item-head">
                      <div>
                        <strong>{acc.bank_name}</strong>
                        <small>
                          {acc.account_type} · {acc.currency_code}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="payment-copy-btn"
                        onClick={() =>
                          void copyText(`acc-${acc.id}`, acc.account_number)
                        }
                      >
                        {copiedKey === `acc-${acc.id}` ? (
                          <>
                            <Check size={13} aria-hidden="true" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy size={13} aria-hidden="true" />
                            Copiar
                          </>
                        )}
                      </button>
                    </div>
                    <code className="payment-bank-number">
                      {acc.account_number}
                    </code>
                    {acc.note && <p className="field-hint">{acc.note}</p>}
                  </div>
                ))}
              </div>
            )}

            {(method === "cash" || method === "other") && (
              <div className="payment-fallback-panel">
                {details.qr_expired && (
                  <p className="field-hint">
                    El QR guardado de esta tienda expiró. Pídele los datos
                    actualizados en el chat o coordina el pago directo.
                  </p>
                )}
                {!hasQr && !hasBanks && !details.qr_expired && (
                  <p className="field-hint">
                    Esta tienda aún no cargó un QR fijo ni cuenta bancaria en su
                    perfil. Coordina el pago por el chat y confirma aquí cuando
                    esté listo.
                  </p>
                )}
                {acceptsCash && (
                  <p className="field-hint">
                    Si acordaste pago en efectivo o contra entrega, confírmalo
                    abajo para que la tienda pueda preparar tu pedido.
                  </p>
                )}
              </div>
            )}

            {!alreadyMarkedPaid && (
              <form
                className="form-stack payment-confirm-form"
                onSubmit={handleMarkPaid}
                aria-busy={busy}
              >
                <fieldset disabled={busy}>
                  {method !== "cash" && (
                    <div className="payment-proof-upload-box">
                      <span className="payment-proof-label">
                        Comprobante de pago (recomendado)
                      </span>
                      <p className="field-hint">
                        Sube aquí la captura de tu transferencia o QR (o envíala
                        en el chat) para que la tienda verifique tu pago más
                        rápido.
                      </p>
                      {proofFile ? (
                        <div className="payment-proof-selected">
                          <span>{proofFile.name}</span>
                          <button
                            type="button"
                            className="payment-copy-btn"
                            onClick={() => setProofFile(null)}
                          >
                            <X size={13} aria-hidden="true" />
                            Quitar
                          </button>
                        </div>
                      ) : (
                        <label className="button outlined small qr-upload-btn">
                          <Upload size={14} aria-hidden="true" />
                          Adjuntar comprobante
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={busy}
                            onChange={(ev) =>
                              setProofFile(ev.target.files?.[0] || null)
                            }
                          />
                        </label>
                      )}
                    </div>
                  )}
                  <label>
                    Referencia o nro. de operación (opcional)
                    <input
                      type="text"
                      maxLength={120}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="Ej. Comprobante #48291 o banco de origen"
                    />
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    <span>
                      Verifiqué que el nombre del titular coincide y ya realicé
                      el pago correspondiente.
                    </span>
                  </label>
                  {submitError && (
                    <p className="form-status form-error" role="alert">
                      {submitError}
                    </p>
                  )}
                  <div className="form-actions">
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
                      disabled={busy || !confirmed}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      {busy ? "Avisando a la tienda…" : "Ya pagué"}
                    </button>
                  </div>
                </fieldset>
              </form>
            )}
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
