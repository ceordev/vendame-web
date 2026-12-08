import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const at = line.indexOf("=");
      const value = line.slice(at + 1).trim();
      return [line.slice(0, at).trim(), value.replace(/^(["'])(.*)\1$/, "$2")];
    }),
);
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  throw new Error("Falta la configuración pública de Supabase en .env.local.");
}
const mapper = readFileSync("src/lib/product-mapper.ts", "utf8");
const storeColumns = mapper.match(/storeSelect =\s*"([^"]+)"/)[1];
const select = mapper
  .match(/productSelect = `([^`]+)`/)[1]
  .replace("${storeSelect}", storeColumns);
const db = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false } },
);
const { data, error } = await db
  .from("products")
  .select(select)
  .eq("is_visible", true)
  .eq("moderation_status", "approved")
  .limit(2)
  .abortSignal(AbortSignal.timeout(15000));
if (error) {
  console.error(
    "No se pudo verificar el catálogo. Revisa la configuración y los permisos de lectura.",
  );
  process.exitCode = 1;
} else
  console.log(
    JSON.stringify({
      ok: true,
      sampleCount: data.length,
      stores: data.filter((p) => p.stores).length,
      withImages: data.filter((p) => p.product_images.length).length,
      withVariants: data.filter((p) => p.product_variants.length).length,
    }),
  );
