"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { useShop } from "./providers";
import { ProtectedImage } from "./protected-image";
import { Tooltip } from "./tooltip";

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
    [file, setFile] = useState<File | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const composeRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);

  useEffect(() => {
    if (!text && composeRef.current) {
      composeRef.current.style.height = "auto";
    }
  }, [text]);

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

  useEffect(() => {
    if (atBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || (!text.trim() && !file) || !conversation || !user) return;
    setBusy(true);
    setError("");
    let uploaded: UploadedImage | null = null;
    try {
      await requirePro();
      if (file) {
        uploaded = await uploadImage(file, "chat");
      }
      const result = await getSupabase()!
        .from("support_messages")
        .insert({
          conversation_id: conversation,
          sender_id: user.id,
          content: text.trim() || null,
          image_url: uploaded?.url || null,
          read_by_seller: true,
          read_by_support: false,
        });
      if (result.error) throw result.error;
      setText("");
      setFile(null);
      atBottomRef.current = true;
      await load();
    } catch {
      if (uploaded) {
        void deleteImage(uploaded, "chat").catch(() => {});
      }
      setError(
        "No se pudo enviar. Conservamos tu mensaje para reintentarlo.",
      );
    } finally {
      setBusy(false);
    }
  }

  const chatBody = (
    <>
      {error && (
        <div role="alert" className="form-status form-error">
          {error}
          <button
            type="button"
            className="text-link"
            onClick={() => void load()}
          >
            Reintentar
          </button>
        </div>
      )}
      <div
        className="chat-messages"
        ref={scrollerRef}
        aria-label="Mensajes de soporte"
        onScroll={() => {
          const el = scrollerRef.current;
          if (el) {
            atBottomRef.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 100;
          }
        }}
      >
        <div className="chat-system-notice" role="status">
          <span>
            Canal directo con el equipo de Vendame para tu tienda Pro. No
            compartas contraseñas ni códigos de acceso.
          </span>
        </div>
        {loading ? (
          <p role="status" className="field-hint">
            Abriendo soporte…
          </p>
        ) : messages.length ? (
          messages.map((m) => {
            const mine = m.sender_id === user?.id;
            return (
              <div
                key={m.id}
                className={`chat-bubble ${mine ? "mine" : ""}`}
              >
                {!mine && (
                  <small className="chat-support-sender">Equipo Vendame</small>
                )}
                {m.content && <p>{m.content}</p>}
                {m.image_url && (
                  <ProtectedImage url={m.image_url} alt="Adjunto de soporte" />
                )}
                <small>
                  {new Date(m.created_at).toLocaleString("es-419", {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: "numeric",
                    month: "short",
                  })}
                </small>
              </div>
            );
          })
        ) : (
          <p className="field-hint">
            Cuéntanos cómo podemos ayudarte con tu tienda Pro.
          </p>
        )}
        <div ref={bottomRef} />
      </div>
      <form className="chat-compose" onSubmit={send}>
        <label
          className="attachment-label"
          aria-label="Adjuntar fotografía"
        >
          <Paperclip size={20} />
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || !conversation}
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </label>
        <div className="chat-compose-content">
          {file && (
            <span className="field-hint">
              {file.name}
              <button
                type="button"
                className="text-link"
                onClick={() => setFile(null)}
                aria-label="Quitar archivo"
              >
                <X size={13} aria-hidden="true" /> Quitar
              </button>
            </span>
          )}
          <textarea
            ref={composeRef}
            className="chat-compose-input"
            aria-label="Tu mensaje para soporte"
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const el = e.currentTarget;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!busy && conversation && (text.trim() || file)) {
                  e.currentTarget.form?.requestSubmit();
                }
              }
            }}
            placeholder="Escribe tu mensaje para soporte…"
            maxLength={2000}
            disabled={busy || !conversation}
          />
        </div>
        <Tooltip label="Enviar mensaje">
          <button
            disabled={busy || !conversation || (!text.trim() && !file)}
            className="button primary"
            aria-label="Enviar mensaje"
          >
            <Send size={18} />
          </button>
        </Tooltip>
      </form>
    </>
  );

  if (embedded) return chatBody;

  return (
    <section className="content-card pro-support-standalone">
      <div className="pro-support-standalone-head">
        <h2>Soporte prioritario</h2>
        <p>Conversa con el equipo de Vendame desde tu tienda Pro.</p>
      </div>
      <div className="chat-pane pro-support-standalone-pane">{chatBody}</div>
    </section>
  );
}
