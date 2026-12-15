"use client";
import { useId, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Dialog } from "./dialog";
import { ChoiceGroup } from "./choice-group";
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
  nativeSelect?: boolean;
  onChange?: (value: string) => void;
  help?: string;
};
type ActionFormProps = {
  title: string;
  description?: string;
  fields?: ActionField[];
  confirmation?: string;
  onSubmit: (form: FormData) => Promise<void>;
  disabled?: boolean;
  presentation?: "disclosure" | "dialog";
  triggerVariant?: "default" | "compact";
  triggerLabel?: string;
  triggerIcon?: ReactNode;
};
export function ActionForm({
  title,
  description,
  fields = [],
  confirmation,
  onSubmit,
  disabled = false,
  presentation = "disclosure",
  triggerVariant = "default",
  triggerLabel,
  triggerIcon,
}: ActionFormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const fieldId = useId();
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setError("");
    try {
      await onSubmit(form);
      element
        .querySelectorAll<HTMLInputElement>('input[type="file"]')
        .forEach((input) => {
          input.value = "";
        });
      setConfirmed(false);
      setOpen(false);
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
  const form = (
    <form className="form-stack" onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={disabled || busy}>
        {fields.map((field, index) =>
          presentation === "dialog" &&
          field.type === "select" &&
          !field.nativeSelect ? (
            <ChoiceGroup
              key={field.name}
              name={field.name}
              label={field.label}
              options={field.options || []}
              value={field.onChange ? String(field.value ?? "") : undefined}
              defaultValue={
                field.value === undefined ? undefined : String(field.value)
              }
              required={field.required}
              onChange={field.onChange}
            />
          ) : (
            <label
              key={`${field.name}-${field.type === "checkbox" ? field.value || "" : ""}`}
              className={field.type === "checkbox" ? "check-label" : undefined}
            >
              {field.type !== "checkbox" && field.label}
              {field.type === "textarea" ? (
                <textarea
                  aria-label={field.label}
                  aria-describedby={
                    field.help ? `${fieldId}-${index}` : undefined
                  }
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
                  aria-label={field.label}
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
                  aria-label={field.label}
                  aria-describedby={
                    field.help || field.type === "file"
                      ? `${fieldId}-${index}`
                      : undefined
                  }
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
              {(field.help || field.type === "file") && (
                <small className="field-help" id={`${fieldId}-${index}`}>
                  {[
                    field.help,
                    field.type === "file"
                      ? "JPG, PNG o WebP · Hasta 20 MB por imagen."
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </small>
              )}
            </label>
          ),
        )}
        {confirmation && (
          <label className="check-label">
            <input
              type="checkbox"
              required
              checked={presentation === "dialog" ? confirmed : undefined}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            {confirmation}
          </label>
        )}
        <div className="workflow-form-footer">
          {presentation === "dialog" && (
            <button
              type="button"
              className="button outlined"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Volver
            </button>
          )}
          <button className="button primary" disabled={busy || disabled}>
            {busy ? "Guardando…" : title}
          </button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="form-status form-error">
          {error}
        </p>
      )}
    </form>
  );
  if (presentation === "dialog")
    return (
      <div
        className={
          triggerVariant === "compact"
            ? "workflow-action-compact"
            : "workflow-action workflow-launch"
        }
      >
        <button
          type="button"
          className={
            triggerVariant === "compact"
              ? "workflow-trigger-compact"
              : "workflow-trigger"
          }
          aria-haspopup="dialog"
          aria-label={title}
          disabled={disabled}
          onClick={() => {
            setConfirmed(false);
            setError("");
            setOpen(true);
          }}
        >
          {triggerIcon}
          <span>{triggerLabel || title}</span>
          {triggerVariant !== "compact" && (
            <ArrowRight size={20} aria-hidden="true" />
          )}
        </button>
        {triggerVariant !== "compact" && description && <p>{description}</p>}
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title={title}
          busy={busy}
        >
          {description && <p className="workflow-description">{description}</p>}
          {form}
        </Dialog>
      </div>
    );
  return (
    <details className="workflow-action">
      <summary>{title}</summary>
      {description && <p>{description}</p>}
      {form}
    </details>
  );
}

export function OrderAction(props: Omit<ActionFormProps, "presentation">) {
  return <ActionForm {...props} presentation="dialog" />;
}
