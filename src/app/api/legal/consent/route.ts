import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { SupabaseConfigurationError } from "@/lib/env";

const ALLOWED_TYPES = new Set([
  "signup",
  "seller_onboarding",
  "pro_subscription",
  "terms_update",
]);
const ALLOWED_DOCS = new Set([
  "terminos",
  "compradores",
  "vendedores",
  "privacidad",
  "pro",
]);
const ALLOWED_CHANNELS = new Set(["web", "ios", "android"]);
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractClientIp(request: NextRequest): string | null {
  const cfIp = (request.headers.get("cf-connecting-ip") || "").trim();
  if (cfIp) return cfIp.slice(0, 64);

  const forwarded = (request.headers.get("x-forwarded-for") || "").trim();
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = (request.headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp.slice(0, 64);

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = (request.headers.get("authorization") || "").trim();
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const token = match?.[1]?.trim();
    if (!token) {
      return NextResponse.json(
        { error: "No autenticado." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const consentType = String(body.consentType || "").trim();
    if (!ALLOWED_TYPES.has(consentType)) {
      return NextResponse.json(
        { error: "Tipo de consentimiento no válido." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const rawDocs = Array.isArray(body.documents) ? body.documents : [];
    const documents = Array.from(
      new Set(
        rawDocs
          .map((d) => String(d || "").trim())
          .filter((d) => ALLOWED_DOCS.has(d)),
      ),
    );
    if (documents.length === 0) {
      return NextResponse.json(
        { error: "Debes indicar al menos un documento legal válido." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const channel = String(body.channel || "web").trim();
    const safeChannel = ALLOWED_CHANNELS.has(channel) ? channel : "web";

    const rawStoreId =
      typeof body.storeId === "string" ? body.storeId.trim() : "";
    const storeId = UUID_RE.test(rawStoreId) ? rawStoreId : null;

    const legalVersion =
      typeof body.legalVersion === "string" && body.legalVersion.trim()
        ? body.legalVersion.trim().slice(0, 64)
        : null;

    const metadata =
      body.metadata &&
      typeof body.metadata === "object" &&
      !Array.isArray(body.metadata)
        ? body.metadata
        : {};

    const ipAddress = extractClientIp(request);
    const userAgent =
      (request.headers.get("user-agent") || "").trim().slice(0, 512) || null;

    const supabase = createServerSupabaseClient(token);
    const { data, error } = await supabase.rpc("record_legal_consent", {
      p_consent_type: consentType,
      p_documents: documents,
      p_legal_version: legalVersion,
      p_store_id: storeId,
      p_ip_address: ipAddress,
      p_user_agent: userAgent,
      p_channel: safeChannel,
      p_metadata: metadata,
    });

    if (error) {
      const msg = error.message || "No se pudo registrar la aceptación legal.";
      const isAuth = /auth|sesión|permission|jwt|unauthorized/i.test(msg);
      return NextResponse.json(
        { error: msg },
        { status: isAuth ? 401 : 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { ok: true, consent: data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof SupabaseConfigurationError) {
      return NextResponse.json(
        { error: err.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: "No se pudo procesar la aceptación legal." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
