import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicSupabaseConfig } from "./env";
let client: SupabaseClient | undefined;
export function getSupabase() {
  const config = getPublicSupabaseConfig();
  if (!config) return null;
  client ??= createClient(config.url, config.key, {
    auth: { detectSessionInUrl: false },
  });
  return client;
}
export function createEmailFlowClient() {
  const config = getPublicSupabaseConfig();
  if (!config)
    throw new Error(
      "El servicio de acceso no está disponible. Intenta más tarde.",
    );
  return createClient(config.url, config.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "vendame-email-verification",
    },
  });
}
