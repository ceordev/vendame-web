"use client";
import { AuthStory } from "./auth-story";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import {
  validEmail,
  internationalPhone,
  countries,
  type RegistrationCountry,
} from "@/lib/registration";
import { RegistrationLocation } from "./registration-location";
import {
  friendlyError,
  friendlySignupError,
  validatePassword,
} from "@/lib/auth-flow";
import { Profile } from "./profile";
import { legalVersion } from "@/lib/legal";
import { recordLegalConsent } from "@/lib/legal-consent";
import { PasswordInput } from "./password-input";
import {
  formatRetryTime,
  recordSessionPolicy,
} from "@/lib/session-policy";
export function Account() {
  const { user, ready, notice } = useShop();
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState("");
  const [emailValue, setEmailValue] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState<RegistrationCountry>("BO");
  const [passwordValue, setPasswordValue] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const registrationComplete =
    fullName.trim().length >= 3 &&
    fullName.trim().length <= 100 &&
    validEmail(emailValue) &&
    !!internationalPhone(phone, country) &&
    (countries[country].cities as readonly string[]).includes(city) &&
    !validatePassword(passwordValue) &&
    passwordValue === confirmation &&
    termsAccepted;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const db = getSupabase();
    if (!db) {
      setError("El servicio de acceso no está disponible. Intenta más tarde.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    if (!validEmail(email)) {
      setError("Introduce un correo válido, por ejemplo nombre@dominio.com.");
      return;
    }
    if (mode === "register") {
      if (!registrationComplete) return;
      if (String(form.get("name") || "").trim().length < 3) {
        setError("Ingresa tu nombre completo.");
        return;
      }
      if (!internationalPhone(phone, country)) {
        setError("Revisa el celular y el país seleccionado.");
        return;
      }
      if (
        !(countries[country].cities as readonly string[]).includes(
          String(form.get("city")),
        ) ||
        !form.get("terms")
      ) {
        setError("Selecciona tu ciudad y acepta los términos.");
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
              phone: internationalPhone(phone, country),
              country_code: country,
              country: countries[country].name,
              city: String(form.get("city")),
              terms_accepted: true,
              terms_version: legalVersion,
              is_adult_confirmed: true,
            },
          },
        });
        if (error) throw error;
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setError(
            "Este correo ya tiene una cuenta registrada. Inicia sesión o recupera tu contraseña.",
          );
          return;
        }
        if (data.session) {
          void recordLegalConsent({
            consentType: "signup",
            documents: ["terminos", "compradores", "privacidad"],
            legalVersion,
            channel: "web",
            metadata: { is_adult_confirmed: true },
          });
        }
        if (!data.session) {
          sessionStorage.setItem(
            "vendame-pending-email",
            JSON.stringify({ email, sentAt: Date.now() }),
          );
          router.push("/cuenta/verificar");
          return;
        }
        recordSessionPolicy(false);
        notice("Tu cuenta está lista. Bienvenido a Vendame.");
      } else {
        const lockCheck = await Promise.resolve(
          db.rpc("check_login_lockout", { p_email: email }),
        )
          .then((res) => res.data as {
            locked?: boolean;
            retry_after_seconds?: number;
          } | null)
          .catch(() => null);
        if (lockCheck?.locked) {
          setError(
            `Demasiados intentos fallidos. Por seguridad, intenta nuevamente en ${formatRetryTime(lockCheck.retry_after_seconds || 900)} o recupera tu contraseña.`,
          );
          return;
        }
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.code === "email_not_confirmed") {
            const pending = { email, sentAt: 0, needsSend: true };
            try {
              const resend = await db.auth.resend({ type: "signup", email });
              if (!resend.error) {
                pending.sentAt = Date.now();
                pending.needsSend = false;
              }
            } catch {
              /* Continue to verification with a retry, preserving the user's email. */
            }
            sessionStorage.setItem(
              "vendame-pending-email",
              JSON.stringify(pending),
            );
            router.push("/cuenta/verificar");
            return;
          }
          const failResult = await Promise.resolve(
            db.rpc("record_login_failure", { p_email: email }),
          )
            .then((res) => res.data as {
              locked?: boolean;
              remaining_attempts?: number;
              retry_after_seconds?: number;
            } | null)
            .catch(() => null);
          if (failResult?.locked) {
            setError(
              `Alcanzaste el máximo de 5 intentos fallidos. Tu acceso quedó bloqueado temporalmente por ${formatRetryTime(failResult.retry_after_seconds || 900)}.`,
            );
            return;
          }
          const baseMessage = friendlyError(error);
          if (
            typeof failResult?.remaining_attempts === "number" &&
            failResult.remaining_attempts > 0 &&
            failResult.remaining_attempts <= 3
          ) {
            setError(
              `${baseMessage} Te ${failResult.remaining_attempts === 1 ? "queda 1 intento" : `quedan ${failResult.remaining_attempts} intentos`} antes del bloqueo temporal.`,
            );
            return;
          }
          throw error;
        }
        recordSessionPolicy(rememberMe);
        void Promise.resolve(db.rpc("clear_login_failures")).catch(() => {});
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
      setError(
        mode === "register" ? friendlySignupError(error) : friendlyError(error),
      );
    } finally {
      setBusy(false);
    }
  }
  const rawNext = params.get("next") || "";
  const safeNextPath = (() => {
    if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
      return "";
    }
    return rawNext === "/cuenta" ? "" : rawNext;
  })();
  useEffect(() => {
    if (ready && user && safeNextPath) {
      router.replace(safeNextPath);
    }
  }, [ready, user, safeNextPath, router]);
  if (!ready)
    return <div className="container loading">Cargando tu cuenta…</div>;
  if (user) {
    if (safeNextPath) {
      return (
        <div className="container loading">
          Volviendo a tu compra…
        </div>
      );
    }
    return <Profile />;
  }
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
                    aria-label="Nombre completo"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    aria-invalid={!!fullName && fullName.trim().length < 3}
                    aria-describedby="name-feedback"
                    autoComplete="name"
                    minLength={3}
                    maxLength={100}
                    required
                    disabled={busy}
                  />
                  {fullName && fullName.trim().length < 3 && (
                    <span
                      id="name-feedback"
                      className="field-error"
                      aria-live="polite"
                    >
                      Escribe tu nombre completo, con al menos 3 caracteres.
                    </span>
                  )}
                </label>
                <RegistrationLocation
                  country={country}
                  setCountry={setCountry}
                  phone={phone}
                  setPhone={setPhone}
                  city={city}
                  setCity={setCity}
                  disabled={busy}
                />
              </>
            )}
            <label>
              Correo electrónico
              <input
                name="email"
                aria-label="Correo electrónico"
                type="email"
                value={emailValue}
                onChange={(e) => setEmailValue(e.target.value)}
                aria-invalid={!!emailValue && !validEmail(emailValue)}
                aria-describedby="email-feedback"
                autoComplete="email"
                required
                disabled={busy}
              />
              {emailValue && !validEmail(emailValue) && (
                <span
                  id="email-feedback"
                  className="field-error"
                  aria-live="polite"
                >
                  Usa un correo como nombre@dominio.com.
                </span>
              )}
            </label>
            <label>
              Contraseña
              <PasswordInput
                visible={passwordVisible}
                onVisibilityChange={setPasswordVisible}
                name="password"
                aria-label="Contraseña"
                value={passwordValue}
                onChange={(e) => setPasswordValue(e.target.value)}
                aria-invalid={
                  mode === "register" &&
                  !!passwordValue &&
                  !!validatePassword(passwordValue)
                }
                aria-describedby={
                  mode === "register" ? "password-feedback" : undefined
                }
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                minLength={mode === "register" ? 8 : 1}
                required
                disabled={busy}
              />
            </label>
            {mode === "register" && (
              <>
                <p
                  id="password-feedback"
                  className={
                    passwordValue && validatePassword(passwordValue)
                      ? "field-error"
                      : "field-hint"
                  }
                  aria-live="polite"
                >
                  {(passwordValue && validatePassword(passwordValue)) ||
                    "Al menos 8 caracteres, con letras y números."}
                </p>
                <label>
                  Confirma tu contraseña
                  <input
                    name="confirm"
                    aria-label="Confirma tu contraseña"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    aria-invalid={
                      !!confirmation && confirmation !== passwordValue
                    }
                    aria-describedby="confirm-feedback"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    disabled={busy}
                  />
                  {confirmation && confirmation !== passwordValue && (
                    <span
                      id="confirm-feedback"
                      className="field-error"
                      aria-live="polite"
                    >
                      Las contraseñas no coinciden.
                    </span>
                  )}
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    name="terms"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    required
                    disabled={busy}
                  />
                  <span>
                    Confirmo que soy mayor de 18 años y acepto los{" "}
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
              <div className="auth-login-options">
                <label className="check-label remember-check">
                  <input
                    type="checkbox"
                    name="remember"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={busy}
                  />
                  <span>Recuérdame en este dispositivo</span>
                </label>
                <Link href="/cuenta/recuperar" className="text-link">
                  Olvidé mi contraseña
                </Link>
              </div>
            )}
            {error && (
              <p role="alert" className="form-status form-error">
                {error}
              </p>
            )}
            <button
              className="button primary"
              disabled={busy || (mode === "register" && !registrationComplete)}
            >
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
                setPasswordVisible(false);
                setError("");
              }}
            >
              {mode === "login" ? "Regístrate" : "Ingresa"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
