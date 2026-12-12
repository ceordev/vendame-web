"use client";
import { useState } from "react";
export type ActionField = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "file" | "checkbox" | "select";
  required?: boolean;
  value?: string | number;
  min?: number;
  max?: number;
  maxLength?: number;
  minLength?: number;
  multiple?: boolean;
  options?: [string, string][];
  onChange?: (value: string) => void;
};
export function ActionForm({
  title,
  description,
  fields = [],
  confirmation,
  onSubmit,
  disabled = false,
}: {
  title: string;
  description?: string;
  fields?: ActionField[];
  confirmation?: string;
  onSubmit: (form: FormData) => Promise<void>;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await onSubmit(form);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo completar la acción. Actualiza la página y vuelve a intentarlo.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="workflow-action">
      <summary>{title}</summary>
      {description && <p>{description}</p>}
      <form className="form-stack" onSubmit={submit}>
        <fieldset disabled={disabled || busy}>
          {fields.map((field) => (
            <label
              key={`${field.name}-${field.type === "checkbox" ? field.value || "" : ""}`}
              className={field.type === "checkbox" ? "check-label" : undefined}
            >
              {field.type !== "checkbox" && field.label}
              {field.type === "textarea" ? (
                <textarea
                  name={field.name}
                  rows={3}
                  minLength={
                    field.minLength ?? (field.required ? 5 : undefined)
                  }
                  maxLength={field.maxLength ?? 1000}
                  required={field.required}
                  defaultValue={field.value}
                />
              ) : field.type === "select" ? (
                <select
                  name={field.name}
                  required={field.required}
                  defaultValue={field.value}
                  onChange={
                    field.onChange
                      ? (event) => field.onChange!(event.target.value)
                      : undefined
                  }
                >
                  {field.options?.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  name={field.name}
                  type={field.type || "text"}
                  defaultValue={field.type === "file" ? undefined : field.value}
                  min={field.min}
                  max={field.max}
                  minLength={field.minLength}
                  maxLength={field.maxLength}
                  step={field.type === "number" ? "0.01" : undefined}
                  required={field.required}
                  multiple={field.multiple}
                  accept={
                    field.type === "file"
                      ? "image/jpeg,image/png,image/webp"
                      : undefined
                  }
                  onChange={
                    field.onChange
                      ? (event) =>
                          field.onChange!(
                            field.type === "checkbox"
                              ? event.target.checked
                                ? "on"
                                : ""
                              : event.target.value,
                          )
                      : undefined
                  }
                />
              )}{" "}
              {field.type === "checkbox" && field.label}
            </label>
          ))}
          {confirmation && (
            <label className="check-label">
              <input type="checkbox" required />
              {confirmation}
            </label>
          )}
          <button className="button primary" disabled={busy || disabled}>
            {busy ? "Guardando…" : title}
          </button>
        </fieldset>
        {error && (
          <p role="alert" className="form-status form-error">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
