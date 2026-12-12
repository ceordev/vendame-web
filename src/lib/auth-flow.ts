import { createEmailFlowClient } from "./supabase";
export function validatePassword(password: string) {
  return password.length >= 8 &&
    /[a-z]/i.test(password) &&
    /[0-9]/.test(password)
    ? null
    : "Usa al menos 8 caracteres, con letras y números.";
}
export function friendlyError(error: unknown) {
  const code = (error as { code?: string })?.code;
  const messages: Record<string, string> = {
    otp_expired:
      "El código es incorrecto o venció. Revisa el último correo o solicita otro.",
    access_denied:
      "El código es incorrecto o venció. Revisa el último correo o solicita otro.",
    over_email_send_rate_limit:
      "Espera un momento antes de solicitar otro código.",
    over_request_rate_limit: "Espera un momento antes de volver a intentarlo.",
    same_password: "Elige una contraseña diferente a la anterior.",
    weak_password:
      "La contraseña no cumple los requisitos. Usa letras, números y al menos 8 caracteres.",
    session_expired: "La verificación venció. Vuelve a solicitar un código.",
    session_not_found: "Primero verifica el código de tu correo.",
    invalid_credentials: "El correo o la contraseña no son correctos.",
    email_not_confirmed:
      "Confirma tu correo con el código que te enviamos antes de ingresar.",
    user_already_exists:
      "Ya existe una cuenta con ese correo. Ingresa o recupera tu contraseña.",
  };
  return (
    (code && messages[code]) ||
    "No se pudo completar la solicitud. Revisa tu conexión y vuelve a intentarlo."
  );
}
export function friendlySignupError(error: unknown) {
  const details = error as {
    code?: string;
    status?: number;
    message?: string;
  } | null;
  // Current Auth SDK versions treat HTTP 500 as retryable and discard its code.
  if (
    details?.code === "unexpected_failure" ||
    (details?.status === 500 &&
      details.message === "Database error saving new user")
  ) {
    return "No se pudo crear la cuenta. Revisa que el correo y el celular no estén ya asociados a otra cuenta. Puedes iniciar sesión o recuperar el acceso. Si necesitas ayuda, escribe a contact@vendame.app.";
  }
  return friendlyError(error);
}
// Matches Flutter EmailAuthFlow: recovery credentials never become a normal login.
export class EmailCodeFlow {
  private client = createEmailFlowClient();
  private verifiedEmail: string | null = null;
  constructor(private purpose: "recovery" | "signup") {}
  async send(email: string) {
    this.verifiedEmail = null;
    const { error } =
      this.purpose === "recovery"
        ? await this.client.auth.resetPasswordForEmail(email.trim())
        : await this.client.auth.resend({
            type: "signup",
            email: email.trim(),
          });
    if (error) throw error;
  }
  async verify(email: string, token: string) {
    this.verifiedEmail = null;
    const { data, error } = await this.client.auth.verifyOtp({
      email: email.trim(),
      token: token.trim(),
      type: this.purpose === "recovery" ? "recovery" : "email",
    });
    if (error) throw error;
    if (!data.session || !data.user)
      throw new Error("Missing verification session");
    if (this.purpose === "recovery") this.verifiedEmail = email.trim();
    else {
      try {
        await this.client.functions.invoke("welcome-email", {
          body: {},
          signal: AbortSignal.timeout(12000),
        });
      } catch {
        /* Retried after the next normal sign-in; verification remains successful. */
      }
      await this.close();
    }
  }
  async changePassword(email: string, password: string) {
    if (this.verifiedEmail !== email.trim())
      throw { code: "session_not_found" };
    if (validatePassword(password)) throw { code: "weak_password" };
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw error;
    this.verifiedEmail = null;
    await this.close();
  }
  async close() {
    this.verifiedEmail = null;
    try {
      await this.client.auth.signOut({ scope: "local" });
    } catch {
      /* No persisted credentials to retain. */
    }
    this.client.auth.stopAutoRefresh();
  }
}
