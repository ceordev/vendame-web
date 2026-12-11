import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseConfig, SupabaseConfigurationError } from "./env";

export function createServerSupabaseClient(token?: string) {
  const config = getPublicSupabaseConfig();
  if (!config)
    throw new SupabaseConfigurationError(
      "CONFIGURATION_MISSING",
      "El servicio no está disponible en este momento.",
    );

  return createClient(config.url, config.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    ...(token
      ? { global: { headers: { Authorization: `Bearer ${token}` } } }
      : {}),
  });
}
