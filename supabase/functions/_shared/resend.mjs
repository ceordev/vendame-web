// Keep provider credentials, idempotency and retry handling in one server module.
// Provider response bodies must never be logged: they can contain recipients.
export async function sendResendEmail({
  createMessage,
  apiKey,
  idempotencyKey,
  fetcher = fetch,
}) {
  try {
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(createMessage()),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) {
      const result = await response.json();
      return typeof result?.id === "string" && result.id ? "sent" : "retry";
    }
    return [401, 403, 408, 409, 425, 429].includes(response.status) ||
      response.status >= 500
      ? "retry"
      : "failed";
  } catch {
    return "retry";
  }
}
