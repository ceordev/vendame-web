"use client";
import { useState } from "react";
import { Star } from "lucide-react";

export function ProductItemReview({
  productTitle,
  existing,
  onSubmit,
}: {
  productTitle: string;
  existing?: { rating: number; comment: string };
  onSubmit: (rating: number, comment: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existing?.rating || 0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState(existing?.comment || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (existing && !open) {
    return (
      <div className="product-item-review-saved">
        <span
          className="product-item-review-stars"
          aria-label={`Calificaste con ${existing.rating} de 5 estrellas`}
        >
          {[1, 2, 3, 4, 5].map((s) => (
            <Star
              key={s}
              size={14}
              fill={s <= existing.rating ? "currentColor" : "none"}
              aria-hidden="true"
            />
          ))}
          <strong>{existing.rating}/5</strong>
        </span>
        {existing.comment && <p>{existing.comment}</p>}
      </div>
    );
  }

  return (
    <div className="product-item-review">
      {!open ? (
        <button
          type="button"
          className="product-item-rate-trigger"
          onClick={() => setOpen(true)}
        >
          <Star size={14} aria-hidden="true" />
          Calificar este producto
        </button>
      ) : (
        <form
          className="product-item-review-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !rating) return;
            setBusy(true);
            setError("");
            try {
              await onSubmit(rating, comment.trim());
              setOpen(false);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "No se pudo guardar tu calificación.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="product-item-review-top">
            <span>Califica “{productTitle}”</span>
            <div
              className="product-item-star-picker"
              onMouseLeave={() => setHovered(0)}
            >
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`${star} ${star === 1 ? "estrella" : "estrellas"}`}
                  onMouseEnter={() => setHovered(star)}
                  onClick={() => setRating(star)}
                  disabled={busy}
                >
                  <Star
                    size={22}
                    fill={
                      star <= (hovered || rating) ? "currentColor" : "none"
                    }
                  />
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            maxLength={600}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Comentario breve sobre el producto (opcional)"
            disabled={busy}
          />
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="product-item-review-actions">
            <button
              type="button"
              className="text-link"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="button primary"
              disabled={busy || !rating}
            >
              {busy ? "Guardando…" : "Guardar calificación"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
