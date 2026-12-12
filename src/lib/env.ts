import { parseServiceUrl } from "./service-url";

export type PublicSupabaseConfig = { url: string; key: string };

export class SupabaseConfigurationError extends Error {
  constructor(
    readonly code: "CONFIGURATION_MISSING" | "CONFIGURATION_INVALID",
    message: string,
  ) {
    super(message);
    this.name = "SupabaseConfigurationError";
  }
}

function validatePublicKey(key: string) {
  if (key.startsWith("sb_secret_")) {
    throw new SupabaseConfigurationError(
      "CONFIGURATION_INVALID",
      "Supabase requiere una clave pública en NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  const parts = key.split(".");
  if (parts.length !== 3) return;

  let claims: unknown;
  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    claims = JSON.parse(
      atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "=")),
    );
  } catch {
    throw new SupabaseConfigurationError(
      "CONFIGURATION_INVALID",
      "La clave pública de Supabase no tiene un formato válido.",
    );
  }

  if (
    !claims ||
    typeof claims !== "object" ||
    !("role" in claims) ||
    claims.role !== "anon"
  ) {
    throw new SupabaseConfigurationError(
      "CONFIGURATION_INVALID",
      "No se permite una credencial privilegiada o de usuario como clave pública de Supabase.",
    );
  }
}

export function getPublicSupabaseConfig(): PublicSupabaseConfig | null {
  // Static access is required for Next.js to inline only these public values.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;

  let endpoint: URL;
  try {
    endpoint = parseServiceUrl(url);
  } catch {
    throw new SupabaseConfigurationError(
      "CONFIGURATION_INVALID",
      "Supabase requiere HTTPS, o HTTP en localhost, sin credenciales ni parámetros en la URL.",
    );
  }
  validatePublicKey(key);
  return { url: endpoint.href.replace(/\/$/, ""), key };
}
