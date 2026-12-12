import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { deliverWelcome } from "./email.mjs";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization,x-client-info,apikey,content-type",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (!["POST", "GET"].includes(request.method))
    return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"),
    key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "WELCOME_NOT_CONFIGURED" }, 503);
  const service = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: config } = await service.rpc("account_deletion_runtime_config");
  const apiKey = Deno.env.get("RESEND_API_KEY") || config?.resend_api_key;
  const sender =
    Deno.env.get("WELCOME_EMAIL_FROM") ||
    Deno.env.get("ACCOUNT_DELETION_EMAIL_FROM") ||
    config?.email_from;
  if (request.method === "GET")
    return json({ configured: Boolean(apiKey && sender) });
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer "))
    return json({ error: "Unauthorized" }, 401);
  const {
    data: { user },
    error: authError,
  } = await service.auth.getUser(authorization.slice(7));
  if (authError || !user?.email_confirmed_at)
    return json({ error: "Unauthorized" }, 401);
  try {
    if (!apiKey || !sender)
      return json({ error: "WELCOME_NOT_CONFIGURED" }, 503);
    // The request body cannot choose a recipient or another account.
    const { data: job, error } = await service.rpc("claim_welcome_email", {
      p_user_id: user.id,
      p_sender: sender,
    });
    if (error) throw error;
    if (!job) {
      const { data: pending } = await service
        .from("welcome_email_deliveries")
        .select("status")
        .eq("user_id", user.id)
        .maybeSingle();
      return pending && ["pending", "sending"].includes(pending.status)
        ? json({ status: "deferred" }, 503)
        : json({ status: "handled" });
    }
    const result = await deliverWelcome(job, apiKey);
    const recorded = await service.rpc("record_welcome_email", {
      p_user_id: user.id,
      p_lease_token: job.lease_token,
      p_result: result,
    });
    if (recorded.error) throw recorded.error;
    return json(
      { status: result === "sent" ? "sent" : "deferred" },
      result === "sent" ? 200 : 503,
    );
  } catch {
    return json({ error: "WELCOME_RETRY_PENDING" }, 503);
  }
});
