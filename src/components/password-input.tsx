"use client";
import type { InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Tooltip } from "./tooltip";

type PasswordInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> & {
  visible: boolean;
  onVisibilityChange: (visible: boolean) => void;
};

export function PasswordInput({
  visible,
  onVisibilityChange,
  ...inputProps
}: PasswordInputProps) {
  const label = visible ? "Ocultar contraseña" : "Mostrar contraseña";
  return (
    <div className="password-field">
      <input {...inputProps} type={visible ? "text" : "password"} />
      <Tooltip label={label}>
        <button
          type="button"
          disabled={inputProps.disabled}
          aria-label={label}
          aria-pressed={visible}
          onClick={() => onVisibilityChange(!visible)}
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </Tooltip>
    </div>
  );
}
