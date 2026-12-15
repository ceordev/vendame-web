export const STANDARD_SESSION_MS = 24 * 60 * 60 * 1000; // 24 horas
export const REMEMBERED_SESSION_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

const STORAGE_KEY = "vendame-session-policy-v1";

export type SessionPolicy = {
  issuedAt: number;
  expiresAt: number;
  remember: boolean;
};

export function recordSessionPolicy(remember: boolean): SessionPolicy {
  const issuedAt = Date.now();
  const expiresAt =
    issuedAt + (remember ? REMEMBERED_SESSION_MS : STANDARD_SESSION_MS);
  const policy: SessionPolicy = { issuedAt, expiresAt, remember };
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(policy));
    }
  } catch {
    // Ignore storage errors (private browsing, quota).
  }
  return policy;
}

export function readSessionPolicy(): SessionPolicy | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionPolicy>;
    if (
      typeof parsed.expiresAt === "number" &&
      Number.isFinite(parsed.expiresAt)
    ) {
      return {
        issuedAt:
          typeof parsed.issuedAt === "number" ? parsed.issuedAt : Date.now(),
        expiresAt: parsed.expiresAt,
        remember: parsed.remember === true,
      };
    }
  } catch {
    // Ignore malformed storage values.
  }
  return null;
}

export function ensureSessionPolicy(): SessionPolicy {
  const existing = readSessionPolicy();
  if (existing) return existing;
  // Legacy sessions without a policy default to the 24-hour standard window.
  return recordSessionPolicy(false);
}

export function isSessionPolicyExpired(): boolean {
  const policy = readSessionPolicy();
  if (!policy) return false;
  return Date.now() > policy.expiresAt;
}

export function clearSessionPolicy() {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function formatRetryTime(seconds: number): string {
  if (seconds <= 60) return "menos de 1 minuto";
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? "1 minuto" : `${minutes} minutos`;
}
