"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert, ExternalLink, LogOut } from "lucide-react";
import { Dialog } from "./dialog";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import {
  fetchMyLegalStatus,
  recordLegalConsent,
  type LegalDocumentSlug,
  type LegalStatus,
} from "@/lib/legal-consent";

export function LegalUpdateModal() {
  const { user, ready, hasStore, notice } = useShop();
  const pathname = usePathname();
  const [status, setStatus] = useState<LegalStatus | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isLegalRoute = pathname === "/legal" || pathname.startsWith("/legal/");

  useEffect(() => {
    if (!ready || !user?.id) {
      setStatus(null);
      setAccepted(false);
      setError("");
      return;
    }
    if (isLegalRoute) return;

    let cancelled = false;
    void fetchMyLegalStatus().then((res) => {
      if (cancelled) return;
      if (res?.requires_acceptance && res.pending_documents.length > 0) {
        setStatus(res);
        setAccepted(false);
        setError("");
      } else {
        setStatus(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [ready, user?.id, hasStore, isLegalRoute]);

  const open =
    Boolean(user) &&
    !isLegalRoute &&
    Boolean(status?.requires_acceptance) &&
    Boolean(status?.pending_documents.length);

  if (!open || !status) return null;

  const pendingSlugs = status.pending_documents.map(
    (doc) => doc.slug,
  ) as LegalDocumentSlug[];

  async function handleAccept(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted || busy || !status) return;
    setBusy(true);
    setError("");
    const result = await recordLegalConsent({
      consentType: "terms_update",
      documents: pendingSlugs,
      legalVersion: status.latest_version || undefined,
      channel: "web",
      metadata: { source: "legal_update_modal" },
    });
    setBusy(false);
    if (!result.ok) {
      setError(
        result.error ||
          "No pudimos guardar tu aceptación. Intenta nuevamente en unos segundos.",
      );
      return;
    }
    setStatus(null);
    notice("Gracias por aceptar las condiciones actualizadas de Vendame.");
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      await getSupabase()?.auth.signOut();
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {}}
      dismissible={false}
      busy={busy}
      title={`Actualizamos nuestros términos (${status.latest_label || "Nueva versión"})`}
      style={{ maxWidth: 540 }}
    >
      <form className="form-stack" onSubmit={handleAccept} style={{ marginTop: 0 }}>
        <div
          style={{
            display: "flex",
            gap: 12,
            alignItems: "flex-start",
            padding: "12px 14px",
            borderRadius: 12,
            background: "rgba(94, 23, 235, 0.06)",
          }}
        >
          <ShieldAlert
            size={20}
            aria-hidden="true"
            style={{ flexShrink: 0, marginTop: 2, color: "var(--primary, #5E17EB)" }}
          />
          <p style={{ margin: 0, fontSize: "0.94rem", lineHeight: 1.5 }}>
            Para seguir usando tu cuenta de Vendame, revisa y acepta los
            documentos actualizados
            {status.latest_version ? ` (versión ${status.latest_version})` : ""}.
            {status.summary ? ` ${status.summary}` : ""}
          </p>
        </div>

        <ul
          style={{
            listStyle: "none",
            padding: 0,
            margin: 0,
            display: "grid",
            gap: 8,
          }}
        >
          {status.pending_documents.map((doc) => (
            <li
              key={doc.slug}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                border: "1px solid var(--border, #e5e7eb)",
                borderRadius: 10,
              }}
            >
              <div>
                <strong style={{ display: "block", fontSize: "0.94rem" }}>
                  {doc.title}
                </strong>
                <small className="field-hint" style={{ display: "block" }}>
                  {doc.version_label} · {doc.version_code}
                </small>
              </div>
              <Link
                href={`/legal/${doc.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-link"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  whiteSpace: "nowrap",
                  fontSize: "0.88rem",
                }}
              >
                Leer
                <ExternalLink size={14} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>

        <label className="check-label">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            disabled={busy}
            required
          />
          <span>
            He leído y acepto los documentos legales actualizados de Vendame y
            confirmo que soy mayor de 18 años.
          </span>
        </label>

        {error && (
          <p className="form-status form-error" role="alert">
            {error}
          </p>
        )}

        <div
          className="action-row"
          style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}
        >
          <button
            type="button"
            className="button outlined"
            disabled={busy}
            onClick={() => void handleSignOut()}
          >
            <LogOut size={15} aria-hidden="true" />
            Cerrar sesión
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={busy || !accepted}
          >
            {busy ? "Guardando aceptación…" : "Aceptar y continuar"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
