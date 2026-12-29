"use client";

import { useEffect, useMemo, useState } from "react";
import {
  QrCode,
  Landmark,
  Banknote,
  Wallet,
  Zap,
  Globe,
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
import { deleteImage, uploadImage, type UploadedImage } from "@/lib/media";
import { money } from "@/lib/types";
import { storeBrandStyle } from "@/lib/brand-palette";
import {
  computePaymentMethodTrustScore,
  getPaymentProvider,
  resolveStorePaymentMethods,
  safePaymentMediaUrl,
  type PaymentCategory,
  type StorePaymentMethodConfig,
} from "@/lib/payment-methods";
import { Dialog } from "./dialog";
import type { StoreBankAccount } from "./seller-payment-settings";

type PaymentDetails = {
  request_id: string;
  conversation_id?: string | null;
  delivery_method?: string | null;
  store_name: string;
  country_code?: string | null;
  currency_code: string;
  total_amount: number;
  preferred_payment_method?: string | null;
  preferred_payment_provider?: string | null;
  recipient_name?: string | null;
  recipient_verified: boolean;
  accepted_payment_methods: string[];
  payment_methods_config?: StorePaymentMethodConfig[];
  qr_url?: string | null;
  qr_bank_name?: string | null;
  qr_expires_at?: string | null;
  qr_expired?: boolean;
  bank_accounts: StoreBankAccount[];
  brand_primary_color?: string | null;
  brand_accent_color?: string | null;
  brand_emphasis_color?: string | null;
};

function tabIcon(category: PaymentCategory) {
  if (category === "qr") return QrCode;
  if (category === "bank_transfer") return Landmark;
  if (category === "cash") return Banknote;
  if (category === "instant_transfer") return Zap;
  return Wallet;
}

export function PurchasePaymentModal({
  requestId,
  deliveryMethod,
  storePrimaryColor,
  storeAccentColor,
  storeEmphasisColor,
  alreadyMarkedPaid,
  defaultOpen = false,
  onPaid,
}: {
  requestId: string;
  deliveryMethod?: string | null;
  storePrimaryColor?: string | null;
  storeAccentColor?: string | null;
  storeEmphasisColor?: string | null;
  alreadyMarkedPaid?: boolean;
  defaultOpen?: boolean;
  onPaid: () => Promise<void>;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState<PaymentDetails | null>(null);
  const [resolvedDeliveryMethod, setResolvedDeliveryMethod] = useState<string>(
    deliveryMethod || "",
  );
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState<string>("fallback");
  const [showMethodPicker, setShowMethodPicker] = useState(false);
  const [reference, setReference] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  const resolvedMethods = useMemo<StorePaymentMethodConfig[]>(() => {
    if (!details) return [];
    const effectiveDelivery =
      resolvedDeliveryMethod || deliveryMethod || details.delivery_method || "";
    const disallowCash =
      effectiveDelivery === "carrier" ||
      (Boolean(details.preferred_payment_method) &&
        details.preferred_payment_method !== "cash");
    return resolveStorePaymentMethods({
      country_code: details.country_code,
      currency_code: details.currency_code,
      payment_recipient_name: details.recipient_name,
      payment_methods_config: details.payment_methods_config,
      payment_qr_url: details.qr_url,
      payment_qr_bank_name: details.qr_bank_name,
      payment_qr_expires_at: details.qr_expires_at,
      payment_bank_accounts: details.bank_accounts,
      accepted_payment_methods: details.accepted_payment_methods,
    }).filter((m) => m.active && !(disallowCash && m.category === "cash"));
  }, [details, deliveryMethod, resolvedDeliveryMethod]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setSubmitError("");
    setShowMethodPicker(false);
    const db = getSupabase()!;
    void Promise.all([
      db.rpc("get_purchase_request_payment_details", {
        p_request_id: requestId,
      }),
      deliveryMethod
        ? Promise.resolve({ data: { delivery_method: deliveryMethod }, error: null })
        : db
            .from("direct_purchase_requests")
            .select("delivery_method")
            .eq("id", requestId)
            .maybeSingle(),
    ])
      .then(([res, reqMeta]) => {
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
        const effectiveDelivery =
          deliveryMethod ||
          (reqMeta.data as { delivery_method?: string | null } | null)
            ?.delivery_method ||
          payload.delivery_method ||
          "";
        setResolvedDeliveryMethod(effectiveDelivery);
        setDetails(payload);
        const disallowCash =
          effectiveDelivery === "carrier" ||
          (Boolean(payload.preferred_payment_method) &&
            payload.preferred_payment_method !== "cash");
        const list = resolveStorePaymentMethods({
          country_code: payload.country_code,
          currency_code: payload.currency_code,
          payment_recipient_name: payload.recipient_name,
          payment_methods_config: payload.payment_methods_config,
          payment_qr_url: payload.qr_url,
          payment_qr_bank_name: payload.qr_bank_name,
          payment_qr_expires_at: payload.qr_expires_at,
          payment_bank_accounts: payload.bank_accounts,
          accepted_payment_methods: payload.accepted_payment_methods,
        }).filter((m) => m.active && !(disallowCash && m.category === "cash"));

        if (list.length > 0) {
          const preferred =
            list.find(
              (m) =>
                payload.preferred_payment_provider &&
                m.provider_code === payload.preferred_payment_provider,
            ) ||
            list.find(
              (m) =>
                payload.preferred_payment_method &&
                m.category === payload.preferred_payment_method,
            ) ||
            list[0];
          setSelectedId(preferred.id);
        } else {
          setSelectedId("fallback");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, requestId, deliveryMethod]);

  const activeMethod = useMemo(
    () => resolvedMethods.find((m) => m.id === selectedId) || null,
    [resolvedMethods, selectedId],
  );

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
    let uploadedProof: UploadedImage | null = null;
    try {
      let proofUrl: string | null = null;
      if (proofFile) {
        let conversationId = details?.conversation_id || null;
        if (!conversationId) {
          const reqRow = await getSupabase()!
            .from("direct_purchase_requests")
            .select("conversation_id")
            .eq("id", requestId)
            .maybeSingle();
          conversationId =
            (reqRow.data as { conversation_id?: string | null } | null)
              ?.conversation_id || null;
        }
        if (!conversationId) {
          throw new Error(
            "No se encontró la conversación asociada para subir el comprobante.",
          );
        }
        uploadedProof = await uploadImage(proofFile, "chat", conversationId);
        proofUrl = uploadedProof.url;
      }
      const def = activeMethod
        ? getPaymentProvider(activeMethod.provider_code)
        : undefined;
      const paymentCategory = activeMethod?.category || "other";
      const { error } = await getSupabase()!.rpc(
        "mark_direct_purchase_request_paid",
        {
          p_request_id: requestId,
          p_payment_method: paymentCategory,
          p_reference: reference.trim() || null,
          p_proof_url: proofUrl,
          p_payment_provider: activeMethod?.provider_code || null,
          p_payment_provider_label:
            def?.shortLabel || activeMethod?.label || null,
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
      if (uploadedProof) {
        await deleteImage(uploadedProof, "chat").catch(() => {});
      }
      setSubmitError(
        err instanceof Error
          ? err.message
          : "No se pudo registrar el aviso de pago.",
      );
    } finally {
      setBusy(false);
    }
  }

  const brandStyle = storeBrandStyle({
    primaryColor:
      details?.brand_primary_color || storePrimaryColor || undefined,
    accentColor: details?.brand_accent_color || storeAccentColor || undefined,
    emphasisColor:
      details?.brand_emphasis_color || storeEmphasisColor || undefined,
  });
  const hasBrand = Object.keys(brandStyle).length > 0;

  const activeDef = activeMethod
    ? getPaymentProvider(activeMethod.provider_code)
    : undefined;
  const activeTrust =
    activeMethod && details
      ? computePaymentMethodTrustScore(activeMethod, {
          recipientName: details.recipient_name,
          recipientVerified: details.recipient_verified,
        })
      : null;

  const activeSafeQrUrl = safePaymentMediaUrl(activeMethod?.qr_url);
  const activeQrExpired = Boolean(
    activeSafeQrUrl &&
      activeMethod?.qr_expires_at &&
      new Date(activeMethod.qr_expires_at).getTime() < Date.now(),
  );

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
                  <strong>{details.recipient_name}</strong>. No pagues si la app
                  o banco muestra otro nombre. Véndame no recibe tu dinero.
                </span>
              </div>
            )}

            {(() => {
              const ActiveIcon = activeMethod
                ? activeDef?.scope === "international"
                  ? Globe
                  : tabIcon(activeMethod.category)
                : Banknote;
              const activeLabel =
                activeDef?.shortLabel ||
                activeMethod?.label ||
                "Coordinar en chat";
              const isCheckoutChoice = Boolean(
                activeMethod &&
                  ((details.preferred_payment_provider &&
                    activeMethod.provider_code ===
                      details.preferred_payment_provider) ||
                    (!details.preferred_payment_provider &&
                      details.preferred_payment_method &&
                      activeMethod.category ===
                        details.preferred_payment_method)),
              );
              return (
                <div className="payment-chosen-method-wrap">
                  <div className="payment-chosen-method-bar">
                    <div className="payment-chosen-method-info">
                      <span className="payment-chosen-method-icon">
                        <ActiveIcon size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <small>
                          {isCheckoutChoice
                            ? "Método elegido en tu compra"
                            : "Método de pago seleccionado"}
                        </small>
                        <strong>{activeLabel}</strong>
                      </div>
                    </div>
                    {resolvedMethods.length > 1 && (
                      <button
                        type="button"
                        className="payment-switch-method-btn"
                        aria-expanded={showMethodPicker}
                        onClick={() => setShowMethodPicker((prev) => !prev)}
                      >
                        {showMethodPicker
                          ? "Ocultar opciones"
                          : "Cambiar método de pago"}
                      </button>
                    )}
                  </div>
                  {showMethodPicker && resolvedMethods.length > 1 && (
                    <div
                      className="payment-modal-tabs"
                      role="tablist"
                      aria-label="Opciones de pago disponibles"
                    >
                      {resolvedMethods.map((m) => {
                        const def = getPaymentProvider(m.provider_code);
                        const Icon = tabIcon(m.category);
                        const isIntl = def?.scope === "international";
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="tab"
                            aria-selected={selectedId === m.id}
                            className={`payment-modal-tab${selectedId === m.id ? " is-active" : ""}`}
                            onClick={() => {
                              setSelectedId(m.id);
                              setShowMethodPicker(false);
                            }}
                          >
                            {isIntl ? (
                              <Globe size={14} aria-hidden="true" />
                            ) : (
                              <Icon size={15} aria-hidden="true" />
                            )}
                            <span>{def?.shortLabel || m.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {activeMethod && activeTrust && (
              <div className="payment-method-detail-card">
                <div className="payment-method-detail-head">
                  <div>
                    <strong>{activeDef?.label || activeMethod.label}</strong>
                    {activeMethod.bank_name && (
                      <small>
                        {activeMethod.bank_name}
                        {activeMethod.account_type
                          ? ` · ${activeMethod.account_type}`
                          : ""}
                        {activeMethod.currency_code
                          ? ` · ${activeMethod.currency_code}`
                          : ""}
                      </small>
                    )}
                    {!activeMethod.bank_name && activeMethod.currency_code && (
                      <small>Moneda: {activeMethod.currency_code}</small>
                    )}
                  </div>
                  <span
                    className={`payment-trust-badge trust-${activeTrust.tier}`}
                    title={activeTrust.reason}
                  >
                    <ShieldCheck size={13} aria-hidden="true" />
                    {activeTrust.badgeLabel}
                  </span>
                </div>

                <p className="field-hint payment-trust-reason">
                  {activeTrust.reason}
                </p>

                {activeMethod.category !== "cash" && (
                  <div className="payment-verifiable-rows">
                    {activeMethod.holder_name && (
                      <div className="payment-verifiable-row">
                        <div>
                          <small>Titular de la cuenta / billetera</small>
                          <strong>{activeMethod.holder_name}</strong>
                        </div>
                        <button
                          type="button"
                          className="payment-copy-btn"
                          onClick={() =>
                            void copyText(
                              `holder-${activeMethod.id}`,
                              activeMethod.holder_name,
                            )
                          }
                        >
                          {copiedKey === `holder-${activeMethod.id}` ? (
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
                    )}

                    {activeMethod.identifier_value && (
                      <div className="payment-verifiable-row">
                        <div>
                          <small>
                            {activeDef?.identifierLabel ||
                              "Número, alias o tag"}
                          </small>
                          <code className="payment-bank-number">
                            {activeMethod.identifier_value}
                          </code>
                        </div>
                        <button
                          type="button"
                          className="payment-copy-btn"
                          onClick={() =>
                            void copyText(
                              `id-${activeMethod.id}`,
                              activeMethod.identifier_value || "",
                            )
                          }
                        >
                          {copiedKey === `id-${activeMethod.id}` ? (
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
                    )}

                    {activeMethod.holder_document_id && (
                      <div className="payment-verifiable-row">
                        <div>
                          <small>
                            {activeDef?.documentIdLabel ||
                              "Documento del titular"}
                          </small>
                          <code className="payment-bank-number">
                            {activeMethod.holder_document_id}
                          </code>
                        </div>
                        <button
                          type="button"
                          className="payment-copy-btn"
                          onClick={() =>
                            void copyText(
                              `doc-${activeMethod.id}`,
                              activeMethod.holder_document_id || "",
                            )
                          }
                        >
                          {copiedKey === `doc-${activeMethod.id}` ? (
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
                    )}
                  </div>
                )}

                {activeSafeQrUrl && !activeQrExpired && (
                  <div className="payment-qr-panel">
                    <div className="payment-qr-frame">
                      <img
                        src={activeSafeQrUrl}
                        alt={`QR de ${activeDef?.shortLabel || activeMethod.label} de ${details.store_name}`}
                      />
                    </div>
                    <a
                      href={activeSafeQrUrl}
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

                {activeQrExpired && (
                  <p className="field-hint">
                    El QR guardado expiró. Usa el número/alias arriba o pide un
                    QR actualizado en el chat.
                  </p>
                )}

                {activeDef?.buyerInstructions && (
                  <p className="field-hint">{activeDef.buyerInstructions}</p>
                )}
                {activeMethod.note && (
                  <p className="field-hint">
                    <strong>Nota de la tienda:</strong> {activeMethod.note}
                  </p>
                )}
              </div>
            )}

            {!activeMethod && (
              <div className="payment-fallback-panel">
                {details.qr_expired && (
                  <p className="field-hint">
                    El QR guardado de esta tienda expiró. Pídele los datos
                    actualizados en el chat o coordina el pago directo.
                  </p>
                )}
                {!details.qr_expired && (
                  <p className="field-hint">
                    Esta tienda aún no cargó sus datos de cobro detallados.
                    Coordina el pago por el chat y confirma aquí cuando esté
                    listo.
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
                  {activeMethod?.category !== "cash" && (
                    <div className="payment-proof-upload-box">
                      <span className="payment-proof-label">
                        Comprobante de pago (recomendado)
                      </span>
                      <p className="field-hint">
                        Sube aquí la captura de tu transferencia, billetera o QR
                        (o envíala en el chat) para que la tienda verifique tu
                        pago más rápido.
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
                      placeholder="Ej. Comprobante #48291 o banco/billetera de origen"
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
