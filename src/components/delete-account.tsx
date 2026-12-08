"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import {
  accountDeletionReasons,
  fetchAccountDeletion,
  processAccountDeletion,
  requestAccountDeletion,
  requestAccountDeletionReview,
  type AccountDeletionReason,
  type AccountDeletionState,
} from "@/lib/account-deletion";

const pendingLabels: Record<string, string> = {
  pending_orders: "Pedidos",
  pending_requests: "Solicitudes de compra",
  open_disputes: "Reclamos",
  pending_refunds: "Devoluciones",
  pending_reports: "Denuncias",
  pending_balances: "Saldos pendientes",
};

export function DeleteAccount() {
  const { user, ready } = useShop();
  const userId = user?.id;
  const [state, setState] = useState<AccountDeletionState | null>(null);
  const [reference, setReference] = useState("");
  const [reason, setReason] =
    useState<AccountDeletionReason>("prefer_not_to_say");
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const operation = useRef(false);
  const completed = state?.status === "completed";

  const acceptState = useCallback(async (next: AccountDeletionState) => {
    setState(next);
    setReference(next.id);
    if (next.status === "completed") {
      try {
        // The processor may already have removed the Auth identity.
        await getSupabase()?.auth.signOut({ scope: "local" });
      } catch {
        // Keep the confirmed result visible even if the session was revoked.
      }
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    setError("");
    setState(null);
    setReference("");
    setConfirmed(false);
    void fetchAccountDeletion()
      .then(async (next) => {
        if (!cancelled && next) await acceptState(next);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          setError(
            "No se pudo consultar el estado. Vuelve a cargar la página antes de enviar una solicitud.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, acceptState]);

  async function run(action: "submit" | "retry" | "review") {
    if (!userId || operation.current || loading || loadFailed || completed)
      return;
    if (action === "submit" && (!confirmed || reference)) return;
    if (action !== "submit" && !reference) return;
    operation.current = true;
    setBusy(true);
    setError("");
    let requestId = reference;
    try {
      if (action === "review") {
        await requestAccountDeletionReview();
        setState((current) =>
          current ? { ...current, manualReviewStatus: "requested" } : current,
        );
        const next = await fetchAccountDeletion();
        if (!next) throw new Error("Estado no disponible.");
        await acceptState(next);
      } else {
        if (action === "submit") {
          requestId = await requestAccountDeletion(reason);
          setReference(requestId);
          setState({
            id: requestId,
            status: "pending",
            checks: {},
            manualReviewStatus: "none",
          });
        }
        await acceptState(await processAccountDeletion(requestId));
      }
    } catch {
      setError(
        action === "review"
          ? "No se pudo actualizar la revisión manual. Vuelve a consultar el estado antes de intentarlo otra vez."
          : requestId
            ? "La solicitud está guardada. No se pudo completar el proceso ahora; se reintentará automáticamente. Puedes volver a comprobar."
            : "No se pudo registrar la solicitud. Intenta nuevamente o escribe a contact@vendame.app.",
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="container page-shell">
      <div className="account-dashboard">
        <div className="page-heading">
          <h1>Eliminar cuenta</h1>
          <p>Gestiona la eliminación de tu cuenta y datos de Vendame.</p>
        </div>
        <section className="content-card form-stack account-danger">
          <h2>Antes de continuar</h2>
          <p>
            Primero se comprueban pedidos, solicitudes de compra, reclamos,
            devoluciones, saldos y denuncias pendientes, tanto si compras como
            si vendes. La eliminación no cancela obligaciones pendientes.
          </p>
          <p>
            Se elimina tu acceso y se borran tus datos personales y documentos
            de identidad. El historial de movimientos queda como “Usuario
            Desconocido”. Los archivos de chats y comprobantes se programan para
            eliminación siete días después. Guarda antes lo que necesites.
          </p>
          <Link href="/legal/eliminar-cuenta" className="text-link">
            Consultar el proceso y los datos afectados
          </Link>
          {completed ? (
            <div className="form-status" role="status">
              <p>
                Tu cuenta fue eliminada. Los archivos de chats y comprobantes se
                eliminarán a los siete días.
              </p>
              <p>Referencia: {reference}</p>
              <Link href="/" className="text-link">
                Volver al inicio
              </Link>
            </div>
          ) : !ready ? (
            <p className="loading">Cargando tu cuenta…</p>
          ) : !user ? (
            <Link
              href="/cuenta?next=/cuenta/eliminar"
              className="button primary"
            >
              Ingresar para gestionar la eliminación
            </Link>
          ) : loading ? (
            <p className="loading">Consultando tu solicitud…</p>
          ) : loadFailed ? (
            <button
              className="button outlined"
              onClick={() => window.location.reload()}
            >
              Volver a cargar el estado
            </button>
          ) : reference ? (
            <div className="form-stack">
              <div className="form-status" role="status">
                <p>
                  Solicitud registrada. Tu cuenta todavía no ha sido eliminada.
                </p>
                <p>Referencia: {reference}</p>
              </div>
              {state?.status === "processing" && (
                <p>
                  La eliminación está en proceso. Vuelve a comprobar para
                  consultar el resultado.
                </p>
              )}
              {Object.values(state?.checks || {}).some(
                (count) => count > 0,
              ) && (
                <div>
                  <h3>Asuntos pendientes detectados</h3>
                  <ul>
                    {Object.entries(state!.checks)
                      .filter(([, count]) => count > 0)
                      .map(([key, count]) => (
                        <li key={key}>
                          {pendingLabels[key] || "Otros pendientes"}: {count}
                        </li>
                      ))}
                  </ul>
                  <p>
                    Resuelve estos asuntos o solicita una revisión manual si
                    consideras que son incorrectos.
                  </p>
                </div>
              )}
              {state?.manualReviewStatus === "requested" && (
                <p role="status">
                  Revisión manual solicitada. El equipo revisará los pendientes
                  detectados.
                </p>
              )}
              {state?.manualReviewResponse && (
                <p>{state.manualReviewResponse}</p>
              )}
              <button
                className="button outlined"
                disabled={busy}
                onClick={() => void run("retry")}
              >
                {busy ? "Consultando…" : "Volver a comprobar"}
              </button>
              {state?.status === "pending" && (
                <button
                  className="text-link"
                  disabled={busy || state.manualReviewStatus === "requested"}
                  onClick={() => void run("review")}
                >
                  Solicitar revisión manual
                </button>
              )}
            </div>
          ) : (
            <form
              className="form-stack"
              onSubmit={(event) => {
                event.preventDefault();
                void run("submit");
              }}
            >
              <label>
                ¿Por qué quieres eliminar tu cuenta?
                <select
                  value={reason}
                  disabled={busy}
                  onChange={(event) =>
                    setReason(event.target.value as AccountDeletionReason)
                  }
                >
                  {Object.entries(accountDeletionReasons).map(
                    ([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  required
                />{" "}
                Quiero eliminar mi cuenta y los datos asociados.
              </label>
              <button className="button outlined" disabled={!confirmed || busy}>
                {busy ? "Registrando…" : "Solicitar eliminación"}
              </button>
              <Link href="/cuenta" className="text-link">
                Volver a mi cuenta
              </Link>
            </form>
          )}
          {error && (
            <p className="form-status form-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
