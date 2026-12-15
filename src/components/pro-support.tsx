"use client";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
import { useShop } from "./providers";
import { ProtectedImage } from "./protected-image";
type Message = {
  id: string;
  sender_id: string;
  content?: string;
  image_url?: string;
  created_at: string;
};
export function ProSupport({
  storeId,
  embedded = false,
}: {
  storeId: string;
  embedded?: boolean;
}) {
  const { user } = useShop();
  const [messages, setMessages] = useState<Message[]>([]),
    [conversation, setConversation] = useState("");
  const [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      await requirePro();
      const db = getSupabase()!;
      const thread = await db.rpc("get_or_create_priority_support", {
        p_store_id: storeId,
      });
      if (thread.error || !thread.data) throw new Error();
      setConversation(thread.data);
      const result = await db
        .from("support_messages")
        .select("id,sender_id,content,image_url,created_at")
        .eq("conversation_id", thread.data)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100);
      if (result.error) throw result.error;
      setMessages((result.data || []).reverse());
      const read = await db.rpc("mark_priority_support_read", {
        p_conversation_id: thread.data,
      });
      if (read.error) throw read.error;
      setError("");
    } catch {
      setError(
        "No se pudo actualizar soporte. Comprueba tu conexión y tu suscripción.",
      );
    } finally {
      setLoading(false);
    }
  }, [storeId]);
  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [load]);
  return (
    <section
      className={
        embedded
          ? "pro-support-embedded"
          : "content-card form-stack"
      }
    >
      {!embedded && (
        <>
          <h2>Soporte prioritario</h2>
          <p>
            Conversa con el equipo de Vendame desde tu tienda Pro. No compartas
            contraseñas ni códigos de acceso.
          </p>
        </>
      )}
      {embedded && (
        <p className="pro-support-safety-note">
          Canal directo con el equipo de Vendame para tu tienda Pro. No
          compartas contraseñas ni códigos de acceso.
        </p>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
          <button
            type="button"
            className="text-link"
            onClick={() => void load()}
          >
            Reintentar
          </button>
        </p>
      )}
      {loading ? (
        <p role="status" className={embedded ? "loading" : undefined}>
          Abriendo soporte…
        </p>
      ) : (
        <div
          className={
            embedded
              ? "pro-support-messages pro-support-messages-embedded"
              : "pro-support-messages"
          }
          aria-label="Mensajes de soporte"
        >
          {messages.length ? (
            messages.map((m) => (
              <article
                key={m.id}
                className={`chat-bubble ${m.sender_id === user?.id ? "mine" : ""}`}
              >
                <strong>
                  {m.sender_id === user?.id ? "Tú" : "Equipo Vendame"}
                </strong>
                {m.content && <p>{m.content}</p>}
                {m.image_url && (
                  <ProtectedImage url={m.image_url} alt="Adjunto de soporte" />
                )}
                <small>{new Date(m.created_at).toLocaleString("es")}</small>
              </article>
            ))
          ) : (
            <p className="pro-support-empty">
              Cuéntanos cómo podemos ayudarte.
            </p>
          )}
        </div>
      )}
      <form
        className={embedded ? "pro-support-composer" : "form-stack"}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !text.trim() || !conversation || !user) return;
          setBusy(true);
          try {
            await requirePro();
            const result = await getSupabase()!
              .from("support_messages")
              .insert({
                conversation_id: conversation,
                sender_id: user.id,
                content: text.trim(),
                read_by_seller: true,
                read_by_support: false,
              });
            if (result.error) throw result.error;
            setText("");
            await load();
          } catch {
            setError(
              "No se pudo enviar. Conservamos tu mensaje para reintentarlo.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          <span className={embedded ? "sr-only" : undefined}>
            Mensaje a soporte
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              embedded ? "Escribe tu mensaje para el equipo de Vendame…" : undefined
            }
            rows={embedded ? 2 : undefined}
            required
            maxLength={2000}
            disabled={busy || !conversation}
          />
        </label>
        <button
          className="button primary"
          disabled={busy || !conversation || !text.trim()}
        >
          {busy ? "Enviando…" : "Enviar a soporte"}
        </button>
      </form>
    </section>
  );
}
