"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  BadgeCheck,
  Briefcase,
  Building2,
  Clock,
  FileUp,
  Info,
  Store,
  UserCheck,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { countryDocumentLabels } from "@/lib/registration";
import { Dialog } from "./dialog";
import { useShop } from "./providers";

type SellerType = "casual" | "entrepreneur" | "store";

type StatusChangeRequest = {
  id: string;
  current_seller_type: SellerType;
  requested_seller_type: SellerType;
  requested_store_name: string | null;
  requested_payment_recipient_name: string | null;
  status: "pending" | "approved" | "rejected";
  review_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
};

const TYPE_META: Record<
  SellerType,
  {
    label: string;
    short: string;
    summary: string;
    identityRule: string;
    Icon: typeof Store;
  }
> = {
  casual: {
    label: "Vendedor casual",
    short: "Persona natural (documento de identidad)",
    summary:
      "Ideal para ventas ocasionales o artículos personales con documento de identidad verificado.",
    identityRule:
      "Tu tienda se muestra públicamente con tu nombre legal verificado.",
    Icon: UserCheck,
  },
  entrepreneur: {
    label: "Emprendedor",
    short: "Negocio personal (documento de identidad)",
    summary:
      "Pensado para emprendimientos en crecimiento verificados con tu documento de identidad.",
    identityRule:
      "En Plan Gratis se muestra tu nombre legal verificado. Con Véndame Pro puedes usar nombre comercial y tu nombre verificado aparece debajo como respaldo.",
    Icon: Briefcase,
  },
  store: {
    label: "Tienda registrada (empresa)",
    short: "Empresa o negocio formal (identidad + registro fiscal)",
    summary:
      "Negocio formal con registro fiscal y razón social verificados ante Véndame.",
    identityRule:
      "Puedes usar tu razón social como nombre de tienda, o elegir un nombre comercial mostrando tu razón social verificada debajo.",
    Icon: Building2,
  },
};

function normalizeSellerType(raw?: string | null): SellerType {
  if (raw === "store" || raw === "casual" || raw === "entrepreneur") return raw;
  return "entrepreneur";
}

function translateRpcError(raw: string, taxShort = "registro fiscal"): string {
  const lower = raw.toLowerCase();
  if (lower.includes("ya está registrado en otra tienda"))
    return `${raw} También puedes escribirnos a contact@vendame.app.`;
  if (lower.includes("identity_verifications_unique_nit_idx"))
    return `Este ${taxShort} ya está registrado en otra tienda. Si necesitas ayuda o recuperar tu acceso, contáctanos por Soporte o escribe a contact@vendame.app.`;
  if (lower.includes("already pending"))
    return "Ya tienes una solicitud de cambio en revisión.";
  if (lower.includes("already active"))
    return "Ese tipo de cuenta ya está activo en tu tienda.";
  if (lower.includes("contact support"))
    return "Para cambiar una tienda registrada como empresa a vendedor personal, escríbenos desde Soporte.";
  if (lower.includes("owner name"))
    return "Indica el nombre completo del titular (entre 3 y 120 caracteres).";
  if (lower.includes("payment recipient"))
    return `Indica la razón social exactamente como figura en tu ${taxShort}.`;
  if (lower.includes("store name"))
    return "El nombre de la tienda debe tener entre 3 y 80 caracteres.";
  if (lower.includes("invalid nit"))
    return `Ingresa un número de ${taxShort} válido.`;
  if (lower.includes("valid nit document"))
    return `Adjunta una fotografía o certificado legible de tu ${taxShort}.`;
  return raw || "No se pudo enviar la solicitud. Intenta nuevamente.";
}

export function SellerTypeManager({
  store,
  isPro,
  onUpdated,
}: {
  store: {
    id: string;
    name: string;
    country_code?: string;
    seller_type?: string;
    uses_nit?: boolean;
    payment_recipient_name?: string;
    payment_recipient_verified?: boolean;
    public_display_name?: string;
    legal_byline?: string;
  };
  isPro: boolean;
  onUpdated: () => Promise<void> | void;
}) {
  const docLabels = countryDocumentLabels(store.country_code);
  const { user, notice } = useShop();
  const currentType = normalizeSellerType(store.seller_type);
  const meta = TYPE_META[currentType];
  const CurrentIcon = meta.Icon;

  const [latestRequest, setLatestRequest] =
    useState<StatusChangeRequest | null>(null);
  const [loadingReq, setLoadingReq] = useState(true);
  const [modalTarget, setModalTarget] = useState<SellerType | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  // Form fields for modal
  const [ownerName, setOwnerName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [useLegalAsStoreName, setUseLegalAsStoreName] = useState(false);
  const [storeName, setStoreName] = useState(store.name || "");
  const [nitNumber, setNitNumber] = useState("");
  const [nitFile, setNitFile] = useState<File | null>(null);

  const loadLatestRequest = useCallback(async () => {
    const db = getSupabase();
    if (!db || !user) return;
    setLoadingReq(true);
    try {
      const { data } = await db
        .from("seller_status_change_requests")
        .select(
          "id,current_seller_type,requested_seller_type,requested_store_name,requested_payment_recipient_name,status,review_notes,created_at,reviewed_at",
        )
        .eq("store_id", store.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      setLatestRequest((data as StatusChangeRequest | null) || null);
    } finally {
      setLoadingReq(false);
    }
  }, [store.id, user]);

  useEffect(() => {
    void loadLatestRequest();
  }, [loadLatestRequest]);

  function openChangeModal(target: SellerType) {
    setFormError("");
    const fallbackOwner =
      String(user?.user_metadata?.full_name || "").trim() ||
      store.legal_byline ||
      store.payment_recipient_name ||
      "";
    setOwnerName(fallbackOwner);
    setLegalName(store.payment_recipient_name || "");
    setStoreName(store.name || "");
    setUseLegalAsStoreName(false);
    setNitNumber("");
    setNitFile(null);
    setModalTarget(target);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!modalTarget || busy) return;
    setFormError("");

    const cleanOwner = ownerName.trim();
    if (cleanOwner.length < 3) {
      setFormError("Escribe el nombre completo del titular (mín. 3 letras).");
      return;
    }

    const isUpgradeToStore = modalTarget === "store";
    const cleanLegal = legalName.trim();
    const cleanStore = (useLegalAsStoreName ? cleanLegal : storeName).trim();
    const cleanNit = nitNumber.trim();

    if (isUpgradeToStore) {
      if (cleanLegal.length < 3) {
        setFormError(
          `Escribe la razón social exactamente como figura en tu ${docLabels.taxShort}.`,
        );
        return;
      }
      if (cleanStore.length < 3) {
        setFormError("El nombre de la tienda debe tener al menos 3 caracteres.");
        return;
      }
      if (cleanNit.replace(/[^0-9A-Za-z]/g, "").length < 5) {
        setFormError(`Ingresa un número de ${docLabels.taxShort} válido.`);
        return;
      }
      if (!nitFile) {
        setFormError(
          `Adjunta una fotografía o certificado legible de tu ${docLabels.taxShort}.`,
        );
        return;
      }
    }

    setBusy(true);
    let uploaded: UploadedImage | null = null;
    try {
      if (isUpgradeToStore && nitFile) {
        uploaded = await uploadImage(nitFile, "identity");
      }
      const { data, error } = await getSupabase()!.rpc(
        "request_seller_status_change",
        {
          p_requested_seller_type: modalTarget,
          p_owner_name: cleanOwner,
          p_payment_recipient_name: isUpgradeToStore ? cleanLegal : null,
          p_store_name: isUpgradeToStore ? cleanStore : null,
          p_document_number: isUpgradeToStore ? cleanNit : null,
          p_document_path: uploaded ? uploaded.path : null,
        },
      );
      if (error) throw error;

      const applied = Boolean(
        data && typeof data === "object" && "applied" in data && (data as { applied?: boolean }).applied,
      );
      notice(
        applied
          ? `Tu modalidad cambió a ${TYPE_META[modalTarget].label}.`
          : `Solicitud enviada. Revisaremos tu ${docLabels.taxShort} y te avisaremos cuando quede aprobada.`,
        "success",
      );
      setModalTarget(null);
      await Promise.all([loadLatestRequest(), Promise.resolve(onUpdated())]);
    } catch (err) {
      if (uploaded) {
        await deleteImage(uploaded, "identity").catch(() => {});
      }
      const raw =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message?: unknown }).message || "")
            : "";
      setFormError(translateRpcError(raw, docLabels.taxShort));
    } finally {
      setBusy(false);
    }
  }

  const hasPending = latestRequest?.status === "pending";
  const verifiedEntity =
    currentType === "store"
      ? store.payment_recipient_name || store.legal_byline || store.public_display_name
      : store.legal_byline || store.payment_recipient_name || store.public_display_name;

  return (
    <section
      className="content-card seller-type-card"
      aria-label="Modalidad y entidad verificada de la tienda"
    >
      <div className="seller-type-head">
        <div className="seller-type-title">
          <span className="seller-type-icon" aria-hidden="true">
            <CurrentIcon size={20} />
          </span>
          <div>
            <span className="eyebrow muted">MODALIDAD DE VENDEDOR</span>
            <div className="seller-type-name-row">
              <h2>{meta.label}</h2>
              <span className={`seller-type-badge is-${currentType}`}>
                {meta.short}
              </span>
            </div>
          </div>
        </div>
      </div>

      <p className="seller-type-summary">{meta.summary}</p>

      <div className="seller-type-entity-box">
        <div>
          <small>
            {currentType === "store"
              ? "Razón social verificada"
              : "Titular verificado"}
          </small>
          <strong>
            <BadgeCheck size={15} aria-hidden="true" />
            {verifiedEntity || "Verificado por identidad"}
          </strong>
        </div>
        <div>
          <small>Cómo te ven los compradores</small>
          <span className="seller-type-preview-name">
            <b>{store.public_display_name || store.name}</b>
            {store.legal_byline && (
              <em className="seller-type-preview-byline">
                {store.legal_byline}
              </em>
            )}
          </span>
        </div>
      </div>

      <p className="field-hint seller-type-rule">
        <Info size={14} aria-hidden="true" />
        <span>
          {meta.identityRule}
          {currentType === "entrepreneur" && !isPro && (
            <>
              {" "}
              <Link href="/mi-tienda/suscripcion" className="text-link">
                Conoce Véndame Pro
              </Link>
              .
            </>
          )}
        </span>
      </p>

      {!loadingReq && hasPending && latestRequest && (
        <div className="seller-type-notice is-pending" role="status">
          <Clock size={16} aria-hidden="true" />
          <div>
            <strong>
              Solicitud en revisión para pasar a{" "}
              {TYPE_META[latestRequest.requested_seller_type]?.label ||
                latestRequest.requested_seller_type}
            </strong>
            <small>
              Enviada el{" "}
              {new Date(latestRequest.created_at).toLocaleDateString("es-419", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              {latestRequest.requested_payment_recipient_name
                ? ` · Razón social: ${latestRequest.requested_payment_recipient_name}`
                : ""}
            </small>
          </div>
        </div>
      )}

      {!loadingReq &&
        latestRequest?.status === "rejected" &&
        latestRequest.review_notes && (
          <div className="seller-type-notice is-rejected" role="status">
            <Info size={16} aria-hidden="true" />
            <div>
              <strong>Última solicitud rechazada</strong>
              <small>{latestRequest.review_notes}</small>
            </div>
          </div>
        )}

      <div className="seller-type-actions">
        {currentType === "casual" && (
          <>
            <button
              type="button"
              className="button outlined"
              disabled={hasPending}
              onClick={() => openChangeModal("entrepreneur")}
            >
              <ArrowRightLeft size={15} aria-hidden="true" />
              Cambiar a Emprendedor
            </button>
            <button
              type="button"
              className="button primary"
              disabled={hasPending}
              onClick={() => openChangeModal("store")}
            >
              <Building2 size={15} aria-hidden="true" />
              Pasar a Tienda registrada ({docLabels.taxShort})
            </button>
          </>
        )}
        {currentType === "entrepreneur" && (
          <>
            <button
              type="button"
              className="button primary"
              disabled={hasPending}
              onClick={() => openChangeModal("store")}
            >
              <Building2 size={15} aria-hidden="true" />
              Pasar a Tienda registrada ({docLabels.taxShort})
            </button>
            <button
              type="button"
              className="button outlined"
              disabled={hasPending}
              onClick={() => openChangeModal("casual")}
            >
              <ArrowRightLeft size={15} aria-hidden="true" />
              Cambiar a Vendedor casual
            </button>
          </>
        )}
        {currentType === "store" && (
          <p className="field-hint" style={{ margin: 0 }}>
            Tu cuenta ya está registrada como empresa formal ({docLabels.taxShort}
            ). Si necesitas cambiar la razón social o volver a vendedor personal,
            escríbenos desde{" "}
            <Link href="/mi-tienda/soporte" className="text-link">
              Soporte
            </Link>
            .
          </p>
        )}
      </div>

      <Dialog
        open={modalTarget !== null}
        onClose={() => !busy && setModalTarget(null)}
        busy={busy}
        title={
          modalTarget === "store"
            ? `Pasar a Tienda registrada (${docLabels.taxShort})`
            : modalTarget
              ? `Cambiar a ${TYPE_META[modalTarget].label}`
              : ""
        }
      >
        {modalTarget && (
          <form className="form-stack" onSubmit={handleSubmit}>
            <p className="field-hint" style={{ marginTop: 0 }}>
              {modalTarget === "store"
                ? `Verificaremos tu ${docLabels.taxShort} y razón social. Una vez aprobado, podrás usar tu razón social como nombre de tienda o elegir un nombre comercial con tu razón social verificada debajo.`
                : "Este cambio entre Vendedor casual y Emprendedor se aplica al instante."}
            </p>

            <label>
              Nombre completo del titular / representante legal
              <input
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                minLength={3}
                maxLength={120}
                required
                disabled={busy}
              />
            </label>

            {modalTarget === "store" && (
              <>
                <label>
                  Razón social (como figura en tu {docLabels.taxShort})
                  <input
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Ej. Nómada Comercial S.A."
                    minLength={3}
                    maxLength={160}
                    required
                    disabled={busy}
                  />
                </label>

                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={useLegalAsStoreName}
                    disabled={busy}
                    onChange={(e) => setUseLegalAsStoreName(e.target.checked)}
                  />
                  Usar la razón social como nombre de mi tienda
                </label>

                {!useLegalAsStoreName && (
                  <label>
                    Nombre comercial de la tienda
                    <input
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="Ej. Nómada Studio"
                      minLength={3}
                      maxLength={80}
                      required
                      disabled={busy}
                    />
                    <span className="field-inline-note">
                      Si es distinto a la razón social, tu razón social
                      verificada aparecerá debajo del nombre para dar confianza
                      al comprador.
                    </span>
                  </label>
                )}

                <label>
                  Número de {docLabels.taxLabel}
                  <input
                    value={nitNumber}
                    onChange={(e) => setNitNumber(e.target.value)}
                    placeholder={docLabels.taxPlaceholder}
                    minLength={5}
                    maxLength={40}
                    required
                    disabled={busy}
                  />
                </label>

                <label>
                  Certificado o fotografía de tu {docLabels.taxShort} (JPG, PNG o WebP)
                  <div className="seller-type-file-box">
                    <FileUp size={16} aria-hidden="true" />
                    <span>
                      {nitFile
                        ? nitFile.name
                        : "Seleccionar fotografía o certificado legible"}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy}
                      onChange={(e) => setNitFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </label>
              </>
            )}

            {formError && (
              <p className="form-status form-error" role="alert">
                {formError}
              </p>
            )}

            <div className="action-row" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => setModalTarget(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={busy}
              >
                {busy
                  ? "Enviando…"
                  : modalTarget === "store"
                    ? "Enviar solicitud"
                    : "Confirmar cambio"}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </section>
  );
}
