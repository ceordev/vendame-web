import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { deliverQuotaEmail, sameSecret } from "./email.mjs";

// The database dispatcher supplies a server-only Vault secret. Request bodies
// cannot choose recipients, store IDs or email content.
Deno.serve(async (request) => {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (!["GET", "POST"].includes(request.method))
    return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL"),
    key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply({ error: "QUOTA_EMAIL_NOT_CONFIGURED" }, 503);
  const service = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const [runtime, mail] = await Promise.all([
      service.rpc("free_quota_email_runtime_config"),
      service.rpc("account_deletion_runtime_config"),
    ]);
    const apiKey = Deno.env.get("RESEND_API_KEY") || mail.data?.resend_api_key;
    const sender =
      Deno.env.get("QUOTA_EMAIL_FROM") ||
      Deno.env.get("WELCOME_EMAIL_FROM") ||
      Deno.env.get("ACCOUNT_DELETION_EMAIL_FROM") ||
      mail.data?.email_from;
    const secret = runtime.data?.dispatch_secret;
    if (request.method === "GET")
      return reply({
        configured: !runtime.error && Boolean(secret && apiKey && sender),
      });
    if (
      !(await sameSecret(
        request.headers.get("x-quota-secret") || "",
        secret || "",
      ))
    )
      return reply({ error: "Unauthorized" }, 401);
    if (!apiKey || !sender)
      return reply({ error: "QUOTA_EMAIL_NOT_CONFIGURED" }, 503);
    const jobs = await service.rpc("claim_free_quota_emails_v2", {
      p_sender: sender,
      p_template_id: Deno.env.get("QUOTA_EMAIL_TEMPLATE_ID") || null,
      p_limit: 5,
    });
    if (jobs.error) throw jobs.error;
    let processed = 0;
    for (const job of jobs.data || []) {
      const result = await deliverQuotaEmail(job, apiKey);
      const recorded = await service.rpc("record_free_quota_email", {
        p_id: job.id,
        p_lease_token: job.lease_token,
        p_result: result,
      });
      if (recorded.error) throw recorded.error;
      processed++;
      // Pace normal deliveries; rate limits and network failures remain queued.
      if (processed < jobs.data.length)
        await new Promise((resolve) => setTimeout(resolve, 600));
    }
    return reply({ processed });
  } catch {
    return reply({ error: "QUOTA_EMAIL_RETRY_PENDING" }, 503);
  }
});
