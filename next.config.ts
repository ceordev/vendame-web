import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { getPublicSupabaseConfig } from "./src/lib/env";
const config: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.VENDAME_E2E ? ".next-e2e" : ".next",
};
export default function nextConfig(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !getPublicSupabaseConfig()) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o NEXT_PUBLIC_SUPABASE_ANON_KEY en la compilación. Configúralas en las variables de Build de tu hosting y vuelve a compilar. Los secretos del Worker por sí solos no configuran el navegador.",
    );
  }
  return config;
}
