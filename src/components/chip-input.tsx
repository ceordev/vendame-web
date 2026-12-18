"use client";
import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { X } from "lucide-react";

export function ChipInput({
  id,
  label,
  value,
  onChange,
  placeholder = "Escribe y presiona coma o Enter",
  hint,
  maxItems = 15,
  minLength = 1,
  lowercase = false,
  disabled = false,
}: {
  id?: string;
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  hint?: string;
  maxItems?: number;
  minLength?: number;
  lowercase?: boolean;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function normalize(raw: string) {
    const trimmed = raw.trim().replace(/\s+/g, " ");
    return lowercase ? trimmed.toLowerCase() : trimmed;
  }

  function addItems(rawParts: string[]) {
    if (disabled) return;
    const next = [...value];
    const seen = new Set(next.map((item) => item.toLowerCase()));
    for (const part of rawParts) {
      if (next.length >= maxItems) break;
      const clean = normalize(part);
      if (clean.length < minLength) continue;
      if (seen.has(clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      next.push(clean);
    }
    if (next.length !== value.length) {
      onChange(next);
    }
  }

  function commitDraft() {
    if (!draft.trim()) {
      setDraft("");
      return;
    }
    addItems(draft.split(","));
    setDraft("");
  }

  function handleChange(text: string) {
    if (text.includes(",")) {
      const parts = text.split(",");
      const remainder = parts.pop() || "";
      addItems(parts);
      setDraft(remainder);
    } else {
      setDraft(text);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitDraft();
    } else if (e.key === "Backspace" && !draft && value.length > 0) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",") || pasted.includes("\n")) {
      e.preventDefault();
      addItems(pasted.split(/[,\n]+/));
      setDraft("");
    }
  }

  function removeAt(index: number) {
    if (disabled) return;
    onChange(value.filter((_, i) => i !== index));
  }

  return (
    <div className="chip-field">
      <div className="chip-field-head">
        <label htmlFor={id}>{label}</label>
        <span className="chip-field-count">
          {value.length}/{maxItems}
        </span>
      </div>
      <div
        className={`chip-input-box${disabled ? " is-disabled" : ""}`}
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((item, idx) => (
          <span className="chip-item" key={`${item}-${idx}`}>
            <span>{item}</span>
            {!disabled && (
              <button
                type="button"
                aria-label={`Quitar ${item}`}
                onClick={(e) => {
                  e.stopPropagation();
                  removeAt(idx);
                }}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {value.length < maxItems && (
          <input
            ref={inputRef}
            id={id}
            type="text"
            value={draft}
            disabled={disabled}
            placeholder={value.length === 0 ? placeholder : "Añadir…"}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={commitDraft}
            autoComplete="off"
          />
        )}
      </div>
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}
