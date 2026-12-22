"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  MessageSquareReply,
  Package,
  Pencil,
  Send,
  Star,
  Store,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { useSellerWorkspace } from "./seller-workspace";
import { useShop } from "./providers";

type UnifiedReview = {
  id: string;
  kind: "store" | "product";
  rating: number;
  comment: string;
  createdAt: string;
  sellerReply: string;
  sellerRepliedAt: string | null;
  reviewerFirstName: string;
  reviewerAvatarUrl?: string;
  productId?: string;
  productTitle?: string;
  productImage?: string;
};

type KindFilter = "all" | "store" | "product" | "unanswered";
type StarFilter = "all" | "5" | "4" | "low";

export function SellerReviews() {
  const { store, loading: wsLoading } = useSellerWorkspace();
  const { notice } = useShop();
  const [reviews, setReviews] = useState<UnifiedReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [starFilter, setStarFilter] = useState<StarFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getSupabase();
    if (!db || !store?.id) {
      setReviews([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await db.rpc("get_my_store_reviews");
      if (Array.isArray(data)) {
        setReviews(
          data.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            kind: r.kind === "product" ? "product" : "store",
            rating: Number(r.rating || 0),
            comment: String(r.comment || "").trim(),
            createdAt: String(r.created_at || ""),
            sellerReply: r.seller_reply ? String(r.seller_reply).trim() : "",
            sellerRepliedAt: r.seller_replied_at
              ? String(r.seller_replied_at)
              : null,
            reviewerFirstName:
              String(r.reviewer_first_name || "").trim() || "Comprador",
            reviewerAvatarUrl: r.reviewer_avatar_url
              ? String(r.reviewer_avatar_url).trim()
              : undefined,
            productId: r.product_id ? String(r.product_id) : undefined,
            productTitle: r.product_title
              ? String(r.product_title)
              : undefined,
            productImage: r.product_image
              ? String(r.product_image)
              : undefined,
          })),
        );
      } else {
        setReviews([]);
      }
    } finally {
      setLoading(false);
    }
  }, [store?.id]);

  useEffect(() => {
    if (!wsLoading) void load();
  }, [wsLoading, load]);

  const stats = useMemo(() => {
    const storeList = reviews.filter((r) => r.kind === "store");
    const productList = reviews.filter((r) => r.kind === "product");
    const unanswered = reviews.filter((r) => !r.sellerReply).length;
    const avg = (list: UnifiedReview[]) =>
      list.length
        ? list.reduce((sum, r) => sum + r.rating, 0) / list.length
        : 0;
    return {
      all: reviews.length,
      storeCount: storeList.length,
      storeAvg: avg(storeList),
      productCount: productList.length,
      productAvg: avg(productList),
      unanswered,
    };
  }, [reviews]);

  const filtered = useMemo(() => {
    return reviews.filter((r) => {
      if (kindFilter === "store" && r.kind !== "store") return false;
      if (kindFilter === "product" && r.kind !== "product") return false;
      if (kindFilter === "unanswered" && r.sellerReply) return false;
      if (starFilter === "5" && r.rating !== 5) return false;
      if (starFilter === "4" && r.rating !== 4) return false;
      if (starFilter === "low" && r.rating > 3) return false;
      return true;
    });
  }, [reviews, kindFilter, starFilter]);

  async function submitReply(rev: UnifiedReview) {
    const key = `${rev.kind}:${rev.id}`;
    const text = (drafts[key] ?? rev.sellerReply ?? "").trim();
    if (text.length < 2) {
      notice("Escribe una respuesta de al menos 2 caracteres.", "error");
      return;
    }
    if (text.length > 600) {
      notice("La respuesta puede tener hasta 600 caracteres.", "error");
      return;
    }
    setSavingId(key);
    try {
      const { data, error } = await getSupabase()!.rpc("reply_to_review", {
        p_kind: rev.kind,
        p_review_id: rev.id,
        p_reply: text,
      });
      if (error) throw error;
      const repliedAt =
        data && typeof data === "object" && "seller_replied_at" in data
          ? String((data as { seller_replied_at?: string }).seller_replied_at || "")
          : new Date().toISOString();
      setReviews((cur) =>
        cur.map((item) =>
          item.id === rev.id && item.kind === rev.kind
            ? { ...item, sellerReply: text, sellerRepliedAt: repliedAt }
            : item,
        ),
      );
      setEditingId(null);
      notice("Respuesta publicada.", "success");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message?: unknown }).message || "")
            : "";
      notice(msg || "No se pudo guardar tu respuesta.", "error");
    } finally {
      setSavingId(null);
    }
  }

  if (wsLoading || !store) {
    return <p role="status">Cargando calificaciones…</p>;
  }

  return (
    <div className="seller-reviews-page">
      <header className="seller-section-heading">
        <div>
          <span className="eyebrow muted">REPUTACIÓN Y RESPUESTAS</span>
          <h1>Calificaciones y comentarios</h1>
          <p>
            Revisa lo que opinan tus compradores sobre tu tienda y tus productos
            y respóndeles públicamente.
          </p>
        </div>
      </header>

      <div className="seller-reviews-kpis">
        <button
          type="button"
          className={`seller-reviews-kpi${kindFilter === "store" ? " is-active" : ""}`}
          onClick={() => setKindFilter("store")}
        >
          <span className="seller-reviews-kpi-icon">
            <Store size={18} aria-hidden="true" />
          </span>
          <div>
            <small>Calificación de tienda</small>
            <strong>
              {stats.storeCount > 0 ? `${stats.storeAvg.toFixed(1)} ★` : "—"}
            </strong>
            <span>
              {stats.storeCount}{" "}
              {stats.storeCount === 1 ? "opinión" : "opiniones"}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`seller-reviews-kpi${kindFilter === "product" ? " is-active" : ""}`}
          onClick={() => setKindFilter("product")}
        >
          <span className="seller-reviews-kpi-icon">
            <Package size={18} aria-hidden="true" />
          </span>
          <div>
            <small>Calificación de productos</small>
            <strong>
              {stats.productCount > 0
                ? `${stats.productAvg.toFixed(1)} ★`
                : "—"}
            </strong>
            <span>
              {stats.productCount}{" "}
              {stats.productCount === 1 ? "opinión" : "opiniones"}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`seller-reviews-kpi${kindFilter === "unanswered" ? " is-active" : ""}${stats.unanswered > 0 ? " has-pending" : ""}`}
          onClick={() => setKindFilter("unanswered")}
        >
          <span className="seller-reviews-kpi-icon">
            <MessageSquareReply size={18} aria-hidden="true" />
          </span>
          <div>
            <small>Sin responder</small>
            <strong>{stats.unanswered}</strong>
            <span>
              {stats.unanswered === 0
                ? "Todo al día"
                : "Pendientes de respuesta"}
            </span>
          </div>
        </button>
      </div>

      <div className="orders-toolbar">
        <div
          className="orders-filter-tabs"
          role="tablist"
          aria-label="Filtrar calificaciones por tipo"
        >
          {(
            [
              ["all", "Todas", stats.all],
              ["store", "Tienda", stats.storeCount],
              ["product", "Productos", stats.productCount],
              ["unanswered", "Sin responder", stats.unanswered],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={kindFilter === key}
              className={`orders-filter-tab${kindFilter === key ? " is-active" : ""}${key === "unanswered" && count > 0 ? " has-alert" : ""}`}
              onClick={() => setKindFilter(key)}
            >
              <span>{label}</span>
              <b>{count}</b>
            </button>
          ))}
        </div>

        <select
          className="seller-reviews-star-select"
          aria-label="Filtrar por estrellas"
          value={starFilter}
          onChange={(e) => setStarFilter(e.target.value as StarFilter)}
        >
          <option value="all">Todas las estrellas</option>
          <option value="5">Solo 5 estrellas</option>
          <option value="4">Solo 4 estrellas</option>
          <option value="low">3 estrellas o menos</option>
        </select>
      </div>

      {loading ? (
        <p role="status">Cargando opiniones…</p>
      ) : !filtered.length ? (
        <div className="empty-state" data-empty-kind="reviews">
          <Star size={36} aria-hidden="true" />
          <h2>
            {reviews.length === 0
              ? "Todavía no tienes calificaciones"
              : "No hay calificaciones en este filtro"}
          </h2>
          <p>
            {reviews.length === 0
              ? "Cuando tus compradores completen sus pedidos podrán calificar tu tienda y tus productos aquí."
              : "Prueba seleccionando otro filtro o rango de estrellas."}
          </p>
        </div>
      ) : (
        <div className="seller-reviews-list">
          {filtered.map((rev) => {
            const key = `${rev.kind}:${rev.id}`;
            const isEditing = editingId === key || !rev.sellerReply;
            const isSaving = savingId === key;
            const draftVal = drafts[key] ?? rev.sellerReply ?? "";
            return (
              <article className="content-card seller-review-item" key={key}>
                <div className="seller-review-item-head">
                  <div className="seller-review-item-meta">
                    <div className="review-author-chip">
                      <span className="review-author-avatar" aria-hidden="true">
                        {rev.reviewerAvatarUrl ? (
                          <img src={rev.reviewerAvatarUrl} alt="" />
                        ) : (
                          rev.reviewerFirstName.charAt(0).toUpperCase()
                        )}
                      </span>
                      <div className="review-author-meta">
                        <strong>{rev.reviewerFirstName}</strong>
                        <span
                          className="product-review-stars"
                          aria-label={`${rev.rating} de 5 estrellas`}
                        >
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              size={13}
                              fill={s <= rev.rating ? "currentColor" : "none"}
                              aria-hidden="true"
                            />
                          ))}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`seller-review-kind-pill is-${rev.kind}`}
                    >
                      {rev.kind === "store" ? (
                        <>
                          <Store size={12} aria-hidden="true" />
                          Tienda
                        </>
                      ) : (
                        <>
                          <Package size={12} aria-hidden="true" />
                          Producto
                        </>
                      )}
                    </span>
                  </div>
                  {rev.createdAt && (
                    <time className="product-review-date">
                      {new Date(rev.createdAt).toLocaleDateString("es-419", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                  )}
                </div>

                {rev.kind === "product" && rev.productId && (
                  <Link
                    href={`/producto/${rev.productId}`}
                    className="seller-review-product-ref"
                  >
                    {rev.productImage && (
                      <img src={rev.productImage} alt="" />
                    )}
                    <span>{rev.productTitle}</span>
                  </Link>
                )}

                {rev.comment ? (
                  <p className="seller-review-comment">{rev.comment}</p>
                ) : (
                  <p className="seller-review-comment is-empty">
                    El comprador calificó con {rev.rating} de 5 estrellas sin
                    dejar comentario.
                  </p>
                )}

                {rev.sellerReply && !isEditing ? (
                  <div className="review-seller-reply">
                    <div className="review-seller-reply-head">
                      <strong>Tu respuesta</strong>
                      <div className="seller-review-reply-tools">
                        {rev.sellerRepliedAt && (
                          <time>
                            {new Date(rev.sellerRepliedAt).toLocaleDateString(
                              "es-419",
                              {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              },
                            )}
                          </time>
                        )}
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            setDrafts((cur) => ({
                              ...cur,
                              [key]: rev.sellerReply,
                            }));
                            setEditingId(key);
                          }}
                        >
                          <Pencil size={12} aria-hidden="true" />
                          Editar
                        </button>
                      </div>
                    </div>
                    <p>{rev.sellerReply}</p>
                  </div>
                ) : (
                  <div className="seller-reply-composer">
                    <textarea
                      rows={2}
                      maxLength={600}
                      disabled={isSaving}
                      placeholder={
                        rev.kind === "store"
                          ? `Responde públicamente a ${rev.reviewerFirstName}…`
                          : `Responde a ${rev.reviewerFirstName} sobre este producto…`
                      }
                      value={draftVal}
                      onChange={(e) =>
                        setDrafts((cur) => ({ ...cur, [key]: e.target.value }))
                      }
                    />
                    <div className="seller-reply-composer-bar">
                      <small className="seller-reply-counter">
                        {draftVal.trim().length} / 600
                      </small>
                      <div className="seller-review-reply-btns">
                        {rev.sellerReply && (
                          <button
                            type="button"
                            className="button outlined small"
                            disabled={isSaving}
                            onClick={() => setEditingId(null)}
                          >
                            Cancelar
                          </button>
                        )}
                        <button
                          type="button"
                          className="button primary small seller-reply-send"
                          disabled={isSaving || draftVal.trim().length < 2}
                          onClick={() => void submitReply(rev)}
                        >
                          <Send size={13} aria-hidden="true" />
                          {isSaving
                            ? "Publicando…"
                            : rev.sellerReply
                              ? "Guardar"
                              : "Responder"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
