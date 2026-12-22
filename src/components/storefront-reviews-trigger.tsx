"use client";
import { useEffect, useState } from "react";
import { ChevronRight, Star } from "lucide-react";
import type { Store } from "@/lib/types";
import { storeBrandStyle } from "@/lib/brand-palette";
import { getSupabase } from "@/lib/supabase";
import { Dialog } from "./dialog";

type StoreReviewRow = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  sellerReply?: string;
  sellerRepliedAt?: string;
  reviewerFirstName: string;
  reviewerAvatarUrl?: string;
};

export function StorefrontReviewsTrigger({ store }: { store: Store }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reviews, setReviews] = useState<StoreReviewRow[]>([]);
  const brandStyle = storeBrandStyle(store);
  const hasBrand = Object.keys(brandStyle).length > 0;

  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    async function load() {
      const db = getSupabase();
      if (!db) return;
      setLoading(true);
      try {
        const { data } = await db.rpc("get_store_reviews_public", {
          p_store_id: store.id,
          p_limit: 50,
        });
        if (!cancelled && Array.isArray(data)) {
          setReviews(
            data.map((r: Record<string, unknown>) => ({
              id: String(r.id),
              rating: Number(r.rating || 0),
              comment: String(r.comment || "").trim(),
              createdAt: String(r.updated_at || r.created_at || ""),
              sellerReply: r.seller_reply
                ? String(r.seller_reply).trim()
                : undefined,
              sellerRepliedAt: r.seller_replied_at
                ? String(r.seller_replied_at)
                : undefined,
              reviewerFirstName:
                String(r.reviewer_first_name || "").trim() || "Comprador",
              reviewerAvatarUrl: r.reviewer_avatar_url
                ? String(r.reviewer_avatar_url).trim()
                : undefined,
            })),
          );
          setLoaded(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, loaded, store.id]);

  const totalCount = loaded ? reviews.length : store.reviews;
  const avgRating =
    loaded && reviews.length > 0
      ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
      : store.rating;

  return (
    <>
      <button
        type="button"
        className="storefront-metric-tile is-clickable"
        onClick={() => setOpen(true)}
        aria-label={`Ver opiniones de ${store.name}`}
      >
        <Star size={17} aria-hidden="true" />
        <strong>
          {store.reviews > 0 ? `${store.rating.toFixed(1)} ★` : "—"}
        </strong>
        <span className="storefront-metric-link">
          {store.reviews > 0
            ? `${store.reviews} ${store.reviews === 1 ? "opinión" : "opiniones"}`
            : "Sin calificaciones"}
          <ChevronRight size={12} aria-hidden="true" />
        </span>
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Opiniones de ${store.name}`}
        className={`store-reviews-dialog${hasBrand ? " branded-store-reviews-dialog" : ""}`}
        style={brandStyle}
      >
        <div className="store-reviews-modal-body">
          <div className="store-reviews-summary">
            <div className="store-reviews-score">
              <strong>{totalCount > 0 ? avgRating.toFixed(1) : "—"}</strong>
              <span className="product-review-stars" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    size={15}
                    fill={s <= Math.round(avgRating) ? "currentColor" : "none"}
                  />
                ))}
              </span>
              <small>
                {totalCount}{" "}
                {totalCount === 1
                  ? "calificación verificada"
                  : "calificaciones verificadas"}
              </small>
            </div>
            {reviews.length > 0 && (
              <div className="store-reviews-bars" aria-hidden="true">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const count = reviews.filter((r) => r.rating === stars).length;
                  const pct = Math.round((count / reviews.length) * 100);
                  return (
                    <div className="store-reviews-bar-row" key={stars}>
                      <span>{stars} ★</span>
                      <div className="store-reviews-bar-track">
                        <div style={{ width: `${pct}%` }} />
                      </div>
                      <small>{count}</small>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {loading ? (
            <p className="field-hint" role="status">
              Cargando opiniones…
            </p>
          ) : reviews.length > 0 ? (
            <div className="store-reviews-list">
              {reviews.map((rev) => (
                <article className="product-review-card" key={rev.id}>
                  <div className="product-review-card-head">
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
                  {rev.comment ? (
                    <p className="product-review-comment">{rev.comment}</p>
                  ) : (
                    <p className="product-review-comment is-empty">
                      Calificó a la tienda con {rev.rating} de 5 estrellas.
                    </p>
                  )}
                  {rev.sellerReply && (
                    <div className="review-seller-reply">
                      <div className="review-seller-reply-head">
                        <strong>Respuesta de {store.name}</strong>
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
                      </div>
                      <p>{rev.sellerReply}</p>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="product-reviews-empty">
              <Star size={20} aria-hidden="true" />
              <p>
                Esta tienda todavía no tiene opiniones publicadas. Cuando un
                comprador complete un pedido podrá calificar su experiencia.
              </p>
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
