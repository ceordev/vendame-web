"use client";
import { useState } from "react";
import { Star } from "lucide-react";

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
  onSubmit,
}: {
  buyer: boolean;
  review?: { rating: number; comment: string };
  onSubmit: (rating: number, comment: string) => Promise<void>;
}) {
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section
      className="content-card order-review"
      aria-labelledby="order-review-heading"
    >
      <div>
        <span className="eyebrow">TU EXPERIENCIA CUENTA</span>
        <h2 id="order-review-heading">
          {review
            ? "Tu calificación"
            : buyer
              ? "¿Cómo fue tu experiencia con la tienda?"
              : "¿Cómo fue tu experiencia con el comprador?"}
        </h2>
        <p>
          {review
            ? "Gracias por compartir tu experiencia."
            : "La compra terminó. Comparte tu opinión para ayudar a la comunidad."}
        </p>
      </div>
      {review ? (
        <div className="review-saved">
          <StarRating value={review.rating} />
          <strong>{review.rating} de 5</strong>
          <p>{review.comment}</p>
        </div>
      ) : (
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !rating) return;
            const comment = String(
              new FormData(event.currentTarget).get("comment") || "",
            ).trim();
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
              placeholder="Cuéntanos cómo resultó la compra"
            />
          </label>
          {error && (
            <p role="alert" className="form-status form-error">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy || !rating}>
            {busy ? "Guardando…" : "Publicar calificación"}
          </button>
        </form>
      )}
    </section>
  );
}
