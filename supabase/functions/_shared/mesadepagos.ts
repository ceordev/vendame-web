// Mesa de Pagos ON RAMP API v3 client for Supabase Edge Functions.

export type MdpConfig = {
  apiUrl: string;
  apiKey: string;
  email: string;
  password: string;
  environment: "test" | "production";
};

export function getMdpConfig(): MdpConfig | null {
  const rawUrl = (Deno.env.get("MDP_API_URL") ?? "").trim().replace(/\/+$/, "");
  const apiKey = (Deno.env.get("MDP_API_KEY") ?? "").trim();
  const email = (Deno.env.get("MDP_EMAIL") ?? "").trim();
  const password = (Deno.env.get("MDP_PASSWORD") ?? "").trim();
  if (!rawUrl || !email || !password) return null;

  // Accept either ".../api" or base origin; normalize to include "/api" if missing.
  const apiUrl = rawUrl.endsWith("/api") ? rawUrl : `${rawUrl}/api`;
  const environment =
    apiUrl.includes("sandbox") || apiUrl.includes("test")
      ? "test"
      : "production";

  return { apiUrl, apiKey, email, password, environment };
}

let cachedToken: { token: string; expiresAt: number; key: string } | null =
  null;

function authHeaders(
  config: MdpConfig,
  token?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (config.apiKey) {
    headers["x-api-key"] = config.apiKey;
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

export async function mdpLogin(config: MdpConfig): Promise<string> {
  const cacheKey = `${config.apiUrl}:${config.email}`;
  if (
    cachedToken &&
    cachedToken.key === cacheKey &&
    cachedToken.expiresAt > Date.now() + 60_000
  ) {
    return cachedToken.token;
  }

  const res = await fetch(`${config.apiUrl}/v3/auth/login`, {
    method: "POST",
    headers: authHeaders(config),
    body: JSON.stringify({
      email: config.email,
      password: config.password,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.accessToken !== "string") {
    const msg =
      typeof data?.message === "string"
        ? data.message
        : `Mesa de Pagos login failed (${res.status})`;
    throw new Error(msg);
  }

  const expiresInSec = Number(data?.expiresIn) || 900;
  cachedToken = {
    token: data.accessToken,
    expiresAt: Date.now() + expiresInSec * 1000,
    key: cacheKey,
  };
  return data.accessToken;
}

export async function ensurePartnerBobAccount(
  config: MdpConfig,
  token: string,
): Promise<unknown> {
  const listRes = await fetch(
    `${config.apiUrl}/v3/virtual-accounts?currency=BOB`,
    {
      method: "GET",
      headers: authHeaders(config, token),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const listData = await listRes.json().catch(() => null);
  const existing = Array.isArray(listData)
    ? listData
    : Array.isArray(listData?.data)
      ? listData.data
      : Array.isArray(listData?.virtualAccounts)
        ? listData.virtualAccounts
        : [];
  if (listRes.ok && existing.length > 0) {
    return existing[0];
  }

  const createRes = await fetch(`${config.apiUrl}/v3/virtual-accounts`, {
    method: "POST",
    headers: authHeaders(config, token),
    body: JSON.stringify({ country: "BO", currency: "BOB" }),
    signal: AbortSignal.timeout(15_000),
  });
  const createData = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    // Some accounts may already exist and return 409 Conflict; surface others.
    if (createRes.status === 409) return createData;
    const msg =
      typeof createData?.message === "string"
        ? createData.message
        : `Failed to create partner BOB account (${createRes.status})`;
    throw new Error(msg);
  }
  return createData?.virtualAccount ?? createData;
}

export type QrDepositResult = {
  transactionId: string;
  qrCodeBase64: string;
  expiresAt?: string;
  raw: Record<string, unknown>;
};

function stripBase64Prefix(value: string): string {
  return value.replace(/^data:image\/[a-zA-Z+]+;base64,/, "").trim();
}

export async function createQrDeposit(
  config: MdpConfig,
  token: string,
  params: {
    amount: number;
    referenceId: string;
    description: string;
  },
): Promise<QrDepositResult> {
  const res = await fetch(`${config.apiUrl}/v3/transactions/deposit/qr`, {
    method: "POST",
    headers: authHeaders(config, token),
    body: JSON.stringify({
      fiatAmount: Number(params.amount),
      fiatCurrency: "BOB",
      referenceId: params.referenceId,
      country: "BO",
      fundingSource: "balance",
      description: params.description,
      qrExpirationTime: "23:59:59",
    }),
    signal: AbortSignal.timeout(20_000),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof data?.message === "string"
        ? data.message
        : `Mesa de Pagos QR creation failed (${res.status})`;
    throw new Error(msg);
  }

  const nested = (
    data?.data && typeof data.data === "object" ? data.data : data
  ) as Record<string, unknown>;

  const transactionId = String(
    nested.id ?? nested.transactionId ?? nested.transaction_id ?? data.id ?? "",
  ).trim();
  const rawQr = String(
    nested.qrCodeBase64 ??
      nested.qr_code_base64 ??
      nested.qrImage ??
      nested.qr ??
      "",
  ).trim();

  if (!transactionId || !rawQr) {
    throw new Error(
      "Mesa de Pagos no devolvió el identificador o la imagen del QR.",
    );
  }

  const expiresAtRaw =
    nested.expiresAt ??
    nested.expires_at ??
    nested.expirationDate ??
    nested.expiration_date ??
    nested.expiredAt ??
    data.expiresAt ??
    undefined;

  const fallbackExpiresAt = new Date(
    Date.now() + 24 * 60 * 60_000,
  ).toISOString();

  return {
    transactionId,
    qrCodeBase64: stripBase64Prefix(rawQr),
    expiresAt:
      typeof expiresAtRaw === "string" &&
      !Number.isNaN(Date.parse(expiresAtRaw))
        ? expiresAtRaw
        : fallbackExpiresAt,
    raw: data,
  };
}

export type MdpTxCheck = {
  state: "paid" | "pending" | "failed" | "expired";
  reference: string;
  amount?: number;
  currency?: string;
  paidAt?: string;
};

export function normalizeMdpStatus(
  statusRaw: unknown,
): "paid" | "pending" | "failed" | "expired" {
  const s = String(statusRaw ?? "")
    .trim()
    .toLowerCase();
  if (
    [
      "completed",
      "completed_transaction",
      "paid",
      "settled",
      "success",
      "succeeded",
    ].includes(s)
  ) {
    return "paid";
  }
  if (["expired", "expired_transaction"].includes(s)) {
    return "expired";
  }
  if (
    [
      "failed",
      "failed_transaction",
      "canceled",
      "cancelled",
      "rejected",
      "error",
    ].includes(s)
  ) {
    return "failed";
  }
  return "pending";
}

export async function getTransactionStatus(
  config: MdpConfig,
  token: string,
  transactionId: string,
  referenceId: string,
): Promise<MdpTxCheck> {
  const urls = [
    `${config.apiUrl}/v3/queries/transactions/${encodeURIComponent(transactionId)}`,
    `${config.apiUrl}/v3/queries/transactions?referenceId=${encodeURIComponent(referenceId)}`,
  ];

  for (const url of urls) {
    const res = await fetch(url, {
      method: "GET",
      headers: authHeaders(config, token),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) continue;
    const data = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!data) continue;

    const list = Array.isArray(data)
      ? data
      : Array.isArray(data.data)
        ? data.data
        : Array.isArray(data.transactions)
          ? data.transactions
          : null;
    const tx = (list ? list[0] : (data.data ?? data)) as
      Record<string, unknown> | undefined;
    if (!tx || typeof tx !== "object") continue;

    const state = normalizeMdpStatus(tx.status ?? tx.event);
    const amountRaw = tx.fiatAmount ?? tx.amount;
    const currencyRaw = tx.fiatCurrency ?? tx.currency;
    const paidAtRaw = tx.paidAt ?? tx.updatedAt ?? tx.completedAt;

    return {
      state,
      reference: String(tx.id ?? tx.transactionId ?? transactionId),
      amount: amountRaw != null ? Number(amountRaw) : undefined,
      currency: typeof currencyRaw === "string" ? currencyRaw : undefined,
      paidAt: typeof paidAtRaw === "string" ? paidAtRaw : undefined,
    };
  }

  return { state: "pending", reference: transactionId };
}

export async function registerWebhook(
  config: MdpConfig,
  token: string,
  webhookUrl: string,
  apiKey: string,
): Promise<unknown> {
  const listRes = await fetch(`${config.apiUrl}/v3/webhooks`, {
    method: "GET",
    headers: authHeaders(config, token),
    signal: AbortSignal.timeout(15_000),
  });
  const listData = await listRes.json().catch(() => null);
  const existingList = Array.isArray(listData)
    ? listData
    : Array.isArray(listData?.data)
      ? listData.data
      : Array.isArray(listData?.webhooks)
        ? listData.webhooks
        : [];
  const already = existingList.find(
    (w: Record<string, unknown>) =>
      String(w?.url ?? "").trim() === webhookUrl.trim(),
  );
  if (already?.id) {
    const patchRes = await fetch(
      `${config.apiUrl}/v3/webhooks/${encodeURIComponent(String(already.id))}`,
      {
        method: "PATCH",
        headers: authHeaders(config, token),
        body: JSON.stringify({
          url: webhookUrl,
          description: "Vendame Pro QR Webhook",
          apiKey,
          events: {
            transaction: ["completed_transaction", "failed_transaction"],
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const patchData = await patchRes.json().catch(() => ({}));
    if (!patchRes.ok) {
      throw new Error(
        typeof patchData?.message === "string"
          ? patchData.message
          : `Webhook update failed (${patchRes.status})`,
      );
    }
    return { updated: true, webhook: patchData };
  }

  const createRes = await fetch(`${config.apiUrl}/v3/webhooks`, {
    method: "POST",
    headers: authHeaders(config, token),
    body: JSON.stringify({
      url: webhookUrl,
      description: "Vendame Pro QR Webhook",
      apiKey,
      events: {
        transaction: ["completed_transaction", "failed_transaction"],
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const createData = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    throw new Error(
      typeof createData?.message === "string"
        ? createData.message
        : `Webhook registration failed (${createRes.status})`,
    );
  }
  return { created: true, webhook: createData };
}
