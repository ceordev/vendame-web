"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, CalendarDays } from "lucide-react";
import { Dialog } from "./dialog";
import { ChoiceGroup } from "./choice-group";
export type ActionField = {
  name: string;
  label: string;
  type?:
    | "text"
    | "textarea"
    | "number"
    | "file"
    | "checkbox"
    | "select"
    | "delivery_estimate";
  required?: boolean;
  value?: string | number;
  previewUrl?: string | null;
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

function formatDateForInput(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateReadable(isoDate: string) {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat("es-419", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function DeliveryEstimateField({
  name,
  label,
  defaultValue,
  required,
  minLength,
  maxLength,
}: {
  name: string;
  label: string;
  defaultValue?: string | number;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
}) {
  const [textValue, setTextValue] = useState(
    defaultValue !== undefined ? String(defaultValue) : "",
  );
  const [dateValue, setDateValue] = useState("");
  const [activeDays, setActiveDays] = useState<number | null>(null);
  const todayIso = formatDateForInput(new Date());

  function selectQuickDays(days: number) {
    const target = new Date();
    target.setDate(target.getDate() + days);
    const iso = formatDateForInput(target);
    const readable = formatDateReadable(iso);
    const suffix =
      days === 0
        ? "Hoy"
        : days === 1
          ? "1 día"
          : `${days} días`;
    setDateValue(iso);
    setActiveDays(days);
    setTextValue(`${readable} (${suffix})`);
  }

  function handleDateChange(iso: string) {
    setDateValue(iso);
    setActiveDays(null);
    if (!iso) return;
    setTextValue(`Entrega estimada: ${formatDateReadable(iso)}`);
  }

  return (
    <div className="estimate-field-wrap">
      <span className="estimate-field-label">{label}</span>
      <div className="estimate-quick-pills" role="group" aria-label="Plazos rápidos">
        {(
          [
            [0, "Hoy"],
            [1, "1 día"],
            [2, "2 días"],
            [3, "3 días"],
            [5, "5 días"],
          ] as const
        ).map(([days, caption]) => (
          <button
            key={days}
            type="button"
            className={`estimate-quick-pill${activeDays === days ? " is-active" : ""}`}
            onClick={() => selectQuickDays(days)}
          >
            {caption}
          </button>
        ))}
      </div>
      <div className="estimate-inputs-row">
        <label className="estimate-date-picker">
          <CalendarDays size={15} aria-hidden="true" />
          <input
            type="date"
            aria-label="Seleccionar fecha estimada"
            min={todayIso}
            value={dateValue}
            onChange={(e) => handleDateChange(e.target.value)}
          />
        </label>
        <input
          type="text"
          name={name}
          aria-label={label}
          autoComplete="off"
          data-form-type="other"
          required={required}
          minLength={minLength}
          maxLength={maxLength}
          value={textValue}
          onChange={(e) => {
            setTextValue(e.target.value);
            setActiveDays(null);
          }}
          placeholder="Ej. 18 dic 2026 (2 días)"
        />
      </div>
    </div>
  );
}
type ActionFormProps = {
  title: string;
  description?: string;
  warning?: string;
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
  warning,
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
  const [filePreviews, setFilePreviews] = useState<Record<string, string[]>>({});
  const fieldId = useId();
  useEffect(() => {
    return () => {
      Object.values(filePreviews).forEach((urls) =>
        urls.forEach((u) => URL.revokeObjectURL(u)),
      );
    };
  }, [filePreviews]);
  function clearPreviews() {
    setFilePreviews((prev) => {
      Object.values(prev).forEach((urls) =>
        urls.forEach((u) => URL.revokeObjectURL(u)),
      );
      return {};
    });
  }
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
      clearPreviews();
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
    <form
      className="form-stack"
      autoComplete="off"
      onSubmit={submit}
      aria-busy={busy}
    >
      {(warning || error) && (
        <div
          role="alert"
          className={`action-form-top-toast${error ? " is-error" : " is-warning"}`}
        >
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error || warning}</span>
        </div>
      )}
      <fieldset disabled={disabled || busy}>
        {fields.map((field, index) =>
          field.type === "delivery_estimate" ? (
            <DeliveryEstimateField
              key={field.name}
              name={field.name}
              label={field.label}
              defaultValue={field.value}
              required={field.required}
              minLength={field.minLength}
              maxLength={field.maxLength}
            />
          ) : presentation === "dialog" &&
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
                  autoComplete="off"
                  data-form-type="other"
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
                  onChange={(event) => {
                    if (field.type === "file") {
                      const selected = Array.from(event.target.files || []);
                      const nextUrls = selected.map((f) =>
                        URL.createObjectURL(f),
                      );
                      setFilePreviews((prev) => {
                        (prev[field.name] || []).forEach((u) =>
                          URL.revokeObjectURL(u),
                        );
                        return { ...prev, [field.name]: nextUrls };
                      });
                    }
                    if (field.onChange) {
                      field.onChange(
                        field.type === "checkbox"
                          ? event.target.checked
                            ? "on"
                            : ""
                          : event.target.value,
                      );
                    }
                  }}
                />
              )}{" "}
              {field.type === "checkbox" && field.label}
              {field.type === "file" &&
                ((filePreviews[field.name]?.length ?? 0) > 0 ||
                  field.previewUrl) && (
                  <div className="action-file-previews">
                    {(filePreviews[field.name]?.length
                      ? filePreviews[field.name]
                      : field.previewUrl
                        ? [field.previewUrl]
                        : []
                    ).map((src, i) => (
                      <div className="action-file-preview-thumb" key={`${src}-${i}`}>
                        <img src={src} alt={`Vista previa ${field.label}`} />
                      </div>
                    ))}
                  </div>
                )}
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
          <button
            className="button primary"
            disabled={busy || disabled || Boolean(warning)}
          >
            {busy ? "Guardando…" : title}
          </button>
        </div>
      </fieldset>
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
