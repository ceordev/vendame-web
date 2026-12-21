"use client";
import { useState } from "react";
import { Pencil, Star } from "lucide-react";

export function StarRating({ value }: { value: number }) {
  return (
    <span
      className="rating-stars rating-readonly"
      role="img"
      aria-label={`${value} de 5 estrellas`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          aria-hidden="true"
          size={24}
          fill={star <= value ? "currentColor" : "none"}
        />
      ))}
    </span>
  );
}

export function OrderReview({
  buyer,
  review,
  canEdit = false,
  onSubmit,
}: {
  buyer: boolean;
  review?: { rating: number; comment: string };
  canEdit?: boolean;
  onSubmit: (rating: number, comment: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(review?.rating || 0);
  const [commentText, setCommentText] = useState(review?.comment || "");
  const [hovered, setHovered] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const showForm = !review || editing;
  return (
    <section
      className="content-card order-review"
      aria-labelledby="order-review-heading"
    >
      <div>
        <span className="eyebrow">TU EXPERIENCIA CUENTA</span>
        <h2 id="order-review-heading">
          {review && !editing
            ? buyer
              ? "Tu calificación de esta tienda"
              : "Tu calificación"
            : editing
              ? "Editar tu calificación de la tienda"
              : buyer
                ? "¿Cómo fue tu experiencia con la tienda?"
                : "¿Cómo fue tu experiencia con el comprador?"}
        </h2>
        <p>
          {review && !editing
            ? buyer
              ? "Cada comprador tiene una sola calificación por tienda; puedes actualizarla cuando quieras."
              : "Gracias por compartir tu experiencia."
            : "La compra terminó. Comparte tu opinión para ayudar a la comunidad."}
        </p>
      </div>
      {!showForm && review ? (
        <div className="review-saved">
          <StarRating value={review.rating} />
          <strong>{review.rating} de 5</strong>
          <p>{review.comment}</p>
          {canEdit && (
            <button
              type="button"
              className="button outlined small"
              style={{ width: "fit-content", marginTop: 6 }}
              onClick={() => {
                setRating(review.rating);
                setCommentText(review.comment || "");
                setError("");
                setEditing(true);
              }}
            >
              <Pencil size={13} aria-hidden="true" />
              Editar calificación
            </button>
          )}
        </div>
      ) : (
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !rating) return;
            const comment = commentText.trim();
            if (comment.length < 5) {
              setError(
                "Escribe al menos 5 caracteres para contar tu experiencia.",
              );
              return;
            }
            setBusy(true);
            setError("");
            try {
              await onSubmit(rating, comment);
              setEditing(false);
            } catch {
              setError(
                "No se pudo guardar tu calificación. Vuelve a intentarlo.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset className="rating-picker" disabled={busy}>
            <legend>Puntuación</legend>
            <div className="rating-stars" onMouseLeave={() => setHovered(0)}>
              {[1, 2, 3, 4, 5].map((star) => (
                <label key={star} onMouseEnter={() => setHovered(star)}>
                  <input
                    type="radio"
                    name="rating"
                    value={star}
                    required
                    aria-label={`${star} ${star === 1 ? "estrella" : "estrellas"}`}
                    checked={rating === star}
                    onChange={() => {
                      setRating(star);
                      setHovered(0);
                    }}
                    onFocus={() => setHovered(0)}
                  />
                  <Star
                    size={34}
                    aria-hidden="true"
                    fill={star <= (hovered || rating) ? "currentColor" : "none"}
                  />
                </label>
              ))}
            </div>
            <p className="rating-caption" aria-live="polite">
              {rating
                ? ["", "Mala", "Regular", "Buena", "Muy buena", "Excelente"][
                    rating
                  ]
                : "Selecciona de 1 a 5 estrellas"}
            </p>
          </fieldset>
          <label>
            Tu experiencia
            <textarea
              name="comment"
              required
              minLength={5}
              maxLength={1000}
              rows={3}
              disabled={busy}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Cuéntanos cómo resultó la compra"
            />
          </label>
          {error && (
            <p role="alert" className="form-status form-error">
              {error}
            </p>
          )}
          <div className="action-row">
            <button className="button primary" disabled={busy || !rating}>
              {busy
                ? "Guardando…"
                : editing
                  ? "Guardar cambios"
                  : "Publicar calificación"}
            </button>
            {editing && (
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setError("");
                }}
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
