"use client";
import { AuthStory } from "./auth-story";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MailCheck, CheckCircle } from "lucide-react";
import {
  EmailCodeFlow,
  friendlyError,
  validatePassword,
} from "@/lib/auth-flow";
import { getSupabase } from "@/lib/supabase";
import { validEmail } from "@/lib/registration";
import { PasswordInput } from "./password-input";

export function EmailVerification({
  purpose,
}: {
  purpose: "recovery" | "signup";
}) {
  const flow = useRef<EmailCodeFlow | null>(null);
  const [step, setStep] = useState<"email" | "code" | "password" | "done">(
    "email",
  );
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const [cooldownEmail, setCooldownEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const [deliveryPending, setDeliveryPending] = useState(false);
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (purpose === "signup") {
      try {
        const pending = JSON.parse(
          sessionStorage.getItem("vendame-pending-email") || "null",
        );
        if (
          pending?.email &&
          (pending.needsSend || Date.now() - pending.sentAt < 3600000)
        ) {
          setEmail(pending.email);
          setStep("code");
          setCooldownEmail(pending.email.trim().toLowerCase());
          setNow(Date.now());
          setResendAt(pending.sentAt + 60000);
          if (pending.needsSend) {
            setDeliveryPending(true);
            setError(
              "Tu correo necesita confirmación. No se pudo reenviar el código automáticamente. Puedes usar uno vigente o solicitar otro código.",
            );
          }
        }
      } catch {
        /* An incomplete draft must not prevent verification. */
      }
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      void flow.current?.close();
    };
  }, [purpose]);
  function getFlow() {
    return (flow.current ??= new EmailCodeFlow(purpose));
  }
  async function send() {
    if (!validEmail(email)) {
      setError("Introduce un correo válido, por ejemplo nombre@dominio.com.");
      return;
    }
    if (remaining && cooldownEmail === email.trim().toLowerCase()) {
      setError(`Espera ${remaining}s antes de solicitar otro código.`);
      return;
    }
    await getFlow().send(email);
    setDeliveryPending(false);
    setCode("");
    setStep("code");
    setCooldownEmail(email.trim().toLowerCase());
    setNow(Date.now());
    setResendAt(Date.now() + 60000);
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (step === "email") return run(send);
    if (step === "code")
      return run(async () => {
        await getFlow().verify(email, code);
        setCode("");
        if (purpose === "signup")
          sessionStorage.removeItem("vendame-pending-email");
        setStep(purpose === "recovery" ? "password" : "done");
      });
    const password = String(form.get("password") || "");
    const validation = validatePassword(password);
    if (validation) {
      setError(validation);
      return;
    }
    if (password !== form.get("confirm")) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    await run(async () => {
      await getFlow().changePassword(email, password);
      const db = getSupabase();
      const session = await db?.auth.getUser();
      if (
        session?.data.user?.email?.toLowerCase() === email.trim().toLowerCase()
      )
        await db!.auth.signOut({ scope: "local" });
      setStep("done");
    });
  }
  const titles = {
    email: purpose === "recovery" ? "Recupera tu cuenta" : "Confirma tu correo",
    code: "Ingresa el código de tu correo",
    password: "Crea tu nueva contraseña",
    done:
      purpose === "recovery"
        ? "Tu contraseña está actualizada"
        : "Tu correo está confirmado",
  };
  return (
    <div className="container">
      <section className="auth-layout">
        <AuthStory recovery={purpose === "recovery"} />
        <div className="auth-form">
          <div className="auth-step-icon">
            {step === "done" ? <CheckCircle /> : <MailCheck />}
          </div>
          <h1>{titles[step]}</h1>
          {step === "email" && (
            <p>
              Te enviaremos un código para{" "}
              {purpose === "recovery"
                ? "crear una nueva contraseña"
                : "confirmar el correo de tu cuenta"}
              .
            </p>
          )}
          {step === "code" && (
            <p>
              {purpose === "recovery"
                ? "Si existe una cuenta con este correo, recibirás"
                : deliveryPending
                  ? "Puedes solicitar"
                  : "Te enviamos"}{" "}
              un código en <strong>{email.trim()}</strong>. Escríbelo aquí para
              continuar.
            </p>
          )}
          {step === "password" && (
            <p>
              Usa al menos 8 caracteres con letras y números. Al guardar,
              ingresa nuevamente con tu contraseña.
            </p>
          )}
          {step === "done" ? (
            <>
              <p>Ya puedes ingresar a Vendame con tu correo y contraseña.</p>
              <Link
                href="/cuenta"
                className="button primary"
                style={{ marginTop: 24 }}
              >
                Volver a ingresar
              </Link>
            </>
          ) : (
            <form className="form-stack" onSubmit={submit}>
              {step === "email" && (
                <label>
                  Correo electrónico
                  <input
                    type="email"
                    aria-label="Correo electrónico"
                    aria-invalid={!!email && !validEmail(email)}
                    aria-describedby="email-feedback"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={busy}
                  />
                  {email && !validEmail(email) && (
                    <span
                      id="email-feedback"
                      className="field-error"
                      aria-live="polite"
                    >
                      Usa un correo como nombre@dominio.com.
                    </span>
                  )}
                </label>
              )}
              {step === "code" && (
                <>
                  <label>
                    Código de verificación
                    <input
                      className="otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6,8}"
                      minLength={6}
                      maxLength={8}
                      value={code}
                      onChange={(e) =>
                        setCode(e.target.value.replace(/\D/g, ""))
                      }
                      required
                      disabled={busy}
                      autoFocus
                    />
                  </label>
                  <p className="field-hint">
                    Revisa también spam y utiliza el código del último correo.
                  </p>
                </>
              )}
              {step === "password" && (
                <>
                  <label>
                    Nueva contraseña
                    <PasswordInput
                      visible={visible}
                      onVisibilityChange={setVisible}
                      name="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      disabled={busy}
                    />
                  </label>
                  <label>
                    Confirmar contraseña
                    <input
                      name="confirm"
                      type={visible ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      disabled={busy}
                    />
                  </label>
                </>
              )}
              {error && (
                <p className="form-status form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="button primary" disabled={busy}>
                {busy
                  ? "Un momento…"
                  : step === "email"
                    ? "Enviar código"
                    : step === "code"
                      ? "Verificar código"
                      : "Guardar contraseña"}
              </button>
              {step === "code" && (
                <>
                  <button
                    type="button"
                    className="text-link"
                    disabled={busy || remaining > 0}
                    onClick={() => void run(send)}
                  >
                    {remaining > 0
                      ? `Reenviar en ${remaining}s`
                      : "Solicitar otro código"}
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    disabled={busy}
                    onClick={() => {
                      setStep("email");
                      setCode("");
                      setError("");
                    }}
                  >
                    Usar otro correo
                  </button>
                </>
              )}
            </form>
          )}
          {step !== "done" && (
            <Link
              className="text-link"
              href="/cuenta"
              style={{ display: "flex", marginTop: 24 }}
            >
              Volver a ingresar
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
