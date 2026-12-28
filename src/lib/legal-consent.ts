import { getSupabase } from "@/lib/supabase";

export type LegalConsentType =
  | "signup"
  | "seller_onboarding"
  | "pro_subscription"
  | "terms_update";

export type LegalDocumentSlug =
  | "terminos"
  | "compradores"
  | "vendedores"
  | "privacidad"
  | "pro";

export type PendingLegalDocument = {
  slug: LegalDocumentSlug;
  title: string;
  version_code: string;
  version_label: string;
  summary: string;
  published_at: string;
};

export type LegalStatus = {
  requires_acceptance: boolean;
  latest_version: string | null;
  latest_label: string | null;
  summary: string;
  pending_documents: PendingLegalDocument[];
  accepted_documents: string[];
};

export type RecordLegalConsentInput = {
  consentType: LegalConsentType;
  documents: LegalDocumentSlug[];
  legalVersion?: string;
  storeId?: string;
  channel?: "web" | "ios" | "android";
  metadata?: Record<string, unknown>;
};

export async function recordLegalConsent(
  input: RecordLegalConsentInput,
): Promise<{ ok: boolean; error?: string }> {
  const db = getSupabase();
  if (!db) return { ok: false, error: "Supabase no disponible." };

  const payload = {
    consentType: input.consentType,
    documents: input.documents,
    legalVersion: input.legalVersion,
    storeId: input.storeId,
    channel: input.channel || "web",
    metadata: input.metadata || {},
  };

  try {
    const { data: sessionData } = await db.auth.getSession();
    const token = sessionData.session?.access_token;

    if (token && typeof window !== "undefined") {
      try {
        const res = await fetch("/api/legal/consent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          return { ok: true };
        }
        // Only fall back to direct RPC if API route is unavailable (e.g. static export / 404 / 503).
        if (res.status !== 404 && res.status !== 503) {
          const body = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          return {
            ok: false,
            error: body?.error || "No se pudo registrar la aceptación legal.",
          };
        }
      } catch {
        // Network error hitting API route: fall back to direct RPC below.
      }
    }

    const { error } = await db.rpc("record_legal_consent", {
      p_consent_type: payload.consentType,
      p_documents: payload.documents,
      p_legal_version: payload.legalVersion || null,
      p_store_id: payload.storeId || null,
      p_ip_address: null,
      p_user_agent:
        typeof navigator !== "undefined"
          ? navigator.userAgent.slice(0, 512)
          : null,
      p_channel: payload.channel,
      p_metadata: payload.metadata,
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo registrar la aceptación legal.",
    };
  }
}

export async function fetchMyLegalStatus(): Promise<LegalStatus | null> {
  const db = getSupabase();
  if (!db) return null;

  try {
    const { data, error } = await db.rpc("get_my_legal_status");
    if (error || !data || typeof data !== "object") {
      return null;
    }
    const raw = data as Partial<LegalStatus>;
    return {
      requires_acceptance: Boolean(raw.requires_acceptance),
      latest_version:
        typeof raw.latest_version === "string" ? raw.latest_version : null,
      latest_label:
        typeof raw.latest_label === "string" ? raw.latest_label : null,
      summary: typeof raw.summary === "string" ? raw.summary : "",
      pending_documents: Array.isArray(raw.pending_documents)
        ? raw.pending_documents
        : [],
      accepted_documents: Array.isArray(raw.accepted_documents)
        ? raw.accepted_documents
        : [],
    };
  } catch {
    return null;
  }
}
