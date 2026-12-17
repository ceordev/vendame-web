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
export async function getFreshAccessToken(
  forceRefresh = false,
): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const session = data.session;
  if (!session) return null;
  const expiresAt = session.expires_at ?? 0;
  const isNearExpiry =
    expiresAt > 0 && expiresAt * 1000 <= Date.now() + 90_000;
  if (forceRefresh || isNearExpiry) {
    const refreshed = await sb.auth.refreshSession();
    if (refreshed.data.session?.access_token) {
      return refreshed.data.session.access_token;
    }
    if (forceRefresh) return null;
  }
  return session.access_token || null;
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
