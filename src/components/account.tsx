"use client";
import { AuthStory } from "./auth-story";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { cities } from "@/lib/types";
import { friendlyError, validatePassword } from "@/lib/auth-flow";
import { Profile } from "./profile";
import { legalVersion } from "@/lib/legal";
export function Account() {
  const { user, ready, notice } = useShop();
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setUnconfirmed(false);
    const db = getSupabase();
    if (!db) {
      setError("El servicio de acceso no está disponible. Intenta más tarde.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    if (mode === "register") {
      if (String(form.get("name") || "").trim().length < 3) {
        setError("Ingresa tu nombre completo.");
        return;
      }
      if (String(form.get("phone") || "").replace(/\D/g, "").length < 8) {
        setError("Ingresa un celular válido de al menos 8 dígitos.");
        return;
      }
      const validation = validatePassword(password);
      if (validation) {
        setError(validation);
        return;
      }
      if (password !== form.get("confirm")) {
        setError("Las contraseñas no coinciden.");
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: String(form.get("name")).trim(),
              phone: String(form.get("phone")).trim(),
              city: String(form.get("city")),
              terms_accepted: true,
              terms_version: legalVersion,
            },
          },
        });
        if (error) throw error;
        if (!data.session) {
          sessionStorage.setItem(
            "vendame-pending-email",
            JSON.stringify({ email, sentAt: Date.now() }),
          );
          router.push("/cuenta/verificar");
          return;
        }
        notice("Tu cuenta está lista. Bienvenido a Vendame.");
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.code === "email_not_confirmed") setUnconfirmed(true);
          throw error;
        }
        notice("Qué gusto tenerte de vuelta");
      }
      const next = new URL(
        params.get("next") || "/cuenta",
        window.location.origin,
      );
      router.push(
        next.origin === window.location.origin
          ? `${next.pathname}${next.search}`
          : "/cuenta",
      );
    } catch (error) {
      setError(friendlyError(error));
    } finally {
      setBusy(false);
    }
  }
  if (!ready)
    return <div className="container loading">Cargando tu cuenta…</div>;
  if (user) return <Profile />;
  return (
    <div className="container">
      <div className="auth-layout">
        <AuthStory />
        <div className="auth-form">
          <h1>
            {mode === "register"
              ? "Tu próximo hallazgo empieza aquí"
              : "Qué bueno verte de nuevo"}
          </h1>
          <p>
            {mode === "register"
              ? "Crea tu cuenta y confirma tu correo con el código que recibirás."
              : "Ingresa con tu correo y contraseña de Vendame."}
          </p>
          <form className="form-stack" onSubmit={submit}>
            {mode === "register" && (
              <>
                <label>
                  Nombre completo
                  <input
                    name="name"
                    autoComplete="name"
                    minLength={3}
                    maxLength={100}
                    required
                    disabled={busy}
                  />
                </label>
                <label>
                  Celular
                  <input
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    minLength={8}
                    maxLength={20}
                    required
                    disabled={busy}
                  />
                </label>
                <label>
                  Ciudad
                  <select name="city" defaultValue="" required disabled={busy}>
                    <option value="" disabled>
                      Selecciona tu ciudad
                    </option>
                    {cities.slice(1).map((city) => (
                      <option key={city}>{city}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label>
              Correo electrónico
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                disabled={busy}
              />
            </label>
            <label>
              Contraseña
              <div className="password-field">
              <input
                name="password"
                type={passwordVisible ? "text" : "password"}
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                minLength={mode === "register" ? 8 : 1}
                required
                disabled={busy}
              />
                <button type="button" disabled={busy}
                  aria-label={passwordVisible ? "Ocultar contraseña" : "Mostrar contraseña"}
                  onClick={() => setPasswordVisible(!passwordVisible)}>
                  {passwordVisible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </label>
            {mode === "register" && (
              <>
                <p className="field-hint">
                  Al menos 8 caracteres, con letras y números.
                </p>
                <label>
                  Confirma tu contraseña
                  <input
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    disabled={busy}
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    name="terms"
                    required
                    disabled={busy}
                  />
                  <span>
                    Acepto los{" "}
                    <Link
                      href="/legal/terminos"
                      target="_blank"
                      className="text-link"
                    >
                      términos de uso
                    </Link>
                    , los{" "}
                    <Link
                      href="/legal/compradores"
                      target="_blank"
                      className="text-link"
                    >
                      términos para compradores
                    </Link>{" "}
                    y la{" "}
                    <Link
                      href="/legal/privacidad"
                      target="_blank"
                      className="text-link"
                    >
                      política de privacidad
                    </Link>
                    .
                  </span>
                </label>
              </>
            )}
            {mode === "login" && (
              <Link
                href="/cuenta/recuperar"
                className="text-link"
                style={{ alignSelf: "end" }}
              >
                Olvidé mi contraseña
              </Link>
            )}
            {error && (
              <p role="alert" className="form-status form-error">
                {error}
              </p>
            )}
            {unconfirmed && (
              <Link href="/cuenta/verificar" className="text-link">
                Ingresar código de confirmación
              </Link>
            )}
            <button className="button primary" disabled={busy}>
              {busy
                ? "Un momento…"
                : mode === "register"
                  ? "Crear mi cuenta"
                  : "Ingresar a Vendame"}
            </button>
          </form>
          <p className="auth-switch">
            {mode === "login"
              ? "¿Todavía no tienes una cuenta? "
              : "¿Ya tienes una cuenta? "}
            <button
              disabled={busy}
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError("");
                setUnconfirmed(false);
              }}
            >
              {mode === "login" ? "Regístrate" : "Ingresa"}
            </button>
          </p>
          <Link
            href="/cuenta/verificar"
            className="text-link"
            style={{ display: "flex", marginTop: 16 }}
          >
            Verificar mi correo
          </Link>
        </div>
      </div>
    </div>
  );
}
