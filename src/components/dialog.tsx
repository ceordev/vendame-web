"use client";
import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

export function Dialog({
  open,
  onClose,
  title,
  children,
  busy = false,
  dismissible = true,
  className = "",
  style,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  busy?: boolean;
  dismissible?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`app-dialog ${className}`}
      style={style}
      aria-labelledby={titleId}
      onClose={() => {
        if (dismissible) onClose();
      }}
      onCancel={(event) => {
        if (busy || !dismissible) event.preventDefault();
        else onClose();
      }}
    >
      <header className="app-dialog-heading">
        <h2 id={titleId}>{title}</h2>
        {dismissible && (
          <button
            type="button"
            className="dialog-close"
            aria-label="Cerrar ventana"
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        )}
      </header>
      <div className="app-dialog-body">{children}</div>
    </dialog>
  );
}
