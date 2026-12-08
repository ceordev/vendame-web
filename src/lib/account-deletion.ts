import { getSupabase } from "./supabase";

export const accountDeletionReasons = {
  not_satisfied: "No estoy satisfecho con el servicio",
  not_using: "Ya no uso el servicio",
  prices_too_high: "Los precios son muy elevados",
  privacy: "Me preocupa mi privacidad",
  technical_problems: "Tengo problemas técnicos",
  another_account: "Tengo otra cuenta",
  other: "Otro motivo",
  prefer_not_to_say: "Prefiero no responder",
} as const;

export type AccountDeletionReason = keyof typeof accountDeletionReasons;
export type AccountDeletionState = {
  id: string;
  status: "pending" | "processing" | "completed";
  checks: Record<string, number>;
  manualReviewStatus: string;
  manualReviewResponse?: string;
};

function database() {
  const db = getSupabase();
  if (!db) throw new Error("El servicio no está disponible.");
  return db;
}

function parseState(value: unknown, fallbackId = ""): AccountDeletionState {
  if (!value || typeof value !== "object")
    throw new Error("Estado no disponible.");
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : fallbackId;
  if (
    !id ||
    !["pending", "processing", "completed"].includes(String(row.status))
  ) {
    throw new Error("Estado de eliminación no válido.");
  }
  const readiness = row.readiness as { checks?: unknown } | undefined;
  const checks = readiness?.checks;
  return {
    id,
    status: row.status as AccountDeletionState["status"],
    checks:
      checks && typeof checks === "object"
        ? Object.fromEntries(
            Object.entries(checks).filter(
              ([, count]) =>
                typeof count === "number" &&
                Number.isSafeInteger(count) &&
                count >= 0,
            ),
          )
        : {},
    manualReviewStatus:
      typeof row.manual_review_status === "string"
        ? row.manual_review_status
        : "none",
    manualReviewResponse:
      typeof row.manual_review_response === "string"
        ? row.manual_review_response
        : undefined,
  };
}

export async function fetchAccountDeletion(): Promise<AccountDeletionState | null> {
  const { data, error } = await database().rpc("get_my_account_deletion");
  if (error) throw error;
  return data === null ? null : parseState(data);
}

export async function requestAccountDeletion(
  reason: AccountDeletionReason,
): Promise<string> {
  const { data, error } = await database().rpc(
    "request_account_deletion_with_reason",
    { p_reason: reason },
  );
  if (error) throw error;
  if (typeof data !== "string" || !data)
    throw new Error("Falta la referencia de la solicitud.");
  return data;
}

export async function processAccountDeletion(
  requestId: string,
): Promise<AccountDeletionState> {
  // The authenticated function resolves the user itself. No privileged key or user id is sent.
  const { data, error } = await database().functions.invoke(
    "account-deletion",
    { body: {} },
  );
  if (error) throw error;
  const next = parseState(data, requestId);
  if (next.status === "completed") return next;
  try {
    // Processing responses can omit the manual review fields. Reload the persisted state.
    return (await fetchAccountDeletion()) || next;
  } catch {
    return next;
  }
}

export async function requestAccountDeletionReview() {
  const { error } = await database().rpc(
    "request_account_deletion_manual_review",
  );
  if (error) throw error;
}
